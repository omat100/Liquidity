import { simulationAdapter } from '#lib/api/simAdapter.js';
import { gameStore, type SharedPark } from '#lib/stores/gameStore.svelte.js';

/** Flask logs players in, the Rust server holds shared parks. */
const AUTH_URL = (import.meta.env.VITE_AUTH_URL ?? 'http://localhost:6051').replace(/\/+$/, '');
const ROOM_URL = (import.meta.env.VITE_ROOM_URL ?? 'http://localhost:7080').replace(/\/+$/, '');
const TOKEN_KEY = 'markettwin-token';
const SESSION_KEY = 'markettwin-session';

export type Role = 'Owner' | 'Editor' | 'Viewer';

export interface Member {
	member_id: string;
	user_id: string;
	username: string;
	role: Role;
}

export interface ChatMessage {
	id: string;
	sender_member_id: string;
	message: string;
	timestamp: number;
}

interface Login {
	token: string;
	username: string;
}

class Multiplayer {
	login = $state<Login | null>(this.load(TOKEN_KEY));
	sessionId = $state<string | null>(null);
	name = $state('');
	status = $state<'Waiting' | 'Active' | 'Closed'>('Waiting');
	memberId = $state<string | null>(null);
	members = $state.raw<Member[]>([]);
	online = $state.raw<string[]>([]);
	busy = $state(false);
	error = $state<string | null>(null);
	chat = $state.raw<ChatMessage[]>([]);
	chatError = $state<string | null>(null);
	private chatSocket: WebSocket | null = null;

	me = $derived(this.members.find((member) => member.member_id === this.memberId) ?? null);
	isOwner = $derived(this.me?.role === 'Owner');

	constructor() {
		if (typeof window === 'undefined') return;
		simulationAdapter.onRoom(this.handleRoom);
		gameStore.onAction = (name, args) => {
			simulationAdapter.send({ type: 'game.action', name, args }).catch(() => {});
		};
		// back into the park this browser was playing in before a reload
		const saved = this.load<{ id: string }>(SESSION_KEY);
		if (this.login && saved) this.enter(saved.id).catch(() => this.forget());
	}

	private load<T>(key: string): T | null {
		try {
			return JSON.parse(localStorage.getItem(key) ?? 'null') as T | null;
		} catch {
			return null;
		}
	}

	private async auth(path: string, body: Record<string, string>) {
		const response = await fetch(`${AUTH_URL}/api/auth/${path}`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(body)
		}).catch(() => null);
		if (!response) throw new Error('The login server isn’t answering.');
		const data = await response.json().catch(() => ({}));
		if (!data.status) throw new Error(data.message ?? 'That didn’t work.');
		return data;
	}

	/** Calls the Rust server as the logged-in player. */
	private async call(method: string, path: string, body?: unknown) {
		const response = await fetch(`${ROOM_URL}/sessions${path}`, {
			method,
			headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.login?.token}` },
			body: body === undefined ? undefined : JSON.stringify(body)
		}).catch(() => null);
		if (!response) throw new Error('The multiplayer server isn’t answering.');
		if (response.status === 401) {
			this.logOut();
			throw new Error('Your login ran out. Please log in again.');
		}
		const data = await response.json().catch(() => ({}));
		if (!data.status) throw new Error(data.error ?? 'That didn’t work.');
		return data;
	}

	/** Runs a button's work, showing what went wrong. */
	private async run(work: () => Promise<unknown>) {
		this.busy = true;
		this.error = null;
		try {
			await work();
		} catch (err) {
			this.error = err instanceof Error ? err.message : 'That didn’t work.';
		} finally {
			this.busy = false;
		}
	}

	logIn(email: string, password: string) {
		return this.run(async () => {
			const data = await this.auth('login', { email, password });
			this.login = { token: data.access_token, username: data.user.username };
			localStorage.setItem(TOKEN_KEY, JSON.stringify(this.login));
		});
	}

	signUp(username: string, email: string, password: string) {
		return this.run(async () => {
			await this.auth('create', { username, email, password });
			const data = await this.auth('login', { email, password });
			this.login = { token: data.access_token, username: data.user.username };
			localStorage.setItem(TOKEN_KEY, JSON.stringify(this.login));
		});
	}

	logOut() {
		this.forget();
		this.login = null;
		localStorage.removeItem(TOKEN_KEY);
	}

	create(name: string) {
		return this.run(async () => {
			const data = await this.call('POST', '', { name: name || 'Our park' });
			// the park opens right away, so others join a running park
			await this.call('POST', `/${data.session_id}/start`);
			await this.enter(data.session_id);
		});
	}

	join(id: string) {
		return this.run(async () => {
			await this.call('POST', `/${id.trim()}/join`);
			await this.enter(id.trim());
		});
	}

	start() {
		return this.run(() => this.call('POST', `/${this.sessionId}/start`));
	}

	end() {
		return this.run(async () => {
			await this.call('POST', `/${this.sessionId}/end`);
			this.forget();
		});
	}

	leave() {
		return this.run(async () => {
			await this.call('POST', `/${this.sessionId}/leave`);
			this.forget();
		});
	}

	setRole(member: Member, role: Role) {
		return this.run(() => this.call('PATCH', `/${this.sessionId}/members/${member.member_id}`, { role }));
	}

	kick(member: Member) {
		return this.run(() => this.call('DELETE', `/${this.sessionId}/members/${member.member_id}`));
	}

	/** Opens the shared park's room. */
	private async enter(id: string) {
		const data = await this.call('GET', `/${id}`);
		this.sessionId = id;
		this.name = data.session.name;
		this.status = data.session.status;
		this.members = data.members;
		this.memberId = data.members.find((member: Member) => member.user_id === this.userId())?.member_id ?? null;
		localStorage.setItem(SESSION_KEY, JSON.stringify({ id }));
		simulationAdapter.useServer(
			`${ROOM_URL.replace(/^http/, 'ws')}/sessions/${id}/ws?token=${encodeURIComponent(this.login!.token)}`
		);
		this.share();
		this.openChat(id);
	}

	/** Opens the park's chat, the server only sends us other players' messages. */
	private openChat(id: string, retry = true) {
		const socket = new WebSocket(
			`${ROOM_URL.replace(/^http/, 'ws')}/sessions/${id}/chat?token=${encodeURIComponent(this.login!.token)}`
		);
		this.chatSocket = socket;
		socket.onmessage = (event) => {
			let data: Record<string, unknown>;
			try {
				data = JSON.parse(event.data);
			} catch {
				return;
			}
			if (data.type === 'chat.message') this.addChat(data as unknown as ChatMessage);
			else if (data.type === 'error') this.chatError = data.message as string;
		};
		socket.onclose = () => {
			if (this.chatSocket !== socket) return;
			this.chatSocket = null;
			// the old tab's chat may still be closing after a reload, so try once more
			if (retry && this.sessionId === id) setTimeout(() => this.sessionId === id && !this.chatSocket && this.openChat(id, false), 2000);
		};
		socket.onopen = () => (this.chatError = null);
	}

	private closeChat() {
		const socket = this.chatSocket;
		this.chatSocket = null;
		socket?.close();
		this.chat = [];
		this.chatError = null;
	}

	private addChat(message: ChatMessage) {
		this.chat = [...this.chat, message].slice(-100);
	}

	sendChat(text: string): boolean {
		const message = text.trim();
		if (!message) return false;
		if ([...message].length > 50) {
			this.chatError = 'Messages can be at most 50 characters.';
			return false;
		}
		if (this.chatSocket?.readyState !== WebSocket.OPEN || !this.memberId) {
			this.chatError = 'Chat isn’t connected.';
			return false;
		}
		this.chatSocket.send(JSON.stringify({ message }));
		this.chatError = null;
		this.addChat({ id: crypto.randomUUID(), sender_member_id: this.memberId, message, timestamp: Date.now() });
		return true;
	}

	nameOf(memberId: string): string {
		if (memberId === this.memberId) return 'You';
		const member = this.members.find((m) => m.member_id === memberId);
		if (!member) return 'Someone';
		return member.username || `Player ${member.user_id.slice(-4)}`;
	}

	/** Back to this browser's own park on the engine. */
	private forget() {
		if (!this.sessionId) return;
		this.sessionId = null;
		this.members = [];
		this.online = [];
		this.memberId = null;
		this.closeChat();
		localStorage.removeItem(SESSION_KEY);
		simulationAdapter.useServer(null);
		this.share();
	}

	/** Tells the game who runs the park: the owner's browser, or nobody else's when alone. */
	private share() {
		const host = !this.sessionId || this.isOwner;
		gameStore.onPark =
			this.sessionId && host
				? (park) => simulationAdapter.send({ type: 'game.park', park }).catch(() => {})
				: null;
		// guests wait for the session to start, the owner's browser loads the park then
		const guest = !!this.sessionId && !host;
		if (guest !== gameStore.guest || !this.sessionId || this.status === 'Active') gameStore.setShared(guest);
	}

	private userId(): string | null {
		try {
			return JSON.parse(atob(this.login!.token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).sub;
		} catch {
			return null;
		}
	}

	private handleRoom = (message: Record<string, unknown>) => {
		const type = message.type as string;
		if (type === 'room.welcome') {
			this.members = message.members as Member[];
			this.memberId = message.member_id as string;
			this.online = (message.online as string[] | null) ?? [];
			this.status = (message.session as { status: Multiplayer['status'] }).status;
			if (message.game && gameStore.guest) gameStore.setPark(message.game as SharedPark);
		} else if (type === 'member.online' || type === 'member.offline') {
			const id = message.member_id as string;
			this.online = type === 'member.online' ? [...new Set([...this.online, id])] : this.online.filter((x) => x !== id);
			if (type === 'member.online' && this.isOwner) gameStore.sharePark();
		} else if (type === 'member.joined') {
			this.members = [...this.members, message.member as Member];
		} else if (type === 'member.left') {
			if (message.member_id === this.memberId) {
				this.forget();
				this.error = 'You were removed from the park.';
				return;
			}
			this.members = this.members.filter((member) => member.member_id !== message.member_id);
		} else if (type === 'member.role') {
			this.members = this.members.map((member) =>
				member.member_id === message.member_id ? { ...member, role: message.role as Role } : member
			);
		} else if (type === 'session.started') {
			this.status = 'Active';
			this.share();
		} else if (type === 'session.ended') {
			this.forget();
			this.error = 'The owner ended the shared park.';
		} else if (type === 'error') {
			gameStore.say(message.message as string);
		} else if (type === 'game.park' && gameStore.guest) {
			gameStore.setPark(message.park as SharedPark);
		} else if (type === 'game.action' && this.isOwner) {
			gameStore.applyAction(message.name as string, message.args as unknown[]);
		}
	};
}

export const multiplayer = new Multiplayer();
