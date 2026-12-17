export type ObstacleType = 'stall' | 'heater_tent' | 'stage' | 'barricade';
export type WeatherType = 'dry_cold' | 'snow' | 'icy_rain';
export type ExitEdge = 'north' | 'south' | 'east' | 'west';
export type AppMode = 'replay' | 'editor' | 'diff';

export interface Obstacle {
	id: string;
	type: ObstacleType;
	x: number;
	y: number;
	w: number;
	h: number;
	label: string;
}

export interface HazardZone {
	id: string;
	type: 'ice_patch';
	x: number;
	y: number;
	w: number;
	h: number;
	speedMultiplier: number;
}

export interface ExitGate {
	id: string;
	edge: ExitEdge;
	x: number;
	y: number;
	widthM: number;
	isEmergency: boolean;
}

export interface ScenarioConfig {
	crowdCount: number;
	weather: WeatherType;
	closedExitIds: string[];
	seed: number;
}

export interface VenueLayout {
	schemaVersion: number;
	id: string;
	name: string;
	subtitle?: string;
	widthM: number;
	heightM: number;
	obstacles: Obstacle[];
	hazardZones: HazardZone[];
	exits: ExitGate[];
	scenario: ScenarioConfig;
}

export interface CedarViolation {
	ruleId: string;
	message: string;
	objectIds: string[];
}

export interface ValidationMetrics {
	openExitCount: number;
	openEmergencyExitCount: number;
	minAisleWidthCm: number;
	hasHeater: boolean;
	minHeaterClearanceCm: number;
	minExitClearanceCm: number;
}

export interface ValidationResult {
	allowed: boolean;
	metrics: ValidationMetrics;
	violations: CedarViolation[];
}

export interface RunKpis {
	p50EgressSec: number;
	p95EgressSec: number;
	maxEgressSec: number;
	peakDensity: number;
	crushSeconds: number;
	hotspot: { x: number; y: number };
	scenariosRun: number;
	mode: 'local' | 'aws';
}

export type PatchOp =
	| { op: 'move_obstacle'; id: string; x: number; y: number }
	| { op: 'resize_obstacle'; id: string; w: number; h: number }
	| {
			op: 'add_obstacle';
			type: ObstacleType;
			x: number;
			y: number;
			w: number;
			h: number;
			label: string;
	  }
	| { op: 'remove_obstacle'; id: string }
	| { op: 'set_exit_closed'; id: string; closed: boolean };

export interface CopilotResponse {
	assistantMessage: string;
	patchOps: PatchOp[];
	candidateLayout: VenueLayout;
	validation: ValidationResult;
}

export interface CopilotMessage {
	id: string;
	prompt: string;
	response: CopilotResponse;
	applied?: boolean;
	timestamp: string;
}

export interface ReplayData {
	version: number;
	numFrames: number;
	numAgents: number;
	dtSec: number;
	widthM: number;
	heightM: number;
	/** Flat Float32Array: length = numFrames * numAgents * 3 ([x, y, congestionNorm]) */
	frames: Float32Array;
}

export interface SimRunResult {
	runId: string;
	layoutSnapshot: VenueLayout;
	kpis: RunKpis;
	replay: ReplayData;
	heatmap: Float32Array;
	validation: ValidationResult;
}

export interface CameraSyncState {
	pos: [number, number, number];
	target: [number, number, number];
	seq: number;
}