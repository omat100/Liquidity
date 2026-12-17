import { serializeLayoutForBackend, simulationAdapter } from '#lib/api/simAdapter.js';
import { FAIR_PRESETS, cloneFairLayout } from '#lib/data/fairPresets.js';
import type {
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
	clampBuildingCenter,
	getBuildingFootprint,
	isUltraLargeDisallowed,
	snapToGrid
} from '#lib/utils/units.js';
import { fillUnassignedAsOpenArea } from '#lib/utils/zones.js';

export class FairStore {
	savedLayouts = $state<FairLayout[]>(FAIR_PRESETS.map(cloneFairLayout));
	activeLayoutId = $state<string>(FAIR_PRESETS[0].id);
	mode = $state<EditorMode>('edit');
	unit = $state<DistanceUnit>('m');
	editTool = $state<EditTool>('select');
	sizeDefaults = $state<SizeDefaults>(
		JSON.parse(JSON.stringify(DEFAULT_SIZE_DEFINITIONS)) as SizeDefaults
	);

	selectedBuildingId = $state<string | null>(null);
	selectedZoneId = $state<string | null>(null);
	activeDragItem = $state<PaletteDragPayload | null>(null);
	setupModalOpen = $state<boolean>(true);
	toastMessage = $state<string | null>(null);

	simState = $state<SimulationState>({
		sessionId: null,
		status: 'idle',
		tick: 0,
		backendConnected: false,
		message: 'Ready. Press Start to send layout to backend simulation.',
		agents: [],
		lastPayload: null
	});

	private toastTimer: ReturnType<typeof setTimeout> | null = null;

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
		this.selectLayout(presetId);
		this.mode = 'edit';
		this.editTool = 'select';
		this.setupModalOpen = false;
	}

	createCustomLayout(name: string, widthM: number, lengthM: number) {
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
	}

	setMode(nextMode: EditorMode) {
		if (nextMode === this.mode) return;
		if (this.mode === 'edit' && nextMode === 'simulate') {
			// Leaving Edit mode: finalize unassigned walkable floor space as Open Area
			this.applyAutoOpenAreaFill();
			this.selectedBuildingId = null;
			this.selectedZoneId = null;
			this.editTool = 'select';
			this.mode = 'simulate';
			void this.resetSimulation();
			this.notify('Unassigned floor space auto-filled as Open Area.');
			return;
		}

		if (this.mode === 'simulate' && nextMode === 'edit') {
			// Returning to Edit mode: remove auto-generated Open Areas so space remains editable
			this.clearAutoOpenAreas();
			this.mode = 'edit';
		}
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
		const fp = this.sizeDefaults[payload.size];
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
			this.notify('Cannot place here: overlaps an existing object or exceeds layout bounds.');
			return false;
		}

		const id = `bld-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
		const newBuilding: PlacedBuilding = {
			id,
			buildingType: payload.buildingType,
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
			const fp = getBuildingFootprint(b, this.sizeDefaults);
			const clamped = clampBuildingCenter(b.x, b.z, fp.widthM, fp.depthM, layout.widthM, layout.lengthM);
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

	updateSizeDefault(size: Size, widthM: number, depthM: number) {
		const cleanW = Math.max(1, Math.min(40, Number(widthM.toFixed(2))));
		const cleanD = Math.max(1, Math.min(40, Number(depthM.toFixed(2))));
		this.sizeDefaults = {
			...this.sizeDefaults,
			[size]: { widthM: cleanW, depthM: cleanD }
		};

		// Keep all placed objects referencing this Size within layout bounds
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
	}

	resetSizeDefaults() {
		this.sizeDefaults = JSON.parse(JSON.stringify(DEFAULT_SIZE_DEFINITIONS)) as SizeDefaults;
	}

	addPathZone(x1: number, z1: number, x2: number, z2: number, widthM = 2.5) {
		if (this.mode !== 'edit') return;
		const sx1 = Math.max(0, Math.min(this.activeLayout.widthM, snapToGrid(x1)));
		const sz1 = Math.max(0, Math.min(this.activeLayout.lengthM, snapToGrid(z1)));
		const sx2 = Math.max(0, Math.min(this.activeLayout.widthM, snapToGrid(x2)));
		const sz2 = Math.max(0, Math.min(this.activeLayout.lengthM, snapToGrid(z2)));
		if (Math.hypot(sx2 - sx1, sz2 - sz1) < 1) return;

		const zone: PathZone = {
			id: `path-${Date.now().toString(36)}`,
			kind: 'Path',
			x1: sx1,
			z1: sz1,
			x2: sx2,
			z2: sz2,
			widthM
		};
		this.updateActiveLayout((layout) => {
			layout.paths.push(zone);
		});
		this.selectedZoneId = zone.id;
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

	async startSimulation() {
		const payload = serializeLayoutForBackend(this.activeLayout, this.sizeDefaults);
		this.simState = await simulationAdapter.start(payload);
	}

	async pauseSimulation() {
		this.simState = await simulationAdapter.pause(this.simState.sessionId, this.simState);
	}

	async resetSimulation() {
		const payload = serializeLayoutForBackend(this.activeLayout, this.sizeDefaults);
		this.simState = await simulationAdapter.reset(payload);
	}

	getBuildingTypeLabel(type: BuildingType, isSittingArea?: boolean): string {
		if (type === 'HeaterTent' && isSittingArea) return 'Sitting Area (HeaterTent)';
		if (type === 'HeaterTent') return 'Heater Tent';
		return type;
	}
}

export const fairStore = new FairStore();
