import type { PatchOp, VenueLayout } from '#lib/types/markettwin.js';

export const PRESETS: VenueLayout[] = [
	{
		schemaVersion: 1,
		id: 'nye-waterfront',
		name: 'NYE Waterfront Night Market',
		subtitle: '80m × 50m · 1,200 guests · Harbor pier promenade & post-fireworks icy-rain rush',
		widthM: 80,
		heightM: 50,
		obstacles: [
			// North Waterfront Promenade (fireworks viewing stage + flank kiosks)
			{ id: 'stg1', type: 'stage', x: 29, y: 2, w: 22, h: 6, label: 'Countdown Stage' },
			{ id: 'st_n1', type: 'stall', x: 11, y: 5, w: 10, h: 4, label: 'Harbor Ramen' },
			{ id: 'st_n2', type: 'stall', x: 59, y: 5, w: 10, h: 4, label: 'Alpine Crepes' },

			// West Market Chalet Row (adjacent to icy west pier)
			{ id: 'st1', type: 'stall', x: 18, y: 16, w: 11, h: 4, label: 'Mulled Wine' },
			{ id: 'st2', type: 'stall', x: 18, y: 24, w: 11, h: 4, label: 'Hot Pretzels' },
			{ id: 'st3', type: 'stall', x: 18, y: 32, w: 11, h: 4, label: 'Hot Dumplings' },

			// Central Promenade Warming Gazebo
			{ id: 'ht1', type: 'heater_tent', x: 37, y: 22, w: 6, h: 6, label: 'Warming Tent' },

			// West Pier Brazier Tent (south-west shelter away from E3 & chalets)
			{ id: 'ht2', type: 'heater_tent', x: 5, y: 39, w: 5, h: 5, label: 'Pier Brazier' },

			// East Market Chalet Row
			{ id: 'st4', type: 'stall', x: 51, y: 16, w: 11, h: 4, label: 'Cocoa & Cider' },
			{ id: 'st5', type: 'stall', x: 51, y: 24, w: 11, h: 4, label: 'Winter Crafts' },
			{ id: 'st6', type: 'stall', x: 51, y: 32, w: 11, h: 4, label: 'Candied Nuts' },

			// Intentional Bottlenecks (Cedar-legal initially, jams under surge)
			{ id: 'st7', type: 'stall', x: 33, y: 37, w: 14, h: 4, label: 'Pier Bakery' },
			{ id: 'bar1', type: 'barricade', x: 68, y: 18, w: 1.5, h: 16, label: 'Ticket Barrier E' }
		],
		hazardZones: [
			{ id: 'ice1', type: 'ice_patch', x: 0, y: 17, w: 17, h: 19, speedMultiplier: 0.55 }
		],
		exits: [
			{ id: 'e1', edge: 'east', x: 80, y: 26, widthM: 6, isEmergency: true },
			{ id: 'e2', edge: 'south', x: 40, y: 50, widthM: 8, isEmergency: false },
			{ id: 'e3', edge: 'west', x: 0, y: 26, widthM: 5.5, isEmergency: true }
		],
		scenario: {
			crowdCount: 1200,
			weather: 'icy_rain',
			closedExitIds: [],
			seed: 42
		}
	},
	{
		schemaVersion: 1,
		id: 'winter-carnival',
		name: 'College Winter Carnival',
		subtitle: '60m × 45m · 800 students · Stage + queue barricades',
		widthM: 60,
		heightM: 45,
		obstacles: [
			{ id: 'stg1', type: 'stage', x: 20, y: 3, w: 20, h: 6, label: 'Main Stage' },
			{ id: 'st1', type: 'stall', x: 10, y: 17, w: 9, h: 4, label: 'Chai & Cocoa' },
			{ id: 'st2', type: 'stall', x: 41, y: 17, w: 9, h: 4, label: 'Street Ramen' },
			{ id: 'ht1', type: 'heater_tent', x: 27, y: 21, w: 5, h: 5, label: 'Bonfire Tent' },
			{ id: 'bar1', type: 'barricade', x: 18, y: 30, w: 8, h: 1.5, label: 'West Funnel' },
			{ id: 'bar2', type: 'barricade', x: 34, y: 30, w: 8, h: 1.5, label: 'East Funnel' },
			{ id: 'st3', type: 'stall', x: 24, y: 35, w: 11, h: 3.5, label: 'Merch Booth' }
		],
		hazardZones: [
			{ id: 'ice1', type: 'ice_patch', x: 20, y: 25, w: 20, h: 12, speedMultiplier: 0.65 }
		],
		exits: [
			{ id: 'e1', edge: 'east', x: 60, y: 22, widthM: 5, isEmergency: true },
			{ id: 'e2', edge: 'south', x: 30, y: 45, widthM: 7, isEmergency: false },
			{ id: 'e3', edge: 'west', x: 0, y: 22, widthM: 5, isEmergency: true }
		],
		scenario: {
			crowdCount: 800,
			weather: 'snow',
			closedExitIds: [],
			seed: 108
		}
	},
	{
		schemaVersion: 1,
		id: 'bottleneck-trap',
		name: 'Single-Gate Bottleneck Trap',
		subtitle: '50m × 40m · 600 guests · Worst-case opening demo layout',
		widthM: 50,
		heightM: 40,
		obstacles: [
			{ id: 'st1', type: 'stall', x: 12, y: 14, w: 11, h: 4.5, label: 'Sweets Row' },
			{ id: 'st2', type: 'stall', x: 27, y: 14, w: 11, h: 4.5, label: 'Burger Row' },
			{ id: 'ht1', type: 'heater_tent', x: 22, y: 22, w: 5, h: 5, label: 'Gas Heater' },
			{ id: 'bar1', type: 'barricade', x: 16, y: 31, w: 7, h: 1.5, label: 'Gate Fence W' },
			{ id: 'bar2', type: 'barricade', x: 27, y: 31, w: 7, h: 1.5, label: 'Gate Fence E' }
		],
		hazardZones: [
			{ id: 'ice1', type: 'ice_patch', x: 15, y: 26, w: 20, h: 14, speedMultiplier: 0.5 }
		],
		exits: [
			{ id: 'e1', edge: 'south', x: 25, y: 40, widthM: 5, isEmergency: true },
			{ id: 'e2', edge: 'east', x: 50, y: 20, widthM: 4, isEmergency: false }
		],
		scenario: {
			crowdCount: 600,
			weather: 'icy_rain',
			closedExitIds: ['e2'],
			seed: 7
		}
	}
];

export const NYE_SAFE_FIX_OPS: PatchOp[] = [
	{ op: 'move_obstacle', id: 'st7', x: 15, y: 42 },
	{ op: 'resize_obstacle', id: 'bar1', w: 1.5, h: 9 },
	{ op: 'move_obstacle', id: 'bar1', x: 73, y: 5 },
	{ op: 'move_obstacle', id: 'st1', x: 14, y: 16 },
	{ op: 'move_obstacle', id: 'st2', x: 14, y: 24 },
	{ op: 'move_obstacle', id: 'st3', x: 14, y: 32 },
	{ op: 'move_obstacle', id: 'st4', x: 55, y: 16 },
	{ op: 'move_obstacle', id: 'st5', x: 55, y: 24 },
	{ op: 'move_obstacle', id: 'st6', x: 55, y: 32 }
];

/** Safe deep clone for Svelte 5 $state Proxy objects (plain JSON data only). */
export function cloneLayout<T = VenueLayout>(value: T): T {
	return JSON.parse(JSON.stringify(value)) as T;
}

export function getPresetById(id: string): VenueLayout {
	const found = PRESETS.find((p) => p.id === id) ?? PRESETS[0];
	return cloneLayout(found);
}

export function applyPatchOps(layout: VenueLayout, ops: PatchOp[]): VenueLayout {
	const next = cloneLayout(layout);
	for (const op of ops) {
		switch (op.op) {
			case 'move_obstacle': {
				const target = next.obstacles.find((o) => o.id === op.id);
				if (target) {
					target.x = Math.max(0.5, Math.min(next.widthM - target.w - 0.5, op.x));
					target.y = Math.max(0.5, Math.min(next.heightM - target.h - 0.5, op.y));
				}
				break;
			}
			case 'resize_obstacle': {
				const target = next.obstacles.find((o) => o.id === op.id);
				if (target) {
					target.w = Math.max(1, Math.min(28, op.w));
					target.h = Math.max(1, Math.min(18, op.h));
				}
				break;
			}
			case 'add_obstacle': {
				const id = `obs_${Math.random().toString(36).slice(2, 6)}`;
				next.obstacles.push({
					id,
					type: op.type,
					x: Math.max(0.5, Math.min(next.widthM - op.w - 0.5, op.x)),
					y: Math.max(0.5, Math.min(next.heightM - op.h - 0.5, op.y)),
					w: op.w,
					h: op.h,
					label: op.label
				});
				break;
			}
			case 'remove_obstacle': {
				next.obstacles = next.obstacles.filter((o) => o.id !== op.id);
				break;
			}
			case 'set_exit_closed': {
				const set = new Set(next.scenario.closedExitIds);
				if (op.closed) set.add(op.id);
				else set.delete(op.id);
				next.scenario.closedExitIds = Array.from(set);
				break;
			}
		}
	}
	return next;
}

export function getSafeFixLayout(base: VenueLayout): VenueLayout {
	if (base.id === 'nye-waterfront') {
		return applyPatchOps(base, NYE_SAFE_FIX_OPS);
	}
	if (base.id === 'winter-carnival') {
		return applyPatchOps(base, [
			{ op: 'move_obstacle', id: 'st3', x: 8, y: 34 },
			{ op: 'move_obstacle', id: 'bar1', x: 10, y: 26 },
			{ op: 'move_obstacle', id: 'bar2', x: 42, y: 26 }
		]);
	}
	return applyPatchOps(base, [
		{ op: 'set_exit_closed', id: 'e2', closed: false },
		{ op: 'remove_obstacle', id: 'bar1' },
		{ op: 'remove_obstacle', id: 'bar2' }
	]);
}