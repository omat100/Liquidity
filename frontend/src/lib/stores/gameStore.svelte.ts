import { simulationAdapter, type SimulationFrame, type VehicleFrame } from '#lib/api/simAdapter.js';
import {
	getGameItem,
	EXTERIOR_KEYS,
	getItemFootprint,
	getItemVisitors,
	getUpgrade,
	MECHANICS,
	UPKEEP,
	type GameCategory,
	type GameItemDef,
	type GameSize,
	type TileKind,
	type ZoneKind
} from '#lib/data/gameCatalog.js';

type PaintKind = NonNullable<GameItemDef['tile']>;
import type { BackendAgentFrame } from '#lib/types/fair.js';
import { snapToGrid } from '#lib/utils/units.js';

export const PARK_SIZE_M = 84;
export const TILE_M = 4;
export const GATE_TILE = '10,20';
const START_COINS = 1000;
const MAX_VISITORS = 120;
const SAVE_KEY = 'markettwin-park-v1';

export interface ParkItem {
	id: string;
	key: string;
	size: GameSize;
	x: number;
	z: number;
	/** Everything paid for it so far. Selling returns half. */
	spent: number;
}

interface ItemStats {
	served: number;
	earned: number;
	/** Rides only, in percent. Missing means as good as new. */
	condition?: number;
	broken?: boolean;
}

interface SavedPark {
	attractionLayoutVersion?: number;
	items: ParkItem[];
	tiles: Record<string, TileKind>;
	zones?: Record<string, ZoneKind>;
	stats: Record<string, ItemStats>;
	coins: number;
	mechanics?: number;
}

/** What the owner's browser sends to the others in a shared park. */
export interface SharedPark extends SavedPark {
	paused: boolean;
	incomePerMinute: number;
	repairs: Record<string, number>;
}

interface Rect {
	x1: number;
	z1: number;
	x2: number;
	z2: number;
}

export interface Placing {
	key: string;
	size: GameSize;
	/** Set when an existing item is being moved. */
	moveId: string | null;
}

const overlaps = (a: Rect, b: Rect) =>
	a.x1 < b.x2 - 1e-4 && a.x2 > b.x1 + 1e-4 && a.z1 < b.z2 - 1e-4 && a.z2 > b.z1 + 1e-4;

function bodyRect(def: GameItemDef, size: GameSize, x: number, z: number, grow = 0): Rect {
	const { widthM, depthM } = getItemFootprint(def, size);
	return {
		x1: x - widthM / 2 - grow,
		z1: z - depthM / 2 - grow,
		x2: x + widthM / 2 + grow,
		z2: z + depthM / 2 + grow
	};
}

/** Room for the visitors' line in front, matching Building::getSpot on the server. */
export function lineRect(def: GameItemDef, size: GameSize, x: number, z: number): Rect | null {
	if (!def.buildingType) return null;
	const front = z + getItemFootprint(def, size).depthM / 2;
	return { x1: x - 2.6, z1: front, x2: x + 4.4, z2: front + 1.6 };
}

function tileRect(tile: string): Rect {
	const [cx, cz] = tile.split(',').map(Number);
	return { x1: cx * TILE_M, z1: cz * TILE_M, x2: (cx + 1) * TILE_M, z2: (cz + 1) * TILE_M };
}

const LAST_TILE = PARK_SIZE_M / TILE_M - 1;

/** Which side of the park a fence tile is on, top and bottom first at the corners. */
export function gateSide(tile: string): 'n' | 's' | 'e' | 'w' | null {
	const [cx, cz] = tile.split(',').map(Number);
	if (cz === LAST_TILE) return 's';
	if (cz === 0) return 'n';
	if (cx === LAST_TILE) return 'e';
	if (cx === 0) return 'w';
	return null;
}

/** The fence tile nearest to a spot, which may also be in the middle of the park or outside it. */
export function fenceTile(x: number, z: number): string {
	const clamp = (value: number) => Math.max(0, Math.min(LAST_TILE, Math.floor(value / TILE_M)));
	const nearest = Math.min(x, PARK_SIZE_M - x, z, PARK_SIZE_M - z);
	if (nearest === z) return `${clamp(x)},0`;
	if (nearest === PARK_SIZE_M - z) return `${clamp(x)},${LAST_TILE}`;
	return `${nearest === x ? 0 : LAST_TILE},${clamp(z)}`;
}

/** Where visitors come in and go out at a gate, just inside the fence. */
function gatePoint(tile: string): { x: number; z: number } {
	const [cx, cz] = tile.split(',').map(Number);
	const side = gateSide(tile);
	return {
		x: side === 'e' ? PARK_SIZE_M - 0.8 : side === 'w' ? 0.8 : (cx + 0.5) * TILE_M,
		z: side === 's' ? PARK_SIZE_M - 0.8 : side === 'n' ? 0.8 : (cz + 0.5) * TILE_M
	};
}

/** Visitors who come by car park nose-in on either side of the road outside the main gate. */
export const VEHICLE_MODELS = ['1980s-boxy-sedan', '1990s-family-sedan', '1990s-minivan', 'lime-green-hatchback-car'].map(
	(name) => ({ url: `/models/vehicles/cars/${name}.glb`, lengthM: 4.4, seats: 4 })
);
const MAIN_GATE = gatePoint(GATE_TILE);
/** Every spot touches the road, so no car drives through another; nearest the gate first. */
export const PARKING_SPOTS = Array.from({ length: 8 }, (_, i) => PARK_SIZE_M + 5 + i * 3.6).flatMap((z) =>
	[-5.6, 5.6].map((dx) => ({ x: MAIN_GATE.x + dx, z }))
);

const gateRect: Rect = { x1: 39, z1: PARK_SIZE_M - 4, x2: 45, z2: PARK_SIZE_M };

const PARK_ATTRACTIONS: Array<[string, number, number]> = [
	['cafe', 28, 73],
	['iceRink', 57, 72]
];

/** Place the two attractions near the entrance, avoiding existing objects and paths. */
function addParkAttractions(park: SavedPark): SavedPark {
	const items = [...park.items];
	const occupied = [...Object.keys(park.tiles), ...Object.keys(park.zones ?? {})].map(tileRect);
	for (const [key, preferredX, preferredZ] of PARK_ATTRACTIONS) {
		if (items.some((item) => item.key === key)) continue;
		const def = getGameItem(key)!;
		const size = def.size ?? 'small';
		const fits = (x: number, z: number) => {
			const body = bodyRect(def, size, x, z, 0.5);
			const line = lineRect(def, size, x, z);
			const inside = (r: Rect) => r.x1 >= 1 && r.z1 >= 1 && r.x2 <= PARK_SIZE_M - 1 && r.z2 <= PARK_SIZE_M - 1;
			if (!inside(body) || (line && !inside(line))) return false;
			if (overlaps(body, gateRect) || (line && overlaps(line, gateRect))) return false;
			if (occupied.some((r) => overlaps(body, r) || (line && overlaps(line, r)))) return false;
			return !items.some((item) => {
				const other = getGameItem(item.key)!;
				const r = bodyRect(other, item.size, item.x, item.z, 0.5);
				const q = lineRect(other, item.size, item.x, item.z);
				return overlaps(body, r) || (line && overlaps(line, r)) || (q && (overlaps(body, q) || (line && overlaps(line, q))));
			});
		};
		const candidates = [{ x: preferredX, z: preferredZ }];
		for (let z = 5; z < PARK_SIZE_M - 4; z++) {
			for (let x = 5; x < PARK_SIZE_M - 4; x++) candidates.push({ x, z });
		}
		candidates.sort((a, b) =>
			Math.hypot(a.x - preferredX, a.z - preferredZ) - Math.hypot(b.x - preferredX, b.z - preferredZ)
		);
		const spot = candidates.find(({ x, z }) => fits(x, z));
		if (spot) {
			let id = 'park-' + key;
			while (items.some((item) => item.id === id)) id += '-new';
			items.push({ id, key, size, ...spot, spent: 0 });
		}
	}
	return { ...park, items, attractionLayoutVersion: 3 };
}

function emptyPark(): SavedPark {
	return addParkAttractions({ items: [], tiles: { [GATE_TILE]: 'gate' }, zones: {}, stats: {}, coins: START_COINS });
}

/** Centre the old park in the expanded area and retain its paths, objects and balance. */
function expandSavedPark(park: SavedPark): SavedPark {
	const offset = 16;
	const tileOffset = offset / TILE_M;
	const removed = park.items.filter((item) => ['cafe', 'iceRink', 'igloo'].includes(item.key));
	const stats = { ...park.stats };
	for (const item of removed) delete stats[item.id];
	const shiftTiles = <T>(tiles: Record<string, T>): Record<string, T> => Object.fromEntries(
		Object.entries(tiles).map(([tile, kind]) => {
			const [x, z] = tile.split(',').map(Number);
			return [(x + tileOffset) + ',' + (z + tileOffset), kind];
		})
	);
	const tiles = shiftTiles(park.tiles);
	// The old entrance is now an interior path tile.
	if (tiles['10,16'] === 'gate') tiles['10,16'] = 'path';
	tiles[GATE_TILE] = 'gate';
	return addParkAttractions({
		...park,
		items: park.items.filter((item) => !['cafe', 'iceRink', 'igloo'].includes(item.key))
			.map((item) => ({ ...item, x: item.x + offset, z: item.z + offset })),
		tiles,
		zones: shiftTiles(park.zones ?? {}),
		stats,
		coins: park.coins + removed.reduce((sum, item) => sum + (item.spent || 0), 0)
	});
}
function loadPark(): SavedPark {
	try {
		const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem(SAVE_KEY);
		if (!raw) return emptyPark();
		const saved = JSON.parse(raw) as SavedPark;
		if (!Array.isArray(saved.items) || !Number.isFinite(saved.coins)) return emptyPark();
		// gates used to stand anywhere as items, now they are fence tiles: pay those back
		const isOldGate = (item: ParkItem) => !!getGameItem(item.key)?.tile;
		const refund = saved.items.filter(isOldGate).reduce((sum, item) => sum + (item.spent || 0), 0);
		const park: SavedPark = {
			attractionLayoutVersion: saved.attractionLayoutVersion,
			items: saved.items.filter(
				(item) => getGameItem(item.key) && !isOldGate(item) && Number.isFinite(item.x) && Number.isFinite(item.z)
			),
			tiles: { ...saved.tiles, ...((saved.attractionLayoutVersion ?? 0) >= 3 ? { [GATE_TILE]: 'gate' as const } : {}) },
			zones: saved.zones ?? {},
			stats: saved.stats ?? {},
			coins: Math.max(0, saved.coins) + refund,
			mechanics: Math.max(0, Math.min(MECHANICS.max, Math.floor(saved.mechanics ?? 0) || 0))
		};
		if ((park.attractionLayoutVersion ?? 0) < 3) {
			const updated = expandSavedPark(park);
			try {
				localStorage.setItem(SAVE_KEY, JSON.stringify(updated));
			} catch {
				// The updated layout can still be displayed if storage is unavailable.
			}
			return updated;
		}
		return park;
	} catch {
		return emptyPark();
	}
}

function toServer(item: ParkItem): { type: 'building' | 'obstacle'; payload: Record<string, unknown> } {
	const def = getGameItem(item.key)!;
	const at = { id: item.id, x: item.x, y: item.z };
	if (!def.buildingType) {
		return { type: 'obstacle', payload: { ...at, widthM: def.trunkM, depthM: def.trunkM } };
	}
	const footprint = getItemFootprint(def, item.size);
	return {
		type: 'building',
		payload: { ...at, ...footprint, buildingType: def.buildingType, size: item.size, label: def.name }
	};
}

/** A zone tile as the C++ server's zone obstacle. */
function zoneToServer(tile: string, zone: ZoneKind) {
	const rect = tileRect(tile);
	return { id: 'zone-' + tile, x: (rect.x1 + rect.x2) / 2, y: (rect.z1 + rect.z2) / 2, widthM: TILE_M, depthM: TILE_M, zone };
}
const isZone = (kind: string): kind is ZoneKind | 'free' => kind === 'noEntry' || kind === 'staffOnly' || kind === 'free';

const WAGE_SECONDS = 15;
const isMechanic = (agent: BackendAgentFrame) => agent.id.startsWith('mechanic-');

class GameStore {
	private readonly saved = loadPark();
	items = $state.raw<ParkItem[]>(this.saved.items);
	tiles = $state.raw<Record<string, TileKind>>(this.saved.tiles);
	zones = $state.raw<Record<string, ZoneKind>>(this.saved.zones ?? {});
	stats = $state.raw<Record<string, ItemStats>>(this.saved.stats);
	coins = $state(this.saved.coins);
	mechanics = $state(this.saved.mechanics ?? 0);
	/** Seconds a mechanic has worked on each broken ride. */
	repairs = $state.raw<Record<string, number>>({});

	category = $state<GameCategory | null>(null);
	editingLayout = $state(false);
	placing = $state.raw<Placing | null>(null);
	selectedId = $state<string | null>(null);
	paused = $state(false);
	message = $state<string | null>(null);
	/** Shown until it is fixed, unlike message. */
	serverProblem = $state<string | null>(null);

	visitors = $state(0);
	lines = $state.raw<Record<string, number>>({});
	incomePerMinute = $state(0);
	/** In someone else's shared park: their browser runs the game, this one shows it. */
	guest = $state(false);
	/** Set while playing together: guests send their actions, the owner sends the park. */
	onAction: ((name: string, args: unknown[]) => void) | null = null;
	onPark: ((park: SharedPark) => void) | null = null;
	/** Pictures of the real models, filled in by the canvas. */
	pictures = $state.raw<Record<string, string>>({});

	/** Latest positions. Read every frame by the canvas, so not reactive. */
	agents: BackendAgentFrame[] = [];
	onEarned: ((id: string, coins: number) => void) | null = null;

	private open = false;
	private live = false;
	private connecting = false;
	private queue: Promise<void> = Promise.resolve();
	private lastServed: Record<string, number> = {};
	private earnings: Array<{ at: number; coins: number }> = [];
	private timers: Array<ReturnType<typeof setInterval>> = [];
	private messageTimer: ReturnType<typeof setTimeout> | null = null;
	private nextVisitor = 0;
	private unpaidSeconds = 0;
	private lastStaffCheck = 0;
	private changed = false;

	gates = $derived(
		Object.keys(this.tiles)
			.filter((tile) => this.tiles[tile] === 'gate')
			.map(gatePoint)
	);
	vehicles = $state.raw<VehicleFrame[]>([]);
	/** The parking spot each vehicle was sent to, and its group until the engine shows it. */
	private spotOf = new Map<string, { spot: number; passengers: number; seen: boolean; at: number }>();
	/** Visitors and mechanics on their way out. */
	private leaving = new Set<string>();
	/** Lines each visitor has been through, and how many they came for. */
	private visits = new Map<string, { count: number; inLine: boolean; wants: number }>();

	selected = $derived(this.items.find((item) => item.id === this.selectedId) ?? null);
	wantedVisitors = $derived(
		Math.min(
			MAX_VISITORS,
			this.items.reduce((sum, item) => sum + getItemVisitors(getGameItem(item.key)!, item.size), 0)
		)
	);

	constructor() {
		if (typeof window === 'undefined') return;
		simulationAdapter.subscribe(this.handleFrame, this.handleDisconnect);
		window.addEventListener('pagehide', () => this.save());
	}

	enter() {
		this.open = true;
		this.connect();
		this.timers = [
			setInterval(() => {
				if (!this.live && !this.connecting) this.connect();
			}, 4000),
			setInterval(() => {
				this.updateVisitors();
				this.updateMechanics();
			}, 350),
			setInterval(() => {
				if (this.guest) return;
				const now = performance.now();
				this.earnings = this.earnings.filter((entry) => now - entry.at < 60_000);
				this.incomePerMinute = this.earnings.reduce((sum, entry) => sum + entry.coins, 0);
				if (this.changed) this.save();
			}, 1000)
		];
	}

	leave() {
		this.editingLayout = false;
		this.open = false;
		this.timers.forEach(clearInterval);
		this.timers = [];
		this.save();
		this.cancel();
		this.category = null;
		this.paused = false;
		const wasLive = this.live;
		this.handleDisconnect();
		if (wasLive && !this.guest) simulationAdapter.command('simulation.reset').catch(() => {});
	}

	/** Loads the whole park into the server and lets visitors in. */
	connect() {
		this.live = false;
		this.connecting = true;
		this.queue = this.queue.then(async () => {
			try {
				if (!this.open) return;
				if (this.guest) {
					// the owner has already loaded the shared park
					await simulationAdapter.open();
					this.serverProblem = null;
					this.live = true;
					return;
				}
				const sent = this.items;
				const sentZones = this.zones;
				const closed = this.brokenIds();
				await simulationAdapter.loadPark([
					...sent.map((item) => {
						const { type, payload } = toServer(item);
						return { type, payload: { ...payload, open: !closed.includes(item.id) } };
					}),
					...Object.entries(sentZones).map(([tile, zone]) => ({ type: 'obstacle' as const, payload: zoneToServer(tile, zone) }))
				]);
				if (!this.open) return;
				this.lastServed = {};
				this.serverProblem = null;
				this.live = true;
				// anything built or repaired while the park was loading
				if (this.items !== sent || this.zones !== sentZones || String(closed) !== String(this.brokenIds())) this.connect();
				else if (this.paused) await simulationAdapter.command('simulation.pause');
			} catch (err) {
				this.serverProblem =
					err instanceof Error && err.message === 'old-server'
						? 'Your C++ server is an older version. Rebuild and restart it to let visitors in.'
						: 'Visitors can’t come in: the C++ server is not answering.';
			} finally {
				this.connecting = false;
			}
		});
	}

	private send(type: string, payload: Record<string, unknown>) {
		if (!this.live) return;
		this.queue = this.queue.then(async () => {
			if (!this.live) return;
			try {
				await simulationAdapter.command(type, payload);
			} catch {
				// the server and the park no longer match, so start over from the park
				if (this.open && this.live) this.connect();
			}
		});
	}

	private handleDisconnect = () => {
		this.live = false;
		this.agents = [];
		this.vehicles = [];
		this.spotOf.clear();
		this.visitors = 0;
		this.lines = {};
		this.repairs = {};
		this.leaving.clear();
		this.visits.clear();
	};

	/** Walks someone to the nearest gate, the server takes them away there. */
	private sendOut(agent: BackendAgentFrame) {
		const away = (gate: { x: number; z: number }) => Math.hypot(gate.x - agent.x, gate.z - agent.z);
		// those who came by car or bike leave by the main gate, their vehicle is outside it
		const gate = agent.id.startsWith('vehicle-')
			? MAIN_GATE
			: this.gates.reduce((best, other) => (away(other) < away(best) ? other : best));
		this.leaving.add(agent.id);
		simulationAdapter
			.command('user.leave', { id: agent.id, x: gate.x, y: gate.z })
			.catch(() => this.leaving.delete(agent.id));
	}

	private handleFrame = (frame: SimulationFrame) => {
		if (!this.live) return;
		this.agents = frame.agents;
		this.vehicles = frame.vehicles ?? [];
		for (const [id, booking] of this.spotOf) {
			if (this.vehicles.some((vehicle) => vehicle.id === id)) booking.seen = true;
			else if (booking.seen || Date.now() - booking.at > 5000) this.spotOf.delete(id);
		}
		const visitors = frame.agents.filter((agent) => !isMechanic(agent));
		if (this.visitors !== visitors.length) this.visitors = visitors.length;

		const lines: Record<string, number> = {};
		for (const agent of visitors) {
			if (agent.state === 'arrived' && agent.buildingId) {
				lines[agent.buildingId] = (lines[agent.buildingId] ?? 0) + 1;
			}
		}
		if (JSON.stringify(lines) !== JSON.stringify(this.lines)) this.lines = lines;
		if (this.guest) return;

		// visitors go home after the attractions they came for
		const here = new Set(frame.agents.map((agent) => agent.id));
		for (const id of this.leaving) if (!here.has(id)) this.leaving.delete(id);
		for (const id of this.visits.keys()) if (!here.has(id)) this.visits.delete(id);
		for (const agent of visitors) {
			const inLine = agent.state === 'arrived' && !!agent.buildingId;
			const seen = this.visits.get(agent.id) ?? { count: 0, inLine: false, wants: 3 + Math.floor(Math.random() * 4) };
			if (seen.inLine && !inLine) seen.count++;
			seen.inLine = inLine;
			this.visits.set(agent.id, seen);
			if (seen.count >= seen.wants && !inLine && agent.state !== 'leaving' && !this.leaving.has(agent.id)) {
				this.sendOut(agent);
			}
		}

		for (const item of this.items) {
			const served = frame.served?.[item.id];
			if (served === undefined) continue;
			const fresh = served - (this.lastServed[item.id] ?? 0);
			this.lastServed[item.id] = served;
			if (fresh <= 0) continue;
			const coins = fresh * (getGameItem(item.key)!.income ?? 0);
			const before = this.stats[item.id] ?? { served: 0, earned: 0 };
			this.stats = {
				...this.stats,
				[item.id]: { ...before, served: before.served + fresh, earned: before.earned + coins }
			};
			this.wear(item, fresh);
			this.coins += coins;
			this.earnings.push({ at: performance.now(), coins });
			this.changed = true;
			this.onEarned?.(item.id, coins);
		}
	};

	private setStats(id: string, change: Partial<ItemStats>) {
		this.stats = { ...this.stats, [id]: { ...(this.stats[id] ?? { served: 0, earned: 0 }), ...change } };
		this.changed = true;
	}

	getCondition(id: string): number {
		return this.stats[id]?.condition ?? 100;
	}

	isBroken(id: string): boolean {
		return !!this.stats[id]?.broken;
	}

	private brokenIds(): string[] {
		return this.items.filter((item) => this.isBroken(item.id)).map((item) => item.id);
	}

	private wear(item: ParkItem, visitors: number) {
		const def = getGameItem(item.key)!;
		if (def.buildingType !== 'Ride' || this.isBroken(item.id)) return;
		let condition = this.getCondition(item.id);
		let broken = false;
		for (let i = 0; i < visitors && !broken; i++) {
			condition = Math.max(0, condition - UPKEEP.wear);
			const risk = Math.max(0, 1 - condition / UPKEEP.safeAbove) * UPKEEP.breakChance;
			broken = condition === 0 || Math.random() < risk;
		}
		this.setStats(item.id, { condition, broken });
		if (!broken) return;
		this.send('building.update', { id: item.id, open: false });
		this.say(`${def.name} broke down!${this.mechanics ? '' : ' Hire a mechanic or repair it yourself.'}`);
	}

	/** What it costs to service a working ride, or to repair a broken one right away. */
	fixPrice(item: ParkItem): number {
		const { price } = getGameItem(item.key)!;
		if (this.isBroken(item.id)) return Math.ceil(price * UPKEEP.repairCost);
		return Math.ceil((price * UPKEEP.serviceCost * (100 - this.getCondition(item.id))) / 100);
	}

	fix(item: ParkItem) {
		if (this.guest) return this.onAction?.('fix', [item.id]);
		const price = this.fixPrice(item);
		if (price && this.pay(price)) this.setFixed(item.id);
	}

	private setFixed(id: string) {
		const wasBroken = this.isBroken(id);
		this.setStats(id, { condition: 100, broken: false });
		const { [id]: _done, ...repairs } = this.repairs;
		this.repairs = repairs;
		if (wasBroken) this.send('building.update', { id, open: true });
	}

	hire() {
		if (this.guest) return this.onAction?.('hire', []);
		if (this.mechanics >= MECHANICS.max || !this.pay(MECHANICS.hirePrice)) return;
		this.mechanics++;
		this.changed = true;
	}

	letGo() {
		if (this.guest) return this.onAction?.('letGo', []);
		if (!this.mechanics) return;
		this.mechanics--;
		this.changed = true;
	}

	/** Wages, broken rides, and as many mechanics in the park as were hired. */
	private updateMechanics() {
		const now = performance.now();
		const seconds = Math.min(1.5, (now - this.lastStaffCheck) / 1000);
		this.lastStaffCheck = now;
		if (!this.live || this.paused || this.guest) return;

		this.unpaidSeconds = this.mechanics ? this.unpaidSeconds + seconds : 0;
		if (this.unpaidSeconds >= WAGE_SECONDS) {
			this.unpaidSeconds -= WAGE_SECONDS;
			const wage = (MECHANICS.wagePerMinute * WAGE_SECONDS) / 60;
			while (this.mechanics && this.coins < this.mechanics * wage) {
				this.mechanics--;
				this.say('A mechanic quit: there were no coins for the wages.');
			}
			this.coins -= this.mechanics * wage;
			this.earnings.push({ at: now, coins: -this.mechanics * wage });
			this.changed = true;
		}

		const broken = this.items.filter((item) => this.isBroken(item.id));
		const brokenIds = new Set<string | null | undefined>(broken.map((item) => item.id));
		const staff = this.agents.filter(
			(agent) => isMechanic(agent) && !this.leaving.has(agent.id) && agent.state !== 'leaving'
		);
		const free = staff.filter((agent) => !brokenIds.has(agent.buildingId));
		if (staff.length < this.mechanics) {
			this.send('user.add', {
				id: `mechanic-${Date.now().toString(36)}-${this.nextVisitor++}`,
				x: PARK_SIZE_M / 2,
				y: PARK_SIZE_M - 0.8,
				staff: true
			});
		} else if (staff.length > this.mechanics) {
			this.sendOut(free[0] ?? staff[0]);
			return;
		}

		for (const item of broken) {
			const coming = staff.filter((agent) => agent.buildingId === item.id);
			if (coming.some((agent) => agent.state === 'arrived')) {
				const worked = (this.repairs[item.id] ?? 0) + seconds;
				this.repairs = { ...this.repairs, [item.id]: worked };
				if (worked >= UPKEEP.repairSeconds) {
					this.setFixed(item.id);
					this.say(`${getGameItem(item.key)!.name} is working again.`);
				}
			} else if (!coming.length && free.length) {
				const away = (agent: BackendAgentFrame) => Math.hypot(agent.x - item.x, agent.z - item.z);
				const nearest = free.reduce((best, agent) => (away(agent) < away(best) ? agent : best));
				free.splice(free.indexOf(nearest), 1);
				// they may have been let go in the meantime, then another one is sent
				simulationAdapter.command('user.assignShop', { id: nearest.id, buildingId: item.id }).catch(() => {});
			}
		}
	}

	/** Visitors trickle in through the gates until the park is as busy as it deserves. */
	private updateVisitors() {
		if (!this.live || this.paused || this.guest) return;
		const visitors = this.agents.filter(
			(agent) => !isMechanic(agent) && !this.leaving.has(agent.id) && agent.state !== 'leaving'
		);
		// people still sitting in a parked car are on their way too
		let coming = this.vehicles.reduce((sum, vehicle) => sum + vehicle.waiting, 0);
		for (const booking of this.spotOf.values()) if (!booking.seen) coming += booking.passengers;
		const taken = new Set([...this.spotOf.values()].map((booking) => booking.spot));
		const spot = PARKING_SPOTS.findIndex((_, i) => !taken.has(i));
		if (visitors.length + coming < this.wantedVisitors && spot >= 0 && Math.random() < 0.5) {
			const model = VEHICLE_MODELS[Math.floor(Math.random() * VEHICLE_MODELS.length)];
			const id = `vehicle-${Date.now().toString(36)}-${this.nextVisitor++}`;
			const passengers = 1 + Math.floor(Math.random() * model.seats);
			this.spotOf.set(id, { spot, passengers, seen: false, at: Date.now() });
			this.send('vehicle.add', {
				id,
				model: model.url,
				passengers,
				x: PARKING_SPOTS[spot].x,
				y: PARKING_SPOTS[spot].z,
				gateX: MAIN_GATE.x,
				gateY: MAIN_GATE.z
			});
		} else if (visitors.length + coming < this.wantedVisitors) {
			const gate = this.gates[Math.floor(Math.random() * this.gates.length)];
			this.send('user.add', {
				id: `visitor-${Date.now().toString(36)}-${this.nextVisitor++}`,
				x: gate.x - 1 + Math.random() * 2,
				y: gate.z - 1 + Math.random() * 2
			});
		} else if (visitors.length > this.wantedVisitors) {
			// someone in a line goes a little later, when they are done
			const leaving = visitors.find((agent) => agent.state !== 'arrived');
			if (leaving) this.sendOut(leaving);
		}
	}

	private save() {
		this.changed = false;
		if (this.guest) return;
		this.onPark?.({
			items: this.items,
			tiles: this.tiles,
			zones: this.zones,
			stats: this.stats,
			coins: this.coins,
			mechanics: this.mechanics,
			paused: this.paused,
			incomePerMinute: this.incomePerMinute,
			repairs: this.repairs
		});
		try {
			const park: SavedPark = {
				attractionLayoutVersion: 3,
				items: this.items,
				tiles: this.tiles,
				zones: this.zones,
				stats: this.stats,
				coins: this.coins,
				mechanics: this.mechanics
			};
			localStorage.setItem(SAVE_KEY, JSON.stringify(park));
		} catch {
			this.say('This browser won’t let the park be saved.');
		}
	}

	say(text: string) {
		this.message = text;
		if (this.messageTimer) clearTimeout(this.messageTimer);
		this.messageTimer = setTimeout(() => (this.message = null), 2600);
	}

	private pay(price: number): boolean {
		if (this.coins < price) {
			this.say(`You need ${price - this.coins} more coins.`);
			return false;
		}
		this.coins -= price;
		return true;
	}

	toggleCategory(category: GameCategory) {
		this.category = this.category === category ? null : category;
		this.placing = null;
		this.selectedId = null;
	}

	startPlacing(key: string) {
		const def = getGameItem(key)!;
		if (EXTERIOR_KEYS.has(key)) return;
		if ((key === 'cafe' || key === 'iceRink') && this.items.some((item) => item.key === key)) {
			this.say(`Your park already has a ${def.name}. Select it to move it.`);
			return;
		}
		if (this.coins < def.price) {
			this.say(`You need ${def.price - this.coins} more coins.`);
			return;
		}
		this.selectedId = null;
		this.placing = this.placing?.key === key ? null : { key, size: def.size ?? 'small', moveId: null };
	}

	startMoving(item: ParkItem) {
		this.category = null;
		this.selectedId = null;
		this.placing = { key: item.key, size: item.size, moveId: item.id };
	}

	cancel() {
		this.placing = null;
		this.selectedId = null;
	}

	snap(key: string, size: GameSize, x: number, z: number): { x: number; z: number } {
		const { widthM, depthM } = getItemFootprint(getGameItem(key)!, size);
		const fit = (value: number, half: number) =>
			Math.max(1 + half, Math.min(PARK_SIZE_M - 1 - half, snapToGrid(value)));
		return { x: fit(x, widthM / 2), z: fit(z, depthM / 2) };
	}

	canPlace(key: string, size: GameSize, x: number, z: number, ignoreId: string | null = null): boolean {
		const def = getGameItem(key)!;
		if (EXTERIOR_KEYS.has(key)) return false;
		if ((key === 'cafe' || key === 'iceRink') && this.items.some((item) => item.key === key && item.id !== ignoreId)) return false;
		const body = bodyRect(def, size, x, z);
		const line = lineRect(def, size, x, z);
		const wide = bodyRect(def, size, x, z, 0.5);
		const inside = (rect: Rect, edge: number) =>
			rect.x1 >= edge && rect.z1 >= edge && rect.x2 <= PARK_SIZE_M - edge && rect.z2 <= PARK_SIZE_M - edge;
		if (!inside(body, 1) || (line && !inside(line, 0.5))) return false;
		if (overlaps(body, gateRect) || (line && overlaps(line, gateRect))) return false;
		if (Object.keys(this.tiles).some((tile) => overlaps(body, tileRect(tile)))) return false;
		// attractions and their lines stay out of zones
		const zoned = (rect: Rect | null) => !!rect && Object.keys(this.zones).some((tile) => overlaps(rect, tileRect(tile)));
		if (def.buildingType && (zoned(body) || zoned(line))) return false;

		return !this.items.some((other) => {
			if (other.id === ignoreId) return false;
			const otherDef = getGameItem(other.key)!;
			const otherLine = lineRect(otherDef, other.size, other.x, other.z);
			// attractions keep a gap between them that visitors fit through
			const bothBuildings = line && otherLine;
			const otherBody = bodyRect(otherDef, other.size, other.x, other.z, bothBuildings ? 0.5 : 0);
			return (
				overlaps(bothBuildings ? wide : body, otherBody) ||
				(line && overlaps(line, otherBody)) ||
				(otherLine && overlaps(body, otherLine)) ||
				(line && otherLine && overlaps(line, otherLine))
			);
		});
	}

	/** Puts down the item being placed or moved. Returns whether it worked. */
	place(x: number, z: number): boolean {
		const placing = this.placing;
		if (!placing) return false;
		const def = getGameItem(placing.key)!;
		if (!placing.moveId && this.coins < def.price) {
			this.say(`You need ${def.price - this.coins} more coins.`);
			return false;
		}
		const at = this.snap(placing.key, placing.size, x, z);
		if (!this.canPlace(placing.key, placing.size, at.x, at.z, placing.moveId)) {
			this.say('It doesn’t fit here.');
			return false;
		}
		if (this.guest) {
			this.onAction?.('place', [at.x, at.z, placing]);
			if (placing.moveId || def.buildingType) this.placing = null;
			return true;
		}

		if (placing.moveId) {
			const moved = this.items.find((item) => item.id === placing.moveId);
			if (!moved) return false;
			const next = { ...moved, ...at };
			this.items = this.items.map((item) => (item.id === next.id ? next : item));
			const { type, payload } = toServer(next);
			if (type === 'building') this.send('building.update', { id: next.id, x: next.x, y: next.z });
			else {
				this.send('obstacle.remove', { id: next.id });
				this.send('obstacle.add', payload);
			}
			this.placing = null;
			this.selectedId = next.id;
		} else {
			if (!this.pay(def.price)) return false;
			const item: ParkItem = {
				id: `${def.key}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
				key: def.key,
				size: placing.size,
				...at,
				spent: def.price
			};
			this.items = [...this.items, item];
			const { type, payload } = toServer(item);
			this.send(`${type}.add`, payload);
			// keep planting trees and lamps, but build attractions one at a time
			if (def.buildingType || this.coins < def.price) this.placing = null;
		}
		this.changed = true;
		return true;
	}

	upgrade(item: ParkItem) {
		const upgrade = getUpgrade(getGameItem(item.key)!, item.size);
		if (!upgrade) return;
		if (this.guest) return this.onAction?.('upgrade', [item.id]);
		if (!this.canPlace(item.key, upgrade.size, item.x, item.z, item.id)) {
			this.say('There is no room to grow here. Try moving it first.');
			return;
		}
		if (!this.pay(upgrade.price)) return;
		const next = { ...item, size: upgrade.size, spent: item.spent + upgrade.price };
		this.items = this.items.map((other) => (other.id === item.id ? next : other));
		this.send('building.update', {
			id: item.id,
			size: next.size,
			...getItemFootprint(getGameItem(item.key)!, next.size)
		});
		this.changed = true;
	}

	sellPrice(item: ParkItem): number {
		return Math.floor(item.spent / 2);
	}

	sell(item: ParkItem) {
		if (this.guest) {
			this.selectedId = null;
			return this.onAction?.('sell', [item.id]);
		}
		this.items = this.items.filter((other) => other.id !== item.id);
		const { [item.id]: _removed, ...stats } = this.stats;
		this.stats = stats;
		this.coins += this.sellPrice(item);
		this.selectedId = null;
		this.send(`${toServer(item).type}.remove`, { id: item.id });
		this.changed = true;
	}

	canPaint(tile: string, kind?: PaintKind): boolean {
		if (kind === 'gate' && (!gateSide(tile) || this.zones[tile])) return false;
		if (kind === 'free') return !!this.zones[tile];
		const rect = tileRect(tile);
		if (rect.x1 < 0 || rect.z1 < 0 || rect.x2 > PARK_SIZE_M || rect.z2 > PARK_SIZE_M) return false;
		if (kind && isZone(kind)) {
			// a zone may lie over paths and trees, but not on a gate, an attraction or its line
			if (this.tiles[tile] === 'gate') return false;
			return !this.items.some((item) => {
				const def = getGameItem(item.key)!;
				const line = lineRect(def, item.size, item.x, item.z);
				return !!def.buildingType && (overlaps(rect, bodyRect(def, item.size, item.x, item.z)) || (!!line && overlaps(rect, line)));
			});
		}
		return !this.items.some((item) =>
			overlaps(rect, bodyRect(getGameItem(item.key)!, item.size, item.x, item.z))
		);
	}

	private paintZone(tile: string, kind: ZoneKind | 'free') {
		const current = this.zones[tile];
		if (current === kind || (kind === 'free' && !current)) return;
		if (this.guest) return this.onAction?.('paint', [tile, kind]);
		if (kind !== 'free' && (!this.canPaint(tile, kind) || !this.pay(getGameItem(kind)!.price))) return;
		const { [tile]: _removed, ...zones } = this.zones;
		this.zones = kind === 'free' ? zones : { ...zones, [tile]: kind };
		if (current) {
			this.coins += Math.floor(getGameItem(current)!.price / 2);
			this.send('obstacle.remove', { id: 'zone-' + tile });
		}
		if (kind !== 'free') this.send('obstacle.add', zoneToServer(tile, kind));
		this.changed = true;
	}

	paint(tile: string, kind: PaintKind) {
		if (isZone(kind)) return this.paintZone(tile, kind);
		const current = this.tiles[tile];
		if (tile === GATE_TILE || current === kind) return;
		if (this.guest) return this.onAction?.('paint', [tile, kind]);
		const refund = current ? Math.floor(getGameItem(current)!.price / 2) : 0;
		if (kind === 'erase') {
			if (!current) return;
			const { [tile]: _removed, ...tiles } = this.tiles;
			this.tiles = tiles;
		} else {
			if (!this.canPaint(tile, kind) || !this.pay(getGameItem(kind)!.price)) return;
			this.tiles = { ...this.tiles, [tile]: kind };
		}
		this.coins += refund;
		this.changed = true;
	}

	togglePause() {
		if (this.guest) return this.onAction?.('togglePause', []);
		this.changed = true;
		this.paused = !this.paused;
		this.send(this.paused ? 'simulation.pause' : 'simulation.start', {});
	}

	/** The owner's browser runs an action another player asked for. */
	applyAction(name: string, args: unknown[]) {
		const item = this.items.find((other) => other.id === args[0]);
		const { placing, selectedId } = this;
		if (name === 'place') {
			this.placing = args[2] as Placing;
			this.place(args[0] as number, args[1] as number);
			this.placing = placing;
			this.selectedId = selectedId;
		} else if (name === 'upgrade' && item) this.upgrade(item);
		else if (name === 'sell' && item) {
			this.sell(item);
			if (selectedId !== item.id) this.selectedId = selectedId;
		} else if (name === 'fix' && item) this.fix(item);
		else if (name === 'hire') this.hire();
		else if (name === 'letGo') this.letGo();
		else if (name === 'paint') this.paint(args[0] as string, args[1] as PaintKind);
		else if (name === 'togglePause') this.togglePause();
		this.save();
	}

	/** The owner's browser sends the park now, for someone who just came in. */
	sharePark() {
		if (this.onPark) this.save();
	}

	/** A guest shows the park the owner sent. */
	setPark(park: SharedPark) {
		this.items = park.items;
		this.tiles = park.tiles;
		this.zones = park.zones ?? {};
		this.stats = park.stats;
		this.coins = park.coins;
		this.mechanics = park.mechanics ?? 0;
		this.paused = park.paused;
		this.incomePerMinute = park.incomePerMinute;
		this.repairs = park.repairs;
		if (this.selectedId && !this.items.some((item) => item.id === this.selectedId)) this.selectedId = null;
	}

	/** Starts or stops playing in a shared park. Leaving brings back this browser's own park. */
	setShared(guest: boolean) {
		const wasGuest = this.guest;
		this.guest = guest;
		this.cancel();
		if (wasGuest && !guest) {
			const park = loadPark();
			this.items = park.items;
			this.tiles = park.tiles;
			this.zones = park.zones ?? {};
			this.stats = park.stats;
			this.coins = park.coins;
			this.mechanics = park.mechanics ?? 0;
			this.paused = false;
			this.repairs = {};
			this.incomePerMinute = 0;
		}
		this.earnings = [];
		this.handleDisconnect();
		if (this.open) this.connect();
	}

	newPark() {
		if (this.guest) return this.say('Only the owner can start a new park.');
		const park = emptyPark();
		this.items = park.items;
		this.tiles = park.tiles;
		this.zones = {};
		this.stats = park.stats;
		this.coins = park.coins;
		this.mechanics = 0;
		this.earnings = [];
		this.incomePerMinute = 0;
		this.paused = false;
		this.category = null;
		this.cancel();
		this.save();
		this.handleDisconnect();
		this.connect();
	}
}

export const gameStore = new GameStore();
