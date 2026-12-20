import { ASSETS } from '#lib/data/assetMapping.js';
import type { BuildingType, SizeDimensions } from '#lib/types/fair.js';
import { DEFAULT_SIZE_DEFINITIONS } from '#lib/utils/units.js';

export type GameCategory = 'rides' | 'stalls' | 'tents' | 'paths' | 'landscaping' | 'staff';
/** ultraLarge is left out on purpose: the server treats it differently. */
export type GameSize = 'small' | 'medium' | 'large';
export type TileKind = 'path' | 'plaza' | 'gate';
/** Who may walk on a tile: No Entry is for nobody, Staff Only for mechanics. */
export type ZoneKind = 'noEntry' | 'staffOnly';

/** These models decorate the land outside the fenced park. */
export const EXTERIOR_KEYS = new Set(['igloo']);

export interface GameItemDef {
	key: string;
	category: GameCategory;
	name: string;
	blurb: string;
	price: number;
	/** Model file, or null for the built-in tent and stage shapes. */
	url: string | null;
	/** Only attractions have a building type: visitors queue there and pay. */
	buildingType?: BuildingType | 'Ride';
	/** Coins paid by every visitor served. */
	income?: number;
	/** Size when bought. Stalls and tents can be upgraded from here. */
	size?: GameSize;
	upgradable?: boolean;
	/** Own footprint for rides, which don't use the shared sizes. */
	footprint?: SizeDimensions;
	/** Canopy colour, so one stall model can be several shops. */
	color?: string;
	/** Scenery: model height, room it takes, and the part visitors walk around. */
	heightM?: number;
	roomM?: number;
	trunkM?: number;
	/** Painted on the ground grid instead of placed. */
	tile?: TileKind | ZoneKind | 'free' | 'erase';
}

const stalls = ASSETS.buildings.stalls;

export const GAME_ITEMS: GameItemDef[] = [
	{ key: 'iceRink', category: 'rides', name: 'Ice Rink', blurb: 'A snowy spot to go skating.', price: 900, url: '/models/attractions/ice-skating-rink.glb', buildingType: 'Ride', income: 12, size: 'large', footprint: { widthM: 10, depthM: 8 } },
	{ key: 'cups', category: 'rides', name: 'Spinning Cups', blurb: 'Round and round, hold your cocoa!', price: 400, url: ASSETS.rides.spinningCup.url, buildingType: 'Ride', income: 8, size: 'large', footprint: { widthM: 8, depthM: 8 } },
	{ key: 'ship', category: 'rides', name: 'Swinging Ship', blurb: 'A breezy ride for brave sailors.', price: 650, url: ASSETS.rides.swingingShip.url, buildingType: 'Ride', income: 11, size: 'large', footprint: { widthM: 10, depthM: 7 } },
	{ key: 'ferris', category: 'rides', name: 'Ferris Wheel', blurb: 'The best view of the whole park.', price: 1000, url: ASSETS.rides.ferrisWheel.url, buildingType: 'Ride', income: 15, size: 'large', footprint: { widthM: 12, depthM: 6 } },

	{ key: 'cocoa', category: 'stalls', name: 'Hot Cocoa', blurb: 'Warm mugs with marshmallows.', price: 120, url: stalls.emptyPopUp.url, buildingType: 'Stall', income: 4, size: 'small', upgradable: true, color: '#e5484d' },
	{ key: 'cafe', category: 'stalls', name: 'Winter Café', blurb: 'A cosy stop for warm drinks.', price: 350, url: '/models/attractions/low-poly-city-cafe.glb', buildingType: 'Stall', income: 7, size: 'small', footprint: { widthM: 6, depthM: 5 } },
	{ key: 'popcorn', category: 'stalls', name: 'Popcorn', blurb: 'Smells great from far away.', price: 130, url: stalls.emptyPopUp.url, buildingType: 'Stall', income: 4, size: 'small', upgradable: true, color: '#f5b82e' },
	{ key: 'gifts', category: 'stalls', name: 'Gift Shop', blurb: 'Scarves, mittens and snow globes.', price: 160, url: stalls.emptyPopUp.url, buildingType: 'Stall', income: 5, size: 'small', upgradable: true, color: '#3e8fe0' },
	{ key: 'games', category: 'stalls', name: 'Carnival Game', blurb: 'Win a plush toy. Or try to.', price: 200, url: stalls.carnivalGame.url, buildingType: 'Stall', income: 6, size: 'small', upgradable: true },

	{ key: 'heater', category: 'tents', name: 'Warming Tent', blurb: 'A cosy fire for cold hands.', price: 100, url: null, buildingType: 'HeaterTent', income: 3, size: 'small', upgradable: true },
	{ key: 'igloo', category: 'tents', name: 'Snowy Igloo', blurb: 'A sheltered winter rest stop.', price: 180, url: '/models/attractions/snowy-igloo-camp.glb', buildingType: 'HeaterTent', income: 4, size: 'small', footprint: { widthM: 5, depthM: 5 } },
	{ key: 'stage', category: 'tents', name: 'Show Stage', blurb: 'Live music under the lights.', price: 450, url: null, buildingType: 'Stage', income: 9, size: 'large' },

	{ key: 'path', category: 'paths', name: 'Path', blurb: 'Drag to draw. Corners fit themselves.', price: 5, url: ASSETS.paths.straight.url, tile: 'path' },
	{ key: 'plaza', category: 'paths', name: 'Plaza', blurb: 'A paved square to meet at.', price: 10, url: ASSETS.paths.plaza.url, tile: 'plaza' },
	{ key: 'gate', category: 'paths', name: 'Gate', blurb: 'Another way in and out. Goes on the fence.', price: 150, url: null, tile: 'gate' },
	{ key: 'noEntry', category: 'paths', name: 'No Entry', blurb: 'Nobody walks here. Drag to paint.', price: 5, url: null, tile: 'noEntry' },
	{ key: 'staffOnly', category: 'paths', name: 'Staff Only', blurb: 'Only mechanics walk here.', price: 5, url: null, tile: 'staffOnly' },
	{ key: 'free', category: 'paths', name: 'Free', blurb: 'Opens a zone to everyone again, half its price back.', price: 0, url: null, tile: 'free' },
	{ key: 'erase', category: 'paths', name: 'Remove', blurb: 'Dig up tiles for half their price.', price: 0, url: null, tile: 'erase' },

	{ key: 'fir', category: 'landscaping', name: 'Little Fir', blurb: 'Small, round and snowy.', price: 10, url: ASSETS.trees.smallWinterFir.url, heightM: 3.2, roomM: 1.8, trunkM: 0.6 },
	{ key: 'pine', category: 'landscaping', name: 'Tall Pine', blurb: 'The king of the forest.', price: 20, url: ASSETS.trees.winterPine.url, heightM: 7.5, roomM: 1.8, trunkM: 0.6 },
	{ key: 'oak', category: 'landscaping', name: 'Winter Oak', blurb: 'Bare branches, lots of charm.', price: 25, url: ASSETS.trees.winterOak.url, heightM: 6, roomM: 1.8, trunkM: 0.8 },
	{ key: 'globe', category: 'landscaping', name: 'Globe Lamp', blurb: 'A soft glow for the evening.', price: 15, url: ASSETS.lights.parkGlobe.url, heightM: 3.4, roomM: 1, trunkM: 0.3 },
	{ key: 'gaslamp', category: 'landscaping', name: 'Gas Lamp', blurb: 'Old-town winter feeling.', price: 18, url: ASSETS.lights.victorianGas.url, heightM: 3.6, roomM: 1, trunkM: 0.3 }
];

/** Rides wear out and break down. Everything else always works. */
export const UPKEEP = {
	/** Condition lost per visitor served, in percent. */
	wear: 2,
	/** Above this condition a ride never breaks. */
	safeAbove: 50,
	/** Chance to break per visitor, just above 0 % condition. At 0 % it always breaks. */
	breakChance: 0.3,
	/** Parts of the ride's price. A service costs less when little is worn. */
	serviceCost: 0.1,
	repairCost: 0.25,
	/** How long a mechanic works on a broken ride. */
	repairSeconds: 8
};

export const MECHANICS = { max: 5, hirePrice: 100, wagePerMinute: 20 };

export const GAME_CATEGORIES: Array<{ key: GameCategory; name: string; color: string; iconKey: string }> = [
	{ key: 'rides', name: 'Build Ride', color: 'red', iconKey: 'ferris' },
	{ key: 'stalls', name: 'Food & Stalls', color: 'orange', iconKey: 'games' },
	{ key: 'tents', name: 'Tents & Stage', color: 'blue', iconKey: 'heater' },
	{ key: 'paths', name: 'Paths', color: 'brown', iconKey: 'path' },
	{ key: 'landscaping', name: 'Landscaping', color: 'green', iconKey: 'fir' },
	{ key: 'staff', name: 'Staff', color: 'purple', iconKey: 'mechanic' }
];

const byKey = new Map(GAME_ITEMS.map((item) => [item.key, item]));

export function getGameItem(key: string): GameItemDef | undefined {
	return byKey.get(key);
}

export function getItemFootprint(def: GameItemDef, size: GameSize): SizeDimensions {
	if (def.footprint) return def.footprint;
	if (def.buildingType) return DEFAULT_SIZE_DEFINITIONS[size];
	return { widthM: def.roomM ?? 1, depthM: def.roomM ?? 1 };
}

/** How many visitors an attraction brings to the park. */
export function getItemVisitors(def: GameItemDef, size: GameSize): number {
	if (!def.buildingType) return 0;
	if (def.buildingType === 'Ride') return 12;
	return { small: 5, medium: 8, large: 12 }[size];
}

const NEXT_SIZE: Partial<Record<GameSize, GameSize>> = { small: 'medium', medium: 'large' };

export function getUpgrade(def: GameItemDef, size: GameSize): { size: GameSize; price: number } | null {
	const next = def.upgradable ? NEXT_SIZE[size] : undefined;
	return next ? { size: next, price: def.price * (next === 'medium' ? 1 : 2) } : null;
}
