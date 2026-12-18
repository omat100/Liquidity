// Exact backend-defined enums (object::Size and object::BuildingType)
export type Size = 'small' | 'medium' | 'large' | 'ultraLarge';
export type BuildingType = 'Stall' | 'HeaterTent' | 'Stage';

export type DistanceUnit = 'm' | 'ft';
export type EditorMode = 'edit' | 'simulate' | 'game';
export type EditTool = 'select' | 'draw_path' | 'draw_open_area';

export interface SizeDimensions {
	widthM: number;
	depthM: number;
}

export type SizeDefaults = Record<Size, SizeDimensions>;

export interface PlacedBuilding {
	catalogKey?: string;
	id: string;
	buildingType: BuildingType;
	size: Size;
	/** Center X coordinate in meters from layout top-left (0..widthM) */
	x: number;
	/** Center Z coordinate in meters from layout top-left (0..lengthM) */
	z: number;
	label: string;
	/** Frontend-only flag: true only for the Sitting Area preset (HeaterTent + ultraLarge) */
	isSittingArea?: boolean;
}

export interface PathZone {
	id: string;
	kind: 'Path';
	x1: number;
	z1: number;
	x2: number;
	z2: number;
	widthM: number;
}

export interface OpenAreaZone {
	id: string;
	kind: 'OpenArea';
	x: number;
	z: number;
	widthM: number;
	lengthM: number;
	isAutoFilled?: boolean;
}

export type MovementZone = PathZone | OpenAreaZone;

export interface FairLayout {
	id: string;
	name: string;
	description?: string;
	widthM: number;
	lengthM: number;
	buildings: PlacedBuilding[];
	paths: PathZone[];
	openAreas: OpenAreaZone[];
	isPreset?: boolean;
}

export interface PaletteDragPayload {
	catalogKey?: string;
	buildingType: BuildingType;
	size: Size;
	label: string;
	isSittingArea: boolean;
}

export interface UltraLargeWarning {
	buildingId: string;
	buildingType: BuildingType;
	label: string;
	message: string;
}

export interface SimulationPayload {
	obstacles?: Array<{ id: string; x: number; z: number; widthM: number; depthM: number }>;
	visitorCount?: number;
	restrictedAreas?: Array<{ id: string; x: number; z: number; widthM: number; lengthM: number }>;
	allowedAreas?: Array<{ id: string; x: number; z: number; widthM: number; lengthM: number }>;
	staffOnlyAreas?: Array<{ id: string; x: number; z: number; widthM: number; lengthM: number }>;
	layoutId: string;
	layoutName: string;
	dimensionsM: { width: number; length: number };
	sizeDefaultsM: SizeDefaults;
	buildings: Array<{
		id: string;
		buildingType: BuildingType;
		size: Size;
		positionM: { x: number; z: number };
		footprintM: SizeDimensions;
		isSittingArea: boolean;
	}>;
	zones: {
		paths: Array<{
			id: string;
			startM: { x: number; z: number };
			endM: { x: number; z: number };
			widthM: number;
			movement: 'bidirectional';
		}>;
		openAreas: Array<{
			id: string;
			xM: number;
			zM: number;
			widthM: number;
			lengthM: number;
			movement: 'omnidirectional';
			isAutoFilled: boolean;
		}>;
	};
}

export type SimulationStatus = 'idle' | 'running' | 'paused' | 'disconnected';
export type ExecutionEnvironment = 'local' | 'aws' | 'disconnected';

export interface BackendAgentFrame {
	id: string;
	x: number;
	z: number;
	state?: string;
	buildingId?: string | null;
}

export interface SimulationTelemetry {
	maxDensity: number;
	crushSeconds: number;
	hotspot: { x: number; z: number };
	congestionCause: string;
}

export interface BeforeAfterComparison {
	before: SimulationTelemetry;
	after: SimulationTelemetry;
	changesApplied: string[];
	densityReductionPct: number;
	crushTimeReductionSec: number;
}

export interface SimulationState {
	sessionId: string | null;
	status: SimulationStatus;
	tick: number;
	backendConnected: boolean;
	executionEnvironment: ExecutionEnvironment;
	executionDetail: string;
	message: string;
	agents: BackendAgentFrame[];
	telemetry: SimulationTelemetry | null;
	lastPayload: SimulationPayload | null;
}
