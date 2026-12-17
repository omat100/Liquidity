/**
 * Asset mapping derived from frontend/static/mapping.txt.
 * Paths are relative to the static directory and served at /models/...
 *
 * Rules (from mapping):
 * - Do not invent models not present in the inventory.
 * - Paths are ground/navigation geometry, not buildings.
 * - snow_ground.glb is the base surface for open/unoccupied park areas.
 * - Trees/lamps are decorations, not buildings.
 * - Missing BuildingType models must NOT be mapped to unrelated models;
 *   use a Three.js primitive placeholder/default instead.
 */

export type AssetCategory =
	| 'Ground'
	| 'Path'
	| 'Human'
	| 'Animation'
	| 'Decoration'
	| 'Ride'
	| 'Building';

export type BuildingType = 'Stall' | 'HeaterTent' | 'Stage' | 'Barricade' | 'SittingArea';
export type AssetSize = 'small' | 'medium' | 'large' | 'ultraLarge';

export interface AssetDef {
	id: string;
	category: AssetCategory;
	role: string;
	/** Exact static-relative model path from mapping.txt, or null when no model exists. */
	modelPath: string | null;
	/** Resolved runtime URL (for GLB loader) when modelPath exists. */
	url: string | null;
	buildingType?: BuildingType;
	suggestedSize?: AssetSize | 'large-or-ultraLarge' | 'small-or-medium' | 'medium-or-large';
	animationSource?: string | null;
	notes?: string;
	/** When true, this slot has no GLB and must use a Three.js default/primitive. */
	useThreeDefault: boolean;
}

const toUrl = (modelPath: string | null): string | null =>
	modelPath ? `/${modelPath}` : null;

export const ASSETS = {
	// A. GROUND / OPEN AREA
	snowGround: {
		id: 'snow-ground',
		category: 'Ground',
		role: 'OpenAreaSurface',
		modelPath: 'models/paths/snow_ground.glb',
		url: toUrl('models/paths/snow_ground.glb'),
		suggestedSize: 'large-or-ultraLarge',
		useThreeDefault: false,
		notes: 'Base snow surface for open/unoccupied areas. Not a pedestrian path.'
	},

	// B. PATHS (not buildings)
	paths: {
		straight: {
			id: 'path-straight',
			category: 'Path',
			role: 'Straight',
			modelPath: 'models/paths/path_straight.glb',
			url: toUrl('models/paths/path_straight.glb'),
			useThreeDefault: false
		},
		corner: {
			id: 'path-corner',
			category: 'Path',
			role: 'Corner',
			modelPath: 'models/paths/path_corner.glb',
			url: toUrl('models/paths/path_corner.glb'),
			useThreeDefault: false,
			notes: 'Verify actual turn angle from model before placing.'
		},
		tJunction: {
			id: 'path-t-junction',
			category: 'Path',
			role: 'TJunction',
			modelPath: 'models/paths/path_t_junction.glb',
			url: toUrl('models/paths/path_t_junction.glb'),
			useThreeDefault: false
		},
		crossroads: {
			id: 'path-crossroads',
			category: 'Path',
			role: 'Crossroads',
			modelPath: 'models/paths/path_crossroads.glb',
			url: toUrl('models/paths/path_crossroads.glb'),
			useThreeDefault: false
		},
		plaza: {
			id: 'path-plaza',
			category: 'Path',
			role: 'Plaza',
			modelPath: 'models/paths/path_plaza.glb',
			url: toUrl('models/paths/path_plaza.glb'),
			useThreeDefault: false
		}
	},

	// C. HUMAN MODELS AND ANIMATION
	humans: {
		mannequin: {
			id: 'human-mannequin',
			category: 'Human',
			role: 'BaseCharacter',
			modelPath: 'models/animations/mannequin.glb',
			url: toUrl('models/animations/mannequin.glb'),
			animationSource: 'models/animations/a1-locomotion.glb',
			useThreeDefault: false,
			notes: 'Reference character whose skeleton/rig is associated with the animation asset.'
		},
		shopkeeper: {
			id: 'human-shopkeeper',
			category: 'Human',
			role: 'Shopkeeper',
			modelPath: 'models/humans/shopkeeper.glb',
			url: toUrl('models/humans/shopkeeper.glb'),
			animationSource: 'models/animations/a1-locomotion.glb',
			useThreeDefault: false,
			notes: 'Idle near/behind a stall; locomotion when moving. Reuse a1-locomotion if compatible.'
		}
	},
	animations: {
		locomotion: {
			id: 'anim-a1-locomotion',
			category: 'Animation',
			role: 'SharedLocomotionLibrary',
			modelPath: 'models/animations/a1-locomotion.glb',
			url: toUrl('models/animations/a1-locomotion.glb'),
			useThreeDefault: false,
			notes:
				'Do not spawn as a visible character. Load clips as reusable library; bind/retarget to compatible rigs.'
		}
	},

	// D. DECORATIONS: LIGHTS
	lights: {
		parkGlobe: {
			id: 'light-park-globe',
			category: 'Decoration',
			role: 'GlobeLamp',
			modelPath: 'models/lights/park-globe-lamp.glb',
			url: toUrl('models/lights/park-globe-lamp.glb'),
			suggestedSize: 'small',
			useThreeDefault: false
		},
		victorianGas: {
			id: 'light-victorian-gas',
			category: 'Decoration',
			role: 'VictorianLamp',
			modelPath: 'models/lights/victorian-gas-lamp.glb',
			url: toUrl('models/lights/victorian-gas-lamp.glb'),
			suggestedSize: 'small',
			useThreeDefault: false
		}
	},

	// E. DECORATIONS: TREES
	trees: {
		smallWinterFir: {
			id: 'tree-small-winter-fir',
			category: 'Decoration',
			role: 'WinterFir',
			modelPath: 'models/trees/small-winter-fir.glb',
			url: toUrl('models/trees/small-winter-fir.glb'),
			suggestedSize: 'small',
			useThreeDefault: false
		},
		winterOak: {
			id: 'tree-winter-oak',
			category: 'Decoration',
			role: 'WinterOak',
			modelPath: 'models/trees/winter-oak.glb',
			url: toUrl('models/trees/winter-oak.glb'),
			suggestedSize: 'medium',
			useThreeDefault: false
		},
		winterPine: {
			id: 'tree-winter-pine',
			category: 'Decoration',
			role: 'WinterPine',
			modelPath: 'models/trees/winter-pine.glb',
			url: toUrl('models/trees/winter-pine.glb'),
			suggestedSize: 'medium-or-large',
			useThreeDefault: false
		}
	},

	// F. RIDES / ATTRACTIONS (not BuildingType)
	rides: {
		ferrisWheel: {
			id: 'ride-ferris-wheel',
			category: 'Ride',
			role: 'FerrisWheel',
			modelPath: 'models/rides/ferris-wheel.glb',
			url: toUrl('models/rides/ferris-wheel.glb'),
			suggestedSize: 'ultraLarge',
			useThreeDefault: false
		},
		spinningCup: {
			id: 'ride-spinning-cup',
			category: 'Ride',
			role: 'SpinningCupRide',
			modelPath: 'models/rides/spinning-cup-ride.glb',
			url: toUrl('models/rides/spinning-cup-ride.glb'),
			suggestedSize: 'large',
			useThreeDefault: false
		},
		swingingShip: {
			id: 'ride-swinging-ship',
			category: 'Ride',
			role: 'SwingingShipRide',
			modelPath: 'models/rides/swinging-ship-ride.glb',
			url: toUrl('models/rides/swinging-ship-ride.glb'),
			suggestedSize: 'large',
			useThreeDefault: false
		}
	},

	// G. BUILDINGS / STALLS
	buildings: {
		stalls: {
			carnivalGame: {
				id: 'building-stall-carnival-game',
				category: 'Building',
				role: 'CarnivalGame',
				buildingType: 'Stall' as BuildingType,
				modelPath: 'models/stalls/carnival-game-stall.glb',
				url: toUrl('models/stalls/carnival-game-stall.glb'),
				suggestedSize: 'medium',
				useThreeDefault: false
			},
			emptyPopUp: {
				id: 'building-stall-empty-pop-up',
				category: 'Building',
				role: 'GenericPopUp',
				buildingType: 'Stall' as BuildingType,
				modelPath: 'models/stalls/empty-pop-up-stall.glb',
				url: toUrl('models/stalls/empty-pop-up-stall.glb'),
				suggestedSize: 'small-or-medium',
				useThreeDefault: false,
				notes: 'Generic reusable base for food/merchandise/ticket/info vendor booths.'
			}
		},
		// Missing BuildingType models: no dedicated asset in inventory.
		// Do NOT map to unrelated models. Use Three.js primitive defaults.
		heaterTent: {
			id: 'building-heater-tent',
			category: 'Building',
			role: 'HeaterTent',
			buildingType: 'HeaterTent' as BuildingType,
			modelPath: null,
			url: null,
			useThreeDefault: true,
			notes: 'No dedicated model in inventory. Use Three.js default primitive placeholder.'
		},
		stage: {
			id: 'building-stage',
			category: 'Building',
			role: 'Stage',
			buildingType: 'Stage' as BuildingType,
			modelPath: null,
			url: null,
			useThreeDefault: true,
			notes: 'No dedicated model in inventory. Use Three.js default primitive placeholder.'
		},
		barricade: {
			id: 'building-barricade',
			category: 'Building',
			role: 'Barricade',
			buildingType: 'Barricade' as BuildingType,
			modelPath: null,
			url: null,
			useThreeDefault: true,
			notes: 'No dedicated model in inventory. Keep unassigned/unavailable until a suitable model is added.'
		},
		sittingArea: {
			id: 'building-sitting-area',
			category: 'Building',
			role: 'SittingArea',
			buildingType: 'SittingArea' as BuildingType,
			modelPath: null,
			url: null,
			useThreeDefault: true,
			notes: 'No dedicated model in inventory. Keep unassigned/unavailable until a suitable model is added.'
		}
	}
} as const;

export type AssetDefEntry = AssetDef;

/** Flat list of all mapped assets (including missing/defaulted ones). */
export const ALL_ASSET_DEFS: AssetDef[] = [
	ASSETS.snowGround,
	...Object.values(ASSETS.paths),
	...Object.values(ASSETS.humans),
	ASSETS.animations.locomotion,
	...Object.values(ASSETS.lights),
	...Object.values(ASSETS.trees),
	...Object.values(ASSETS.rides),
	...Object.values(ASSETS.buildings.stalls),
	ASSETS.buildings.heaterTent,
	ASSETS.buildings.stage,
	ASSETS.buildings.barricade,
	ASSETS.buildings.sittingArea
];

/** BuildingType -> mapped asset (model or three.js default). */
export function getBuildingAssetDef(buildingType: string): AssetDef {
	switch (buildingType) {
		case 'Stall':
			// Default stall mapping; caller may pick a specific stall variant.
			return ASSETS.buildings.stalls.emptyPopUp;
		case 'HeaterTent':
			return ASSETS.buildings.heaterTent;
		case 'Stage':
			return ASSETS.buildings.stage;
		case 'Barricade':
			return ASSETS.buildings.barricade;
		case 'SittingArea':
			return ASSETS.buildings.sittingArea;
		default:
			return {
				id: `unknown-${buildingType}`,
				category: 'Building',
				role: buildingType,
				modelPath: null,
				url: null,
				useThreeDefault: true,
				notes: 'Unknown building type; fallback to Three.js default primitive.'
			};
	}
}

/**
 * Pick a stall model variant. Uses a stable hash so the same building id
 * keeps the same model across renders.
 */
export function getStallAssetDef(stableId: string, label?: string): AssetDef {
	const key = `${stableId}|${label ?? ''}`.toLowerCase();
	// Prefer carnival-game-stall when label hints at games/prizes; otherwise alternate deterministically.
	if (/game|carnival|prize|ring|shoot|dart/.test(key)) return ASSETS.buildings.stalls.carnivalGame;
	let hash = 0;
	for (let i = 0; i < key.length; i++) hash = (hash * 31 + key.charCodeAt(i)) | 0;
	return Math.abs(hash) % 2 === 0
		? ASSETS.buildings.stalls.emptyPopUp
		: ASSETS.buildings.stalls.carnivalGame;
}

/** All GLB URLs that should be preloaded (only assets that actually exist). */
export const PRELOAD_MODEL_URLS: string[] = ALL_ASSET_DEFS.map((a) => a.url).filter(
	(u): u is string => typeof u === 'string' && u.length > 0
);

/** Convenience: decoration models for scattering around the scene. */
export const DECORATION_TREE_DEFS: AssetDef[] = [
	ASSETS.trees.smallWinterFir,
	ASSETS.trees.winterOak,
	ASSETS.trees.winterPine
];

export const DECORATION_LAMP_DEFS: AssetDef[] = [
	ASSETS.lights.parkGlobe,
	ASSETS.lights.victorianGas
];

export const RIDE_DEFS: AssetDef[] = [
	ASSETS.rides.ferrisWheel,
	ASSETS.rides.spinningCup,
	ASSETS.rides.swingingShip
];
