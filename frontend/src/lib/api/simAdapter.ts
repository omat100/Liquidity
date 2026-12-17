import type {
	BackendAgentFrame,
	ExecutionEnvironment,
	FairLayout,
	SimulationPayload,
	SimulationState,
	SimulationTelemetry,
	SizeDefaults
} from '#lib/types/fair.js';
import { getBuildingFootprint } from '#lib/utils/units.js';

const DEFAULT_LOCAL_API = 'http://localhost:6050';
const CONFIGURED_API = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '');
const API_BASE = CONFIGURED_API || DEFAULT_LOCAL_API;

function inferExecutionEnvironment(
	reported?: string | null
): { env: ExecutionEnvironment; detail: string } {
	const explicit = (reported ?? import.meta.env.VITE_EXECUTION_ENV ?? '').toLowerCase();
	const isAwsUrl =
		/\.(amazonaws\.com|awsapprunner\.com|amplifyapp\.com|cloudfront\.net)/i.test(API_BASE);

	if (explicit === 'aws' || isAwsUrl) {
		return {
			env: 'aws',
			detail: `Executed on AWS (${API_BASE})`
		};
	}

	return {
		env: 'local',
		detail: `Executed locally on your computer (${API_BASE})`
	};
}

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
	getBaseUrl(): string;
	checkHealth(): Promise<{
		connected: boolean;
		executionEnvironment: ExecutionEnvironment;
		executionDetail: string;
	}>;
	start(payload: SimulationPayload): Promise<SimulationState>;
	pause(sessionId: string | null, current: SimulationState): Promise<SimulationState>;
	reset(payload: SimulationPayload, sessionId?: string | null): Promise<SimulationState>;
	pollFrames(sessionId: string): Promise<{
		tick: number;
		status: string;
		agents: BackendAgentFrame[];
		telemetry: SimulationTelemetry | null;
		executionEnvironment: ExecutionEnvironment;
		executionDetail: string;
	}>;
}

/**
 * Typed adapter connecting the Svelte frontend to the Flask simulation backend
 * (either local on your computer at http://localhost:6050 or remote on AWS via VITE_API_BASE_URL).
 */
export const simulationAdapter: SimulationBackendAdapter = {
	getBaseUrl() {
		return API_BASE;
	},

	async checkHealth() {
		const controller = new AbortController();
		const timer = setTimeout(() => controller.abort(), 2500);
		try {
			const res = await fetch(`${API_BASE}/api/simulation/health`, {
				method: 'GET',
				signal: controller.signal
			});
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			const data = (await res.json()) as { executionEnvironment?: string };
			const exec = inferExecutionEnvironment(data.executionEnvironment);
			return {
				connected: true,
				executionEnvironment: exec.env,
				executionDetail: exec.detail
			};
		} catch {
			return {
				connected: false,
				executionEnvironment: 'disconnected' as ExecutionEnvironment,
				executionDetail: `Backend unreachable at ${API_BASE}`
			};
		} finally {
			clearTimeout(timer);
		}
	},

	async start(payload: SimulationPayload): Promise<SimulationState> {
		try {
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
				telemetry?: SimulationTelemetry | null;
				executionEnvironment?: string;
			};
			const exec = inferExecutionEnvironment(data.executionEnvironment);
			return {
				sessionId: data.sessionId ?? `sim-${Date.now()}`,
				status: 'running',
				tick: data.tick ?? 0,
				backendConnected: true,
				executionEnvironment: exec.env,
				executionDetail: exec.detail,
				message:
					exec.env === 'aws'
						? 'Connected to AWS simulation backend.'
						: 'Connected to local simulation backend.',
				agents: data.agents ?? [],
				telemetry: data.telemetry ?? null,
				lastPayload: payload
			};
		} catch (err) {
			return {
				sessionId: null,
				status: 'disconnected',
				tick: 0,
				backendConnected: false,
				executionEnvironment: 'disconnected',
				executionDetail: `Backend unreachable at ${API_BASE}`,
				message: `Simulation backend unavailable (${err instanceof Error ? err.message : 'offline'}). Start backend with "python -m backend" or set VITE_API_BASE_URL for AWS.`,
				agents: [],
				telemetry: null,
				lastPayload: payload
			};
		}
	},

	async pause(sessionId: string | null, current: SimulationState): Promise<SimulationState> {
		if (!sessionId) {
			return {
				...current,
				status: current.backendConnected ? 'paused' : 'disconnected',
				message: current.backendConnected
					? 'Simulation paused.'
					: 'Backend not connected.'
			};
		}

		try {
			const res = await fetch(`${API_BASE}/api/simulation/pause`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ sessionId })
			});
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			const data = (await res.json()) as { executionEnvironment?: string };
			const exec = inferExecutionEnvironment(data.executionEnvironment);
			return {
				...current,
				status: 'paused',
				executionEnvironment: exec.env,
				executionDetail: exec.detail,
				message: 'Simulation paused by backend.'
			};
		} catch (err) {
			return {
				...current,
				status: 'paused',
				message: `Pause failed (${err instanceof Error ? err.message : 'offline'}).`
			};
		}
	},

	async reset(payload: SimulationPayload, sessionId?: string | null): Promise<SimulationState> {
		try {
			const res = await fetch(`${API_BASE}/api/simulation/reset`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ layoutId: payload.layoutId, sessionId: sessionId ?? null })
			});
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			const data = (await res.json()) as { executionEnvironment?: string };
			const exec = inferExecutionEnvironment(data.executionEnvironment);
			return {
				sessionId: null,
				status: 'idle',
				tick: 0,
				backendConnected: true,
				executionEnvironment: exec.env,
				executionDetail: exec.detail,
				message: 'Simulation reset by backend.',
				agents: [],
				telemetry: null,
				lastPayload: payload
			};
		} catch {
			return {
				sessionId: null,
				status: 'idle',
				tick: 0,
				backendConnected: false,
				executionEnvironment: 'disconnected',
				executionDetail: `Backend unreachable at ${API_BASE}`,
				message: `Simulation reset (backend offline at ${API_BASE}).`,
				agents: [],
				telemetry: null,
				lastPayload: payload
			};
		}
	},

	async pollFrames(sessionId: string) {
		const res = await fetch(`${API_BASE}/api/simulation/frames/${encodeURIComponent(sessionId)}`);
		if (!res.ok) throw new Error(`HTTP ${res.status}`);
		const data = (await res.json()) as {
			tick?: number;
			status?: string;
			agents?: BackendAgentFrame[];
			telemetry?: SimulationTelemetry | null;
			executionEnvironment?: string;
		};
		const exec = inferExecutionEnvironment(data.executionEnvironment);
		return {
			tick: data.tick ?? 0,
			status: data.status ?? 'running',
			agents: data.agents ?? [],
			telemetry: data.telemetry ?? null,
			executionEnvironment: exec.env,
			executionDetail: exec.detail
		};
	}
};
