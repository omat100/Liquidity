import type {
	BackendAgentFrame,
	ExecutionEnvironment,
	FairLayout,
	SimulationPayload,
	SimulationState,
	SizeDefaults
} from '#lib/types/fair.js';
import { getBuildingFootprint } from '#lib/utils/units.js';
import { getGameItem } from '#lib/data/gameCatalog.js';
import { webSocketUrl } from '#lib/utils/browser.js';

const ENGINE_URL = webSocketUrl(import.meta.env.VITE_WS_URL ?? 'ws://localhost:6050').replace(/\/+$/, '');
/** The engine, or a shared park's room on the Rust server. */
let WS_URL = ENGINE_URL;
/** Players in a room get each other's replies too, so request ids must not clash. */
const REQUEST_PREFIX = `web-${Math.random().toString(36).slice(2, 8)}`;
const isRoomMessage = (type?: string) => /^(room|member|session|game)\./.test(type ?? '');
const REQUEST_TIMEOUT_MS = 10_000;

type BackendUser = { id: string; x: number; y: number; state?: string; targetBuildingId?: string | null };

export type BackendVehicle = { id: string; model: string; x: number; y: number; heading: number; state: string; waiting: number };

type BackendState = {
	users?: BackendUser[];
	vehicles?: BackendVehicle[];
	obstacles?: Array<{ id: string }>;
	version?: number;
	buildings?: Array<{ id: string }>;
	paths?: Array<{ id: string }>;
	openAreas?: Array<{ id: string }>;
	simulation?: { status?: string; tick?: number };
};

type IncomingMessage = {
	type?: string;
	requestId?: string;
	message?: string;
	state?: BackendState;
	users?: BackendUser[];
	vehicles?: BackendVehicle[];
	served?: Record<string, number>;
	tick?: number;
};

type PendingRequest = {
	resolve: (message: IncomingMessage) => void;
	reject: (error: Error) => void;
	timer: ReturnType<typeof setTimeout>;
};

export function serializeLayoutForBackend(
	layout: FairLayout,
	sizeDefaults: SizeDefaults
): SimulationPayload {
	return {
		obstacles: layout.buildings.filter(b => b.catalogKey && !getGameItem(b.catalogKey)?.buildingType).map(b => ({
			id: b.id, x: b.x, z: b.z, ...getBuildingFootprint(b, sizeDefaults)
		})),
		layoutId: layout.id,
		layoutName: layout.name,
		dimensionsM: { width: layout.widthM, length: layout.lengthM },
		sizeDefaultsM: JSON.parse(JSON.stringify(sizeDefaults)) as SizeDefaults,
		buildings: layout.buildings.filter(b => !b.catalogKey || getGameItem(b.catalogKey)?.buildingType).map((building) => ({
			id: building.id,
			buildingType: building.buildingType,
			size: building.size,
			positionM: { x: building.x, z: building.z },
			footprintM: { ...getBuildingFootprint(building, sizeDefaults) },
			isSittingArea: Boolean(building.isSittingArea)
		})),
		zones: {
			paths: layout.paths.map((path) => ({
				id: path.id,
				startM: { x: path.x1, z: path.z1 },
				endM: { x: path.x2, z: path.z2 },
				widthM: path.widthM,
				movement: 'bidirectional'
			})),
			openAreas: layout.openAreas.map((area) => ({
				id: area.id,
				xM: area.x,
				zM: area.z,
				widthM: area.widthM,
				lengthM: area.lengthM,
				movement: 'omnidirectional',
				isAutoFilled: Boolean(area.isAutoFilled)
			}))
		}
	};
}

class SimulationSocket {
	private socket: WebSocket | null = null;
	private connecting: Promise<void> | null = null;
	private snapshot: BackendState | null = null;
	private readonly pending = new Map<string, PendingRequest>();
	private readonly snapshotWaiters = new Set<(state: BackendState) => void>();
	private readonly stateWaiters = new Set<(state: BackendState) => void>();
	readonly tickListeners = new Set<(message: IncomingMessage) => void>();
	readonly disconnectListeners = new Set<() => void>();
	readonly roomListeners = new Set<(message: Record<string, unknown>) => void>();
	private requestNumber = 0;

	/** Switches to another server; the next connect() goes there. */
	useServer(url: string) {
		if (url === WS_URL) return;
		WS_URL = url;
		const old = this.socket;
		this.socket = null;
		this.snapshot = null;
		old?.close();
	}

	async send(message: Record<string, unknown>) {
		await this.connect();
		this.socket!.send(JSON.stringify(message));
	}

	async connect(): Promise<void> {
		if (this.socket?.readyState === WebSocket.OPEN) return;
		if (this.connecting) return this.connecting;

		this.connecting = new Promise<void>((resolve, reject) => {
			const socket = new WebSocket(WS_URL);
			this.socket = socket;
			let opened = false;
			socket.onopen = () => {
				opened = true;
				resolve();
			};
			socket.onmessage = (event) => this.handleMessage(String(event.data));
			socket.onerror = () => {
				if (!opened) reject(new Error(`Unable to connect to WebSocket backend at ${WS_URL}`));
			};
			socket.onclose = () => {
				if (!opened) reject(new Error(`WebSocket connection to ${WS_URL} closed`));
				for (const [id, request] of this.pending) {
					clearTimeout(request.timer);
					request.reject(new Error('WebSocket connection closed'));
					this.pending.delete(id);
				}
				if (this.socket === socket) {
					this.socket = null;
					this.snapshot = null;
				}
				if (opened) for (const listener of this.disconnectListeners) listener();
			};
		}).finally(() => {
			this.connecting = null;
		});

		return this.connecting;
	}

	private handleMessage(raw: string) {
		let message: IncomingMessage;
		try {
			message = JSON.parse(raw) as IncomingMessage;
		} catch {
			return;
		}

		if (isRoomMessage(message.type) || (message.type === 'error' && !message.requestId)) {
			for (const listener of this.roomListeners) listener(message as unknown as Record<string, unknown>);
			return;
		}
		if (message.state) {
			this.snapshot = message.state;
			for (const waiter of this.snapshotWaiters) waiter(message.state);
			this.snapshotWaiters.clear();
			for (const waiter of this.stateWaiters) waiter(message.state);
			this.stateWaiters.clear();
		}
		if (message.type === 'simulation.tick' && this.snapshot) {
			this.snapshot = {
				...this.snapshot,
				users: message.users ?? this.snapshot.users,
				vehicles: message.vehicles ?? this.snapshot.vehicles,
				simulation: {
					...this.snapshot.simulation,
					status: 'running',
					tick: message.tick ?? this.snapshot.simulation?.tick
				}
			};
			for (const listener of this.tickListeners) listener(message);
		}

		if (message.requestId) {
			const request = this.pending.get(message.requestId);
			if (request) {
				clearTimeout(request.timer);
				this.pending.delete(message.requestId);
				if (message.type === 'error') request.reject(new Error(message.message ?? 'Backend request failed'));
				else request.resolve(message);
			}
		}
	}

	async getSnapshot(): Promise<BackendState> {
		await this.connect();
		if (this.snapshot) return this.snapshot;
		const statePromise = new Promise<BackendState>((resolve, reject) => {
			const timeout = setTimeout(() => {
				this.snapshotWaiters.delete(onState);
				reject(new Error('Timed out waiting for backend state snapshot'));
			}, REQUEST_TIMEOUT_MS);
			const onState = (state: BackendState) => {
				clearTimeout(timeout);
				resolve(state);
			};
			this.snapshotWaiters.add(onState);
		});
		this.socket!.send(JSON.stringify({ type: 'state.get' }));
		return statePromise;
	}

	async request(type: string, payload?: Record<string, unknown>): Promise<IncomingMessage> {
		await this.connect();
		const requestId = `${REQUEST_PREFIX}-${++this.requestNumber}`;
		const response = new Promise<IncomingMessage>((resolve, reject) => {
			const timer = setTimeout(() => {
				this.pending.delete(requestId);
				reject(new Error(`Timed out waiting for ${type} response`));
			}, REQUEST_TIMEOUT_MS);
			this.pending.set(requestId, { resolve, reject, timer });
		});
		this.socket!.send(JSON.stringify({ type, requestId, ...(payload ? { payload } : {}) }));
		return response;
	}

	get currentState(): BackendState | null {
		return this.snapshot;
	}
}

const backend = new SimulationSocket();

function executionEnvironment(): ExecutionEnvironment {
	return (import.meta.env.VITE_EXECUTION_ENV ?? 'local').toLowerCase() === 'aws' ? 'aws' : 'local';
}

function frontendState(
	state: BackendState,
	payload: SimulationPayload | null,
	message: string
): SimulationState {
	const status = state.simulation?.status;
	return {
		sessionId: 'websocket',
		status: status === 'running' ? 'running' : status === 'paused' ? 'paused' : 'idle',
		tick: state.simulation?.tick ?? 0,
		backendConnected: true,
		executionEnvironment: executionEnvironment(),
		executionDetail: `Connected to ${executionEnvironment()} WebSocket backend (${WS_URL})`,
		message,
		agents: (state.users ?? []).map((user) => ({ id: user.id, x: user.x, z: user.y })),
		telemetry: null,
		lastPayload: payload
	};
}

async function requestAll(messages: Array<[string, Record<string, unknown>?]>) {
	await Promise.all(messages.map(([type, payload]) => backend.request(type, payload)));
}

async function clearServer() {
	const current = await backend.getSnapshot();
	await backend.request('simulation.reset');
	await requestAll([
		...(current.buildings ?? []).map((building) => ['building.remove', { id: building.id }] as [string, Record<string, unknown>]),
		...(current.paths ?? []).map((path) => ['path.remove', { id: path.id }] as [string, Record<string, unknown>]),
		...(current.openAreas ?? []).map((area) => ['openArea.remove', { id: area.id }] as [string, Record<string, unknown>]),
		...(current.obstacles ?? []).map((obstacle) => ['obstacle.remove', { id: obstacle.id }] as [string, Record<string, unknown>])
	]);
	await backend.request('road.clear');
	return current;
}

type AreaRect = { id: string; x: number; z: number; widthM: number; lengthM: number };
function contains(a: AreaRect, x: number, z: number) {
	return x >= a.x && x <= a.x + a.widthM && z >= a.z && z <= a.z + a.lengthM;
}
function areaGrid(p: SimulationPayload, rectangles: AreaRect[]) {
	const { width, length } = p.dimensionsM;
	const xs = [...new Set([0, width, ...rectangles.flatMap(a => [a.x, a.x + a.widthM])])].sort((a,b) => a-b);
	const zs = [...new Set([0, length, ...rectangles.flatMap(a => [a.z, a.z + a.lengthM])])].sort((a,b) => a-b);
	const cells: AreaRect[] = [];
	for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < zs.length - 1; j++) {
		if (xs[i] < 0 || zs[j] < 0 || xs[i+1] > width || zs[j+1] > length) continue;
		cells.push({ id: i + '-' + j, x: xs[i], z: zs[j], widthM: xs[i+1]-xs[i], lengthM: zs[j+1]-zs[j] });
	}
	return cells;
}
type ZoneRect = AreaRect & { zone: 'noEntry' | 'staffOnly' };
// No Entry beats Staff Only beats Free; with any Free areas, the ground outside them is Staff Only
function movementBlocks(p: SimulationPayload): ZoneRect[] {
	const allowed = p.allowedAreas ?? [];
	const restricted = p.restrictedAreas ?? [];
	const staffOnly = p.staffOnlyAreas ?? [];
	if (!allowed.length) return [...restricted.map(a => ({ ...a, zone: 'noEntry' as const })),
		...staffOnly.map(a => ({ ...a, zone: 'staffOnly' as const }))];
	return areaGrid(p, [...allowed, ...restricted, ...staffOnly]).flatMap((c): ZoneRect[] => {
		const inside = (a: AreaRect) => contains(a, c.x+c.widthM/2, c.z+c.lengthM/2);
		if (restricted.some(inside)) return [{ ...c, zone: 'noEntry' as const }];
		if (staffOnly.some(inside) || !allowed.some(inside)) return [{ ...c, zone: 'staffOnly' as const }];
		return [];
	});
}
function walkableCells(p: SimulationPayload) {
	const blocks = movementBlocks(p);
	const buildings = p.buildings.map(b => ({ id: b.id, x: b.positionM.x-b.footprintM.widthM/2,
		z: b.positionM.z-b.footprintM.depthM/2, widthM: b.footprintM.widthM, lengthM: b.footprintM.depthM }));
	const obstacles = (p.obstacles ?? []).map(b => ({ id: b.id, x: b.x-b.widthM/2, z: b.z-b.depthM/2, widthM: b.widthM, lengthM: b.depthM }));
	const excluded = [...blocks, ...buildings, ...obstacles];
	return areaGrid(p, excluded).filter(c => c.widthM > 0.5 && c.lengthM > 0.5 &&
		!excluded.some(a => contains(a, c.x+c.widthM/2, c.z+c.lengthM/2)));
}

async function loadLayout(payload: SimulationPayload) {
	const blocks = movementBlocks(payload);
	const freeCells = walkableCells(payload);
	if (!freeCells.length) throw new Error('No accessible floor remains in this layout.');
	const snapshot = await backend.getSnapshot();
	if (blocks.length && (snapshot.version ?? 1) < 4)
		throw new Error('Movement areas require a backend supporting restricted obstacles (version 4 or newer).');
	await clearServer();
	if ((snapshot.version ?? 1) >= 4) await backend.request('simulation.bounds', payload.dimensionsM);

	await requestAll([
		...(payload.obstacles ?? []).map(b => ['obstacle.add', {
			id: b.id, x: b.x, y: b.z, widthM: b.widthM, depthM: b.depthM
		}] as [string, Record<string, unknown>]),
		...blocks.map(area => ['obstacle.add', {
			id: 'restricted-' + area.id, x: area.x + area.widthM / 2,
			y: area.z + area.lengthM / 2, widthM: area.widthM, depthM: area.lengthM, zone: area.zone
		}] as [string, Record<string, unknown>]),
		...payload.buildings.map((building) => [
			'building.add',
			{
				id: building.id,
				buildingType: building.buildingType,
				size: building.size,
				label: building.isSittingArea ? 'Sitting Area' : building.id,
				x: building.positionM.x,
				y: building.positionM.z,
				widthM: building.footprintM.widthM,
				depthM: building.footprintM.depthM
			}
		] as [string, Record<string, unknown>]),
		...payload.zones.paths.map((path) => [
			'path.add',
			{
				id: path.id,
				x1: path.startM.x,
				z1: path.startM.z,
				x2: path.endM.x,
				z2: path.endM.z,
				widthM: path.widthM
			}
		] as [string, Record<string, unknown>]),
		...payload.zones.openAreas.map((area) => [
			'openArea.add',
			{
				id: area.id,
				x: area.xM,
				z: area.zM,
				widthM: area.widthM,
				lengthM: area.lengthM
			}
		] as [string, Record<string, unknown>])
	]);

	const peopleCount = Math.max(10, Math.min(500, payload.visitorCount ?? 80));
	const seededUsers = Array.from({ length: peopleCount }, (_, index) => {
		const xRatio = ((index * 0.61803398875) % 1);
		const yRatio = ((index * 0.75487766625) % 1);
		const cell = freeCells[index % freeCells.length];
		// every 10th person is staff, who may also walk through Staff Only areas
		const staff = index % 10 === 9;
		return {
			id: `fair-${staff ? 'staff-' : ''}${payload.layoutId}-${index + 1}`,
			staff,
			x: cell.x + xRatio * cell.widthM,
			y: cell.z + yRatio * cell.lengthM
		};
	});
	await requestAll(seededUsers.map((user) => ['user.add', user]));
	if (payload.buildings.length > 0) {
		await requestAll(seededUsers.map((user, index) => [
			'user.assignShop',
			{ userId: user.id, buildingId: payload.buildings[index % payload.buildings.length].id }
		]));
	}
	await backend.request('simulation.start');
}

export interface VehicleFrame {
	id: string;
	model: string;
	x: number;
	z: number;
	heading: number;
	state: string;
	waiting: number;
}

export interface SimulationFrame {
	tick: number;
	agents: BackendAgentFrame[];
	/** Cars and bikes outside the main gate, in park coordinates. */
	vehicles?: VehicleFrame[];
	/** People served so far, by building id. */
	served?: Record<string, number>;
}

export interface ServerItem {
	type: 'building' | 'obstacle';
	payload: Record<string, unknown>;
}

export interface SimulationBackendAdapter {
	getBaseUrl(): string;
	checkHealth(): Promise<{ connected: boolean; executionEnvironment: ExecutionEnvironment; executionDetail: string }>;
	start(payload: SimulationPayload): Promise<SimulationState>;
	pause(sessionId: string | null, current: SimulationState): Promise<SimulationState>;
	resume(current: SimulationState): Promise<SimulationState>;
	evacuate(current: SimulationState, gate?: { x: number; y: number }): Promise<SimulationState>;
	reset(payload: SimulationPayload, sessionId?: string | null): Promise<SimulationState>;
	subscribe(onFrame: (frame: SimulationFrame) => void, onDisconnect: () => void): void;
	/** Sends one change and waits for the server to accept it. */
	command(type: string, payload?: Record<string, unknown>): Promise<void>;
	/** Replaces everything on the server with a game park, without any people. */
	loadPark(items: ServerItem[]): Promise<void>;
	/** Plays through a shared park's room, or the engine again with null. */
	useServer(url: string | null): void;
	open(): Promise<void>;
	send(message: Record<string, unknown>): Promise<void>;
	onRoom(listener: (message: Record<string, unknown>) => void): void;
}

export const simulationAdapter: SimulationBackendAdapter = {
	getBaseUrl() {
		return WS_URL;
	},

	async checkHealth() {
		try {
			await backend.getSnapshot();
			await backend.request('ping');
			return {
				connected: true,
				executionEnvironment: executionEnvironment(),
				executionDetail: `Connected to ${executionEnvironment()} WebSocket backend (${WS_URL})`
			};
		} catch {
			return {
				connected: false,
				executionEnvironment: 'disconnected',
				executionDetail: `WebSocket backend unreachable at ${WS_URL}`
			};
		}
	},

	async start(payload: SimulationPayload): Promise<SimulationState> {
		try {
			await loadLayout(payload);
			const state = backend.currentState ?? await backend.getSnapshot();
			return frontendState(state, payload, 'Connected to WebSocket crowd simulation.');
		} catch (err) {
			return {
				sessionId: null,
				status: 'disconnected',
				tick: 0,
				backendConnected: false,
				executionEnvironment: 'disconnected',
				executionDetail: `WebSocket backend unreachable at ${WS_URL}`,
				message: `Could not start simulation (${err instanceof Error ? err.message : 'offline'}). Start the C++ WebSocket server on port 6050.`,
				agents: [],
				telemetry: null,
				lastPayload: payload
			};
		}
	},

	async pause(_sessionId: string | null, current: SimulationState): Promise<SimulationState> {
		try {
			await backend.request('simulation.pause');
			return frontendState(backend.currentState ?? {}, current.lastPayload, 'Simulation paused by WebSocket backend.');
		} catch (err) {
			return { ...current, message: `Pause failed (${err instanceof Error ? err.message : 'offline'}).` };
		}
	},

	async resume(current: SimulationState): Promise<SimulationState> {
		try {
			await backend.request('simulation.start');
			return frontendState(backend.currentState ?? {}, current.lastPayload, 'Simulation resumed by WebSocket backend.');
		} catch (err) {
			return { ...current, message: `Resume failed (${err instanceof Error ? err.message : 'offline'}).` };
		}
	},

	async evacuate(current: SimulationState, gate?: { x: number; y: number }): Promise<SimulationState> {
		try {
			await backend.request('user.allLeave', { x: gate?.x ?? 0, y: gate?.y ?? 0 });
			return frontendState(
				backend.currentState ?? {},
				current.lastPayload,
				'Evacuation triggered: all visitors directed to exit.'
			);
		} catch (err) {
			return { ...current, message: `Evacuation failed (${err instanceof Error ? err.message : 'offline'}).` };
		}
	},

	async reset(payload: SimulationPayload): Promise<SimulationState> {
		try {
			await backend.request('simulation.reset');
			return frontendState(backend.currentState ?? {}, payload, 'Simulation reset by WebSocket backend.');
		} catch {
			return {
				sessionId: null,
				status: 'disconnected',
				tick: 0,
				backendConnected: false,
				executionEnvironment: 'disconnected',
				executionDetail: `WebSocket backend unreachable at ${WS_URL}`,
				message: `Simulation reset failed (WebSocket backend offline at ${WS_URL}).`,
				agents: [],
				telemetry: null,
				lastPayload: payload
			};
		}
	},

	subscribe(onFrame, onDisconnect) {
		backend.tickListeners.add((message) => {
			const state = backend.currentState ?? {};
			onFrame({
				tick: state.simulation?.tick ?? 0,
				agents: (state.users ?? []).map((user) => ({
					id: user.id,
					x: user.x,
					z: user.y,
					state: user.state,
					buildingId: user.targetBuildingId
				})),
				vehicles: (state.vehicles ?? []).map((vehicle) => ({ ...vehicle, z: vehicle.y })),
				served: message.served
			});
		});
		backend.disconnectListeners.add(onDisconnect);
	},

	async command(type, payload) {
		await backend.request(type, payload);
	},

	async loadPark(items) {
		const before = await clearServer();
		if ((before.version ?? 1) < 4) throw new Error('old-server');
		await requestAll(items.map((item) => [`${item.type}.add`, item.payload]));
		await backend.request('simulation.start');
	},

	useServer(url) {
		backend.useServer(url ?? ENGINE_URL);
	},

	open() {
		return backend.connect();
	},

	send(message) {
		return backend.send(message);
	},

	onRoom(listener) {
		backend.roomListeners.add(listener);
	}
};
