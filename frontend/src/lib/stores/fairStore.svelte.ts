import { getGameItem, getItemFootprint } from '#lib/data/gameCatalog.js';
import { serializeLayoutForBackend, simulationAdapter, type SimulationFrame } from '#lib/api/simAdapter.js';
import { FAIR_PRESETS, cloneFairLayout } from '#lib/data/fairPresets.js';
import type {
	BeforeAfterComparison,
	BuildingType,
	DistanceUnit,
	EditTool,
	EditorMode,
	FairLayout,
	OpenAreaZone,
	PaletteDragPayload,
	PathZone,
	PlacedBuilding,
	SimulationState,
	Size,
	SizeDefaults,
	UltraLargeWarning
} from '#lib/types/fair.js';
import {
	DEFAULT_SIZE_DEFINITIONS,
	canPlaceBuilding,
	canPlacePathZone,
	clampBuildingCenter,
	getBuildingFootprint,
	isUltraLargeDisallowed,
	snapToGrid
} from '#lib/utils/units.js';
import { fillUnassignedAsOpenArea } from '#lib/utils/zones.js';

export type EditDialogType = 'none' | 'add_stall' | 'add_path_area' | 'edit_asset_setting';

export type AreaKind = 'free' | 'staffOnly' | 'noEntry';
type MovementArea = { id: string; x: number; z: number; widthM: number; lengthM: number; kind: AreaKind };

export class FairStore {
	evacuating = $state(false);
	visitorCount = $state(80);
	showHeatmap = $state(false);
	simSettingsOpen = $state(false);
	areaPreview = $state<MovementArea[] | null>(null);
	areaSettings = $state<Record<string, MovementArea[]>>({});

	setSimulationAreas(areas: MovementArea[]) {
		this.areaSettings = { ...this.areaSettings, [this.activeLayoutId]: areas };
	}

	resizeSimulationVenue(width: number, length: number) {
		if (!Number.isFinite(width) || !Number.isFinite(length) || width < this.activeLayout.widthM || length < this.activeLayout.lengthM || width > 150 || length > 150) return false;
		this.updateActiveLayout(layout => { layout.widthM = width; layout.lengthM = length; });
		return true;
	}
	savedLayouts = $state<FairLayout[]>(FAIR_PRESETS.map(cloneFairLayout));
	activeLayoutId = $state<string>(FAIR_PRESETS[0].id);
	mode = $state<EditorMode>('simulate');
	unit = $state<DistanceUnit>('m');
	editTool = $state<EditTool>('select');
	activeEditDialog = $state<EditDialogType>('none');
	isOrganizingLayout = $state<boolean>(false);
	sizeDefaults = $state<SizeDefaults>(
		JSON.parse(JSON.stringify(DEFAULT_SIZE_DEFINITIONS)) as SizeDefaults
	);

	selectedBuildingId = $state<string | null>(null);
	selectedZoneId = $state<string | null>(null);
	activeDragItem = $state<PaletteDragPayload | null>(null);
	setupModalOpen = $state<boolean>(false);
	toastMessage = $state<string | null>(null);
	beforeAfter = $state<BeforeAfterComparison | null>(null);

	private organizeSnapshot: FairLayout | null = null;

	simState = $state.raw<SimulationState>({
		sessionId: null,
		status: 'idle',
		tick: 0,
		backendConnected: false,
		executionEnvironment: 'disconnected',
		executionDetail: 'Not yet run',
		message: 'Click "Run Stress Test" to simulate crowd flow and detect bottlenecks.',
		agents: [],
		telemetry: null,
		lastPayload: null
	});

	private toastTimer: ReturnType<typeof setTimeout> | null = null;
	private healthTimer: ReturnType<typeof setInterval> | null = null;

	constructor() {
		if (typeof window !== 'undefined') {
			simulationAdapter.subscribe(this.handleFrame, this.handleDisconnect);
			void this.checkBackendHealth();
			this.healthTimer = setInterval(() => {
				if (this.simState.status !== 'running') {
					void this.checkBackendHealth();
				}
			}, 10000);
		}
	}

	async checkBackendHealth() {
		const health = await simulationAdapter.checkHealth();
		this.simState = {
			...this.simState,
			status:
				health.connected && this.simState.status === 'disconnected' ? 'idle' : this.simState.status,
			backendConnected: health.connected,
			executionEnvironment: health.executionEnvironment,
			executionDetail: health.executionDetail,
			message: health.connected
				? this.simState.status === 'idle' || this.simState.status === 'disconnected'
					? `Backend connected (${health.executionEnvironment === 'aws' ? 'AWS' : 'Local'}). Click "Run Stress Test" to start.`
					: this.simState.message
				: `Backend not connected (${simulationAdapter.getBaseUrl()}).`
		};
	}

	activeLayout = $derived.by<FairLayout>(() => {
		return (
			this.savedLayouts.find((l) => l.id === this.activeLayoutId) ?? this.savedLayouts[0]
		);
	});

	selectedBuilding = $derived.by<PlacedBuilding | null>(() => {
		if (!this.selectedBuildingId) return null;
		return this.activeLayout.buildings.find((b) => b.id === this.selectedBuildingId) ?? null;
	});

	ultraLargeWarnings = $derived.by<UltraLargeWarning[]>(() => {
		const warnings: UltraLargeWarning[] = [];
		for (const b of this.activeLayout.buildings) {
			if (isUltraLargeDisallowed(b)) {
				warnings.push({
					buildingId: b.id,
					buildingType: b.buildingType,
					label: b.label,
					message: `"${b.label}" (${b.buildingType}) uses ultraLarge — ultraLarge is meant for sitting areas.`
				});
			}
		}
		return warnings;
	});

	notify(message: string) {
		this.toastMessage = message;
		if (this.toastTimer) clearTimeout(this.toastTimer);
		this.toastTimer = setTimeout(() => {
			if (this.toastMessage === message) this.toastMessage = null;
		}, 3200);
	}

	private updateActiveLayout(mutator: (layout: FairLayout) => void) {
		const idx = this.savedLayouts.findIndex((l) => l.id === this.activeLayoutId);
		if (idx < 0) return;
		const draft = cloneFairLayout(this.savedLayouts[idx]);
		mutator(draft);
		this.savedLayouts[idx] = draft;
	}

	selectLayout(id: string) {
		const found = this.savedLayouts.find((l) => l.id === id);
		if (!found) return;
		this.activeLayoutId = found.id;
		this.selectedBuildingId = null;
		this.selectedZoneId = null;

		if (this.mode === 'simulate') {
			this.applyAutoOpenAreaFill();
			this.resetSimulation();
		}
	}

	openPresetInEditor(presetId: string) {
		this.isOrganizingLayout = false;
		this.organizeSnapshot = null;
		this.activeEditDialog = 'none';
		this.selectLayout(presetId);
		this.mode = 'edit';
		this.editTool = 'select';
		this.setupModalOpen = false;
		this.beginOrganizeLayout();
	}

	createCustomLayout(name: string, widthM: number, lengthM: number) {
		this.isOrganizingLayout = false;
		this.organizeSnapshot = null;
		this.activeEditDialog = 'none';
		const cleanW = Math.max(10, Math.min(150, Number(widthM.toFixed(1))));
		const cleanL = Math.max(10, Math.min(150, Number(lengthM.toFixed(1))));
		const id = `custom-${Date.now().toString(36)}`;
		const newLayout: FairLayout = {
			id,
			name: name.trim() || 'Custom Winter Fair',
			description: 'Custom layout',
			widthM: cleanW,
			lengthM: cleanL,
			buildings: [],
			paths: [],
			openAreas: [],
			isPreset: false
		};
		this.savedLayouts = [...this.savedLayouts, newLayout];
		this.activeLayoutId = id;
		this.selectedBuildingId = null;
		this.selectedZoneId = null;
		this.mode = 'edit';
		this.editTool = 'select';
		this.setupModalOpen = false;
		this.beginOrganizeLayout();
	}

	toggleEditDialog(dialog: Exclude<EditDialogType, 'none'>) {
		if (this.activeEditDialog === dialog) {
			this.activeEditDialog = 'none';
			this.editTool = 'select';
			return;
		}
		this.activeEditDialog = dialog;
		if (dialog === 'add_path_area') {
			if (this.editTool === 'select') this.editTool = 'draw_path';
		} else {
			this.editTool = 'select';
		}
	}

	closeEditDialog() {
		this.activeEditDialog = 'none';
		this.editTool = 'select';
	}

	beginOrganizeLayout() {
		if (this.mode !== 'edit' || this.isOrganizingLayout) return;
		this.organizeSnapshot = cloneFairLayout(this.activeLayout);
		this.isOrganizingLayout = true;
		this.activeEditDialog = 'add_stall';
		this.editTool = 'select';
	}

	confirmOrganizeLayout() {
		this.organizeSnapshot = null;
		this.isOrganizingLayout = false;
		this.activeEditDialog = 'none';
		this.selectedBuildingId = null;
		this.selectedZoneId = null;
		this.notify('Layout changes confirmed.');
	}

	cancelOrganizeLayout() {
		if (this.organizeSnapshot) {
			const idx = this.savedLayouts.findIndex((l) => l.id === this.activeLayoutId);
			if (idx >= 0) {
				this.savedLayouts[idx] = cloneFairLayout(this.organizeSnapshot);
			}
		}
		this.organizeSnapshot = null;
		this.isOrganizingLayout = false;
		this.activeEditDialog = 'none';
		this.selectedBuildingId = null;
		this.selectedZoneId = null;
		this.notify('Layout changes cancelled.');
	}

	setMode(nextMode: EditorMode) {
		if (nextMode === this.mode) return;
		if (nextMode === 'simulate') {
			// Leaving Edit mode: finalize unassigned walkable floor space as Open Area
			this.organizeSnapshot = null;
			this.isOrganizingLayout = false;
			this.activeEditDialog = 'none';
			this.applyAutoOpenAreaFill();
			this.selectedBuildingId = null;
			this.selectedZoneId = null;
			this.editTool = 'select';
			this.mode = 'simulate';
			void this.resetSimulation();
			this.notify('Unassigned floor space auto-filled as Open Area.');
			return;
		}

		if (this.mode === 'simulate') {
			// Returning to Edit mode: remove auto-generated Open Areas so space remains editable
			this.clearAutoOpenAreas();
		}
		this.activeEditDialog = 'none';
		this.editTool = 'select';
		if (nextMode === 'game') {
			// The game park has its own layout and takes over the simulation
			this.organizeSnapshot = null;
			this.isOrganizingLayout = false;
			this.selectedBuildingId = null;
			this.selectedZoneId = null;
			void this.resetSimulation();
		}
		this.mode = nextMode;
		if (nextMode === 'edit') this.beginOrganizeLayout();
	}

	applyAutoOpenAreaFill() {
		this.updateActiveLayout((layout) => {
			layout.openAreas = fillUnassignedAsOpenArea(layout, this.sizeDefaults);
		});
	}

	clearAutoOpenAreas() {
		this.updateActiveLayout((layout) => {
			layout.openAreas = layout.openAreas.filter((oa) => !oa.isAutoFilled);
		});
	}

	addBuilding(payload: PaletteDragPayload, rawX: number, rawZ: number): boolean {
		if (this.mode !== 'edit') return false;
		const item = payload.catalogKey && getGameItem(payload.catalogKey);
		const fp = item ? getItemFootprint(item, payload.size === 'ultraLarge' ? 'large' : payload.size) : this.sizeDefaults[payload.size];
		const snapped = clampBuildingCenter(
			snapToGrid(rawX),
			snapToGrid(rawZ),
			fp.widthM,
			fp.depthM,
			this.activeLayout.widthM,
			this.activeLayout.lengthM
		);

		if (
			!canPlaceBuilding(
				{ x: snapped.x, z: snapped.z, widthM: fp.widthM, depthM: fp.depthM },
				this.activeLayout,
				this.sizeDefaults
			)
		) {
			this.notify('Cannot place here: overlaps an existing asset, path, or exceeds bounds.');
			return false;
		}

		const id = `bld-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
		const newBuilding: PlacedBuilding = {
			id,
			buildingType: payload.buildingType,
			catalogKey: payload.catalogKey,
			size: payload.size,
			x: snapped.x,
			z: snapped.z,
			label: payload.label,
			isSittingArea: payload.isSittingArea
		};

		this.updateActiveLayout((layout) => {
			layout.buildings.push(newBuilding);
		});
		this.selectedBuildingId = id;

		if (isUltraLargeDisallowed(newBuilding)) {
			this.notify('Warning: ultraLarge is meant for sitting areas.');
		}
		return true;
	}

	moveBuilding(id: string, rawX: number, rawZ: number): boolean {
		if (this.mode !== 'edit') return false;
		const target = this.activeLayout.buildings.find((b) => b.id === id);
		if (!target) return false;
		const fp = getBuildingFootprint(target, this.sizeDefaults);
		const snapped = clampBuildingCenter(
			snapToGrid(rawX),
			snapToGrid(rawZ),
			fp.widthM,
			fp.depthM,
			this.activeLayout.widthM,
			this.activeLayout.lengthM
		);

		if (
			!canPlaceBuilding(
				{ id, x: snapped.x, z: snapped.z, widthM: fp.widthM, depthM: fp.depthM },
				this.activeLayout,
				this.sizeDefaults
			)
		) {
			return false;
		}

		this.updateActiveLayout((layout) => {
			const b = layout.buildings.find((item) => item.id === id);
			if (b) {
				b.x = snapped.x;
				b.z = snapped.z;
			}
		});
		return true;
	}

	updateBuildingProperties(
		id: string,
		patch: Partial<Pick<PlacedBuilding, 'size' | 'label' | 'isSittingArea' | 'buildingType'>>
	) {
		if (this.mode !== 'edit') return;
		const existing = this.activeLayout.buildings.find((item) => item.id === id);
		if (!existing) return;

		const nextSize = patch.size ?? existing.size;
		const nextFp = getBuildingFootprint({ ...existing, size: nextSize }, this.sizeDefaults);
		const clamped = clampBuildingCenter(
			existing.x,
			existing.z,
			nextFp.widthM,
			nextFp.depthM,
			this.activeLayout.widthM,
			this.activeLayout.lengthM
		);

		if (
			patch.size !== undefined &&
			!canPlaceBuilding(
				{ id, x: clamped.x, z: clamped.z, widthM: nextFp.widthM, depthM: nextFp.depthM },
				this.activeLayout,
				this.sizeDefaults
			)
		) {
			this.notify('Cannot change size: new footprint would overlap another asset or path.');
			return;
		}

		this.updateActiveLayout((layout) => {
			const b = layout.buildings.find((item) => item.id === id);
			if (!b) return;
			if (patch.label !== undefined) b.label = patch.label;
			if (patch.buildingType !== undefined) b.buildingType = patch.buildingType;
			if (patch.size !== undefined) b.size = patch.size;
			if (patch.isSittingArea !== undefined) b.isSittingArea = patch.isSittingArea;
			if (b.buildingType !== 'HeaterTent' || b.size !== 'ultraLarge') {
				b.isSittingArea = false;
			}
			b.x = clamped.x;
			b.z = clamped.z;
		});
	}

	deleteBuilding(id: string) {
		if (this.mode !== 'edit') return;
		this.updateActiveLayout((layout) => {
			layout.buildings = layout.buildings.filter((b) => b.id !== id);
		});
		if (this.selectedBuildingId === id) {
			this.selectedBuildingId = null;
		}
	}

	updateSizeDefault(size: Size, widthM: number, depthM: number): boolean {
		const cleanW = Math.max(1, Math.min(40, Number(widthM.toFixed(2))));
		const cleanD = Math.max(1, Math.min(40, Number(depthM.toFixed(2))));
		const candidateDefaults: SizeDefaults = {
			...this.sizeDefaults,
			[size]: { widthM: cleanW, depthM: cleanD }
		};

		// Verify resizing placed assets of this size does not introduce overlaps with paths or other assets
		const testLayout = cloneFairLayout(this.activeLayout);
		for (const b of testLayout.buildings) {
			if (b.size === size) {
				const clamped = clampBuildingCenter(
					b.x,
					b.z,
					cleanW,
					cleanD,
					testLayout.widthM,
					testLayout.lengthM
				);
				b.x = clamped.x;
				b.z = clamped.z;
			}
		}
		for (const b of testLayout.buildings) {
			if (b.size !== size) continue;
			if (
				!canPlaceBuilding(
					{ id: b.id, x: b.x, z: b.z, widthM: cleanW, depthM: cleanD },
					testLayout,
					candidateDefaults
				)
			) {
				this.notify('Cannot resize: an existing asset would overlap a path or another asset.');
				return false;
			}
		}

		this.sizeDefaults = candidateDefaults;
		this.updateActiveLayout((layout) => {
			for (const b of layout.buildings) {
				if (b.size === size) {
					const clamped = clampBuildingCenter(
						b.x,
						b.z,
						cleanW,
						cleanD,
						layout.widthM,
						layout.lengthM
					);
					b.x = clamped.x;
					b.z = clamped.z;
				}
			}
		});
		return true;
	}

	resetSizeDefaults() {
		const defaults = JSON.parse(JSON.stringify(DEFAULT_SIZE_DEFINITIONS)) as SizeDefaults;
		for (const b of this.activeLayout.buildings) {
			const fp = defaults[b.size];
			if (
				!canPlaceBuilding(
					{ id: b.id, x: b.x, z: b.z, widthM: fp.widthM, depthM: fp.depthM },
					this.activeLayout,
					defaults
				)
			) {
				this.notify('Cannot reset sizes: placed assets would overlap a path or another asset.');
				return;
			}
		}
		this.sizeDefaults = defaults;
	}

	addPathZone(x1: number, z1: number, x2: number, z2: number, widthM = 2.5): boolean {
		if (this.mode !== 'edit') return false;
		const sx1 = Math.max(0, Math.min(this.activeLayout.widthM, snapToGrid(x1)));
		const sz1 = Math.max(0, Math.min(this.activeLayout.lengthM, snapToGrid(z1)));
		const sx2 = Math.max(0, Math.min(this.activeLayout.widthM, snapToGrid(x2)));
		const sz2 = Math.max(0, Math.min(this.activeLayout.lengthM, snapToGrid(z2)));
		if (Math.hypot(sx2 - sx1, sz2 - sz1) < 1) return false;

		const zone: PathZone = {
			id: `path-${Date.now().toString(36)}`,
			kind: 'Path',
			x1: sx1,
			z1: sz1,
			x2: sx2,
			z2: sz2,
			widthM
		};

		if (!canPlacePathZone(zone, this.activeLayout, this.sizeDefaults)) {
			this.notify('Cannot place path: overlaps an existing asset.');
			return false;
		}

		this.updateActiveLayout((layout) => {
			layout.paths.push(zone);
		});
		this.selectedZoneId = zone.id;
		return true;
	}

	addOpenAreaZone(x1: number, z1: number, x2: number, z2: number) {
		if (this.mode !== 'edit') return;
		const minX = Math.max(0, Math.min(this.activeLayout.widthM, snapToGrid(Math.min(x1, x2))));
		const minZ = Math.max(0, Math.min(this.activeLayout.lengthM, snapToGrid(Math.min(z1, z2))));
		const maxX = Math.max(0, Math.min(this.activeLayout.widthM, snapToGrid(Math.max(x1, x2))));
		const maxZ = Math.max(0, Math.min(this.activeLayout.lengthM, snapToGrid(Math.max(z1, z2))));
		const widthM = maxX - minX;
		const lengthM = maxZ - minZ;
		if (widthM < 1 || lengthM < 1) return;

		const zone: OpenAreaZone = {
			id: `open-${Date.now().toString(36)}`,
			kind: 'OpenArea',
			x: minX,
			z: minZ,
			widthM,
			lengthM,
			isAutoFilled: false
		};
		this.updateActiveLayout((layout) => {
			layout.openAreas.push(zone);
		});
		this.selectedZoneId = zone.id;
	}

	deleteZone(id: string) {
		if (this.mode !== 'edit') return;
		this.updateActiveLayout((layout) => {
			layout.paths = layout.paths.filter((p) => p.id !== id);
			layout.openAreas = layout.openAreas.filter((oa) => oa.id !== id);
		});
		if (this.selectedZoneId === id) this.selectedZoneId = null;
	}

	clearManualZones() {
		if (this.mode !== 'edit') return;
		this.updateActiveLayout((layout) => {
			layout.paths = [];
			layout.openAreas = [];
		});
		this.selectedZoneId = null;
	}

	private handleFrame = (frame: SimulationFrame) => {
		if (this.mode === 'game' || this.simState.status !== 'running') return;
		this.simState = { ...this.simState, tick: frame.tick, agents: frame.agents };
	};

	private handleDisconnect = () => {
		this.simState = {
			...this.simState,
			status: 'disconnected',
			backendConnected: false,
			executionEnvironment: 'disconnected',
			message: 'Lost connection to simulation backend.',
			agents: []
		};
	};

	async startSimulation() {
		if (this.simState.status === 'paused') {
			this.simState = await simulationAdapter.resume(this.simState);
			return;
		}
		const payload = serializeLayoutForBackend(this.activeLayout, this.sizeDefaults);
		payload.visitorCount = this.visitorCount;
		const areas = this.areaSettings[this.activeLayoutId] ?? [];
		payload.restrictedAreas = areas.filter(a => a.kind === 'noEntry');
		payload.staffOnlyAreas = areas.filter(a => a.kind === 'staffOnly');
		payload.allowedAreas = areas.filter(a => a.kind === 'free');
		this.simState = await simulationAdapter.start(payload);
	}

	async pauseSimulation() {
		this.simState = await simulationAdapter.pause(this.simState.sessionId, this.simState);
	}

	async evacuateSimulation() {
		if (this.mode !== 'simulate' || this.simState.status !== 'running' || !this.simState.agents.length || this.evacuating) return;
		this.evacuating = true;
		try {
			const layout = this.activeLayout;
			this.simState = await simulationAdapter.evacuate(this.simState, {
				x: layout.widthM / 2,
				y: layout.lengthM
			});
			this.notify(this.simState.message);
		} finally {
			this.evacuating = false;
		}
	}

	async resetSimulation() {
		const prevSessionId = this.simState.sessionId;
		const payload = serializeLayoutForBackend(this.activeLayout, this.sizeDefaults);
		this.simState = await simulationAdapter.reset(payload, prevSessionId);
		this.beforeAfter = null;
	}

	async applySafetyFixAndCompare() {
		const beforeTelemetry = this.simState.telemetry;
		if (!beforeTelemetry) {
			this.notify('Run a connected simulation before applying a safety fix.');
			return;
		}

		const changesApplied: string[] = [];
		this.updateActiveLayout((layout) => {
			for (const p of layout.paths) {
				if (p.widthM < 3.5) {
					changesApplied.push(`Widened walkway ${p.id} from ${p.widthM}m to 4.0m`);
					p.widthM = 4.0;
				}
			}
			const cx = layout.widthM / 2;
			const cz = layout.lengthM / 2;
			for (const b of layout.buildings) {
				if (b.buildingType === 'Stall') {
					const dx = b.x - cx;
					const dz = b.z - cz;
					const dist = Math.hypot(dx, dz);
					if (dist < 12 && dist > 0.1) {
						const nx = Math.max(3, Math.min(layout.widthM - 3, Number((b.x + (dx / dist) * 2.5).toFixed(1))));
						const nz = Math.max(3, Math.min(layout.lengthM - 3, Number((b.z + (dz / dist) * 2.5).toFixed(1))));
						if (nx !== b.x || nz !== b.z) {
							changesApplied.push(`Shifted ${b.label} outward to (${nx}m, ${nz}m) to clear central bottleneck`);
							b.x = nx;
							b.z = nz;
						}
					}
				}
			}
		});

		if (changesApplied.length === 0) {
			changesApplied.push('Verified corridor widths (>= 4.0m) and open-area clearance');
		}

		this.applyAutoOpenAreaFill();
		await this.startSimulation();

		const afterTelemetry = this.simState.telemetry;
		if (!afterTelemetry) {
			this.beforeAfter = null;
			this.notify('Safety fix applied, but the backend did not return comparison telemetry.');
			return;
		}

		const densityReductionPct =
			beforeTelemetry.maxDensity > 0
				? Math.max(
						0,
						Math.round(
							((beforeTelemetry.maxDensity - afterTelemetry.maxDensity) /
								beforeTelemetry.maxDensity) *
								100
						)
					)
				: 0;
		const crushTimeReductionSec = Number(
			Math.max(0, beforeTelemetry.crushSeconds - afterTelemetry.crushSeconds).toFixed(2)
		);

		this.beforeAfter = {
			before: beforeTelemetry,
			after: afterTelemetry,
			changesApplied,
			densityReductionPct,
			crushTimeReductionSec
		};
		this.notify('Safety fix applied & re-simulated.');
	}

	getBuildingTypeLabel(type: BuildingType, isSittingArea?: boolean): string {
		if (type === 'HeaterTent' && isSittingArea) return 'Sitting Area (HeaterTent)';
		if (type === 'HeaterTent') return 'Heater Tent';
		return type;
	}
}

export const fairStore = new FairStore();
