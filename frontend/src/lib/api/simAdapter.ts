import type {
	BackendAgentFrame,
	FairLayout,
	SimulationPayload,
	SimulationState,
	SizeDefaults
} from '#lib/types/fair.js';
import { getBuildingFootprint } from '#lib/utils/units.js';

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '');

export function serializeLayoutForBackend(
	layout: FairLayout,
	sizeDefaults: SizeDefaults
): SimulationPayload {
	return {
		layoutId: layout.id,
		layoutName: layout.name,
		dimensionsM: { width: layout.widthM, length: layout.lengthM },
		sizeDefaultsM: JSON.parse(JSON.stringify(sizeDefaults)) as SizeDefaults,
		buildings: layout.buildings.map((b) => ({
			id: b.id,
			buildingType: b.buildingType,
			size: b.size,
			positionM: { x: b.x, z: b.z },
			footprintM: { ...getBuildingFootprint(b, sizeDefaults) },
			isSittingArea: Boolean(b.isSittingArea)
		})),
		zones: {
			paths: layout.paths.map((p) => ({
				id: p.id,
				startM: { x: p.x1, z: p.z1 },
				endM: { x: p.x2, z: p.z2 },
				widthM: p.widthM,
				movement: 'bidirectional'
			})),
			openAreas: layout.openAreas.map((oa) => ({
				id: oa.id,
				xM: oa.x,
				zM: oa.z,
				widthM: oa.widthM,
				lengthM: oa.lengthM,
				movement: 'omnidirectional',
				isAutoFilled: Boolean(oa.isAutoFilled)
			}))
		}
	};
}

export interface SimulationBackendAdapter {
	start(payload: SimulationPayload): Promise<SimulationState>;
	pause(sessionId: string | null, current: SimulationState): Promise<SimulationState>;
	reset(payload: SimulationPayload): Promise<SimulationState>;
	pollFrames?(sessionId: string): Promise<{ tick: number; agents: BackendAgentFrame[] }>;
}

/**
 * Thin typed adapter for crowd simulation.
 * Frontend never runs crowd/simulation logic; all behaviour comes from the backend.
 */
export const simulationAdapter: SimulationBackendAdapter = {
	async start(payload: SimulationPayload): Promise<SimulationState> {
		if (!API_BASE) {
			// TODO: connect to backend (POST /api/simulation/start with SimulationPayload)
			return {
				sessionId: null,
				status: 'disconnected',
				tick: 0,
				backendConnected: false,
				message:
					'Simulation payload prepared for backend (TODO: connect to backend endpoint /api/simulation/start).',
				agents: [],
				lastPayload: payload
			};
		}

		try {
			// TODO: connect to backend - verify exact endpoint path & response schema when backend route is added
			const res = await fetch(`${API_BASE}/api/simulation/start`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(payload)
			});
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			const data = (await res.json()) as {
				sessionId?: string;
				tick?: number;
				agents?: BackendAgentFrame[];
			};
			return {
				sessionId: data.sessionId ?? `sim-${Date.now()}`,
				status: 'running',
				tick: data.tick ?? 0,
				backendConnected: true,
				message: 'Connected to backend simulation.',
				agents: data.agents ?? [],
				lastPayload: payload
			};
		} catch (err) {
			return {
				sessionId: null,
				status: 'disconnected',
				tick: 0,
				backendConnected: false,
				message: `Backend simulation unavailable (${err instanceof Error ? err.message : 'offline'}). TODO: connect to backend.`,
				agents: [],
				lastPayload: payload
			};
		}
	},

	async pause(sessionId: string | null, current: SimulationState): Promise<SimulationState> {
		if (!API_BASE || !sessionId) {
			// TODO: connect to backend (POST /api/simulation/pause)
			return {
				...current,
				status: current.backendConnected ? 'paused' : 'disconnected',
				message: current.backendConnected
					? 'Simulation paused.'
					: 'Paused (TODO: connect to backend /api/simulation/pause).'
			};
		}

		try {
			// TODO: connect to backend - verify exact endpoint path when backend route is added
			const res = await fetch(`${API_BASE}/api/simulation/pause`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ sessionId })
			});
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			return {
				...current,
				status: 'paused',
				message: 'Simulation paused by backend.'
			};
		} catch (err) {
			return {
				...current,
				status: 'paused',
				message: `Pause fallback (${err instanceof Error ? err.message : 'offline'}). TODO: connect to backend.`
			};
		}
	},

	async reset(payload: SimulationPayload): Promise<SimulationState> {
		if (!API_BASE) {
			// TODO: connect to backend (POST /api/simulation/reset)
			return {
				sessionId: null,
				status: 'idle',
				tick: 0,
				backendConnected: false,
				message: 'Simulation reset (TODO: connect to backend /api/simulation/reset).',
				agents: [],
				lastPayload: payload
			};
		}

		try {
			// TODO: connect to backend - verify exact endpoint path when backend route is added
			const res = await fetch(`${API_BASE}/api/simulation/reset`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ layoutId: payload.layoutId })
			});
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			return {
				sessionId: null,
				status: 'idle',
				tick: 0,
				backendConnected: true,
				message: 'Simulation reset by backend.',
				agents: [],
				lastPayload: payload
			};
		} catch {
			return {
				sessionId: null,
				status: 'idle',
				tick: 0,
				backendConnected: false,
				message: 'Simulation reset locally (TODO: connect to backend).',
				agents: [],
				lastPayload: payload
			};
		}
	}
};
