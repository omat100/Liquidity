import type { FairLayout } from '#lib/types/fair.js';

export interface CustomLayoutDefaultOption {
	id: string;
	label: string;
	widthM: number;
	lengthM: number;
	shape: 'Square' | 'Rectangular';
}

export const CUSTOM_DEFAULT_SIZES: CustomLayoutDefaultOption[] = [
	{ id: 'compact-square', label: 'Compact Square', widthM: 25, lengthM: 25, shape: 'Square' },
	{ id: 'standard-rect', label: 'Standard Rectangle', widthM: 40, lengthM: 25, shape: 'Rectangular' },
	{ id: 'grand-square', label: 'Grand Square', widthM: 40, lengthM: 40, shape: 'Square' },
	{ id: 'festival-rect', label: 'Large Festival', widthM: 60, lengthM: 40, shape: 'Rectangular' }
];

export const FAIR_PRESETS: FairLayout[] = [
	{
		id: 'winter-plaza-square',
		name: 'Winter Plaza Square',
		description: 'Balanced square plaza with central stage, warming seating, and cross-paths',
		widthM: 36,
		lengthM: 36,
		isPreset: true,
		buildings: [
			{ id: 'b-stg-1', buildingType: 'Stage', size: 'large', x: 18, z: 5, label: 'Main Stage' },
			{ id: 'b-stl-1', buildingType: 'Stall', size: 'medium', x: 6, z: 12, label: 'Mulled Wine' },
			{ id: 'b-stl-2', buildingType: 'Stall', size: 'medium', x: 6, z: 20, label: 'Hot Pretzels' },
			{ id: 'b-stl-3', buildingType: 'Stall', size: 'medium', x: 30, z: 12, label: 'Cocoa Chalet' },
			{ id: 'b-stl-4', buildingType: 'Stall', size: 'medium', x: 30, z: 20, label: 'Craft Booth' },
			{ id: 'b-ht-1', buildingType: 'HeaterTent', size: 'small', x: 10, z: 29, label: 'Brazier Tent' },
			{
				id: 'b-sit-1',
				buildingType: 'HeaterTent',
				size: 'ultraLarge',
				x: 26,
				z: 29,
				label: 'Sitting Area',
				isSittingArea: true
			}
		],
		paths: [
			{ id: 'p-1', kind: 'Path', x1: 17, z1: 35, x2: 17, z2: 9, widthM: 2.5 },
			{ id: 'p-2', kind: 'Path', x1: 9.5, z1: 16, x2: 26.5, z2: 16, widthM: 2 }
		],
		openAreas: [{ id: 'oa-1', kind: 'OpenArea', x: 11, z: 9, widthM: 14, lengthM: 12 }]
	},
	{
		id: 'courtyard-square',
		name: 'Courtyard Market Square',
		description: 'Compact square fair with perimeter stalls and warm central gathering area',
		widthM: 28,
		lengthM: 28,
		isPreset: true,
		buildings: [
			{ id: 'c-stg-1', buildingType: 'Stage', size: 'medium', x: 14, z: 4, label: 'Acoustic Stage' },
			{ id: 'c-stl-1', buildingType: 'Stall', size: 'small', x: 4, z: 12, label: 'Roast Chestnuts' },
			{ id: 'c-stl-2', buildingType: 'Stall', size: 'small', x: 4, z: 20, label: 'Gingerbread' },
			{ id: 'c-stl-3', buildingType: 'Stall', size: 'small', x: 24, z: 12, label: 'Apple Cider' },
			{ id: 'c-stl-4', buildingType: 'Stall', size: 'small', x: 24, z: 20, label: 'Wool Scarves' },
			{ id: 'c-ht-1', buildingType: 'HeaterTent', size: 'medium', x: 14, z: 16, label: 'Heater Gazebo' }
		],
		paths: [
			{ id: 'cp-1', kind: 'Path', x1: 14, z1: 27, x2: 14, z2: 19, widthM: 2.5 },
			{ id: 'cp-2', kind: 'Path', x1: 6.5, z1: 16, x2: 10.5, z2: 16, widthM: 2 },
			{ id: 'cp-3', kind: 'Path', x1: 17.5, z1: 16, x2: 21.5, z2: 16, widthM: 2 }
		],
		openAreas: [{ id: 'coa-1', kind: 'OpenArea', x: 8, z: 7, widthM: 12, lengthM: 6 }]
	},
	{
		id: 'grand-promenade-rect',
		name: 'Grand Promenade Fair',
		description: 'Wide rectangular winter fairground with dual market rows and large stage',
		widthM: 50,
		lengthM: 30,
		isPreset: true,
		buildings: [
			{ id: 'g-stg-1', buildingType: 'Stage', size: 'large', x: 8, z: 15, label: 'Festival Stage' },
			{ id: 'g-stl-1', buildingType: 'Stall', size: 'medium', x: 22, z: 5, label: 'Alpine Fondue' },
			{ id: 'g-stl-2', buildingType: 'Stall', size: 'medium', x: 31, z: 5, label: 'Glühwein Bar' },
			{ id: 'g-stl-3', buildingType: 'Stall', size: 'medium', x: 40, z: 5, label: 'Winter Bakery' },
			{ id: 'g-stl-4', buildingType: 'Stall', size: 'medium', x: 22, z: 25, label: 'Hot Ramen' },
			{ id: 'g-stl-5', buildingType: 'Stall', size: 'medium', x: 31, z: 25, label: 'Artisan Gifts' },
			{
				id: 'g-sit-1',
				buildingType: 'HeaterTent',
				size: 'ultraLarge',
				x: 42,
				z: 22,
				label: 'Sitting Area',
				isSittingArea: true
			},
			{ id: 'g-ht-1', buildingType: 'HeaterTent', size: 'small', x: 26, z: 11, label: 'Center Heater' }
		],
		paths: [
			{ id: 'gp-1', kind: 'Path', x1: 48, z1: 15, x2: 13.5, z2: 15, widthM: 3 },
			{ id: 'gp-2', kind: 'Path', x1: 26, z1: 17.5, x2: 26, z2: 22, widthM: 2 }
		],
		openAreas: [{ id: 'goa-1', kind: 'OpenArea', x: 13, z: 8, widthM: 10, lengthM: 14 }]
	},
	{
		id: 'waterfront-strip-rect',
		name: 'Waterfront Strip Market',
		description: 'Elongated rectangular pier fair with linear walkway and flanking warm tents',
		widthM: 44,
		lengthM: 24,
		isPreset: true,
		buildings: [
			{ id: 'w-stg-1', buildingType: 'Stage', size: 'medium', x: 5, z: 12, label: 'Pier Stage' },
			{ id: 'w-stl-1', buildingType: 'Stall', size: 'medium', x: 16, z: 4, label: 'Chowder Hut' },
			{ id: 'w-stl-2', buildingType: 'Stall', size: 'medium', x: 25, z: 4, label: 'Spiced Cider' },
			{ id: 'w-stl-3', buildingType: 'Stall', size: 'medium', x: 34, z: 4, label: 'Sweets Kiosk' },
			{ id: 'w-ht-1', buildingType: 'HeaterTent', size: 'medium', x: 20, z: 20, label: 'Pier Heater W' },
			{ id: 'w-ht-2', buildingType: 'HeaterTent', size: 'medium', x: 33, z: 20, label: 'Pier Heater E' }
		],
		paths: [{ id: 'wp-1', kind: 'Path', x1: 43, z1: 12, x2: 10, z2: 12, widthM: 3 }],
		openAreas: [{ id: 'woa-1', kind: 'OpenArea', x: 10, z: 7, widthM: 28, lengthM: 9 }]
	}
];

export function cloneFairLayout(layout: FairLayout): FairLayout {
	return JSON.parse(JSON.stringify(layout)) as FairLayout;
}
