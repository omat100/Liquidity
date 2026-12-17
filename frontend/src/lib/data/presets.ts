import type { PatchOp, VenueLayout } from '#lib/types/markettwin.js';

export const PRESETS: VenueLayout[] = [
	{
		schemaVersion: 1,
		id: 'nye-waterfront',
		name: 'NYE Waterfront Night Market',
		subtitle: '80m × 50m · 1,200 guests · Post-fireworks icy-rain exit rush',
		widthM: 80,
		heightM: 50,
		obstacles: [
			{ id: 'stg1', type: 'stage', x: 30, y: 3, w: 20, h: 7, label: 'Main Stage' },
			{ id: 'st7', type: 'stall', x: 14, y: 7, w: 10, h: 4, label: 'Hot Dumplings' },
			{ id: 'st6', type: 'stall', x: 56, y: 7, w: 10, h: 4, label: 'North Crepes' },
			{ id: 'st1', type: 'stall', x: 20, y: 18, w: 12, h: 4.5, label: 'Food Row W' },
			{ id: 'st2', type: 'stall', x: 20, y: 26, w: 12, h: 4.5, label: 'Cocoa & Cider' },
			{ id: 'ht1', type: 'heater_tent', x: 39, y: 21, w: 5, h: 5, label: 'Warming Tent' },
			{ id: 'st3', type: 'stall', x: 50, y: 17, w: 12, h: 4.5, label: 'Food Row E' },
			{ id: 'st4', type: 'stall', x: 50, y: 25, w: 12, h: 4.5, label: 'Crafts Alley' },
			{ id: 'st5', type: 'stall', x: 34, y: 35, w: 12, h: 4, label: 'Pier Bakery' },
			{ id: 'bar1', type: 'barricade', x: 67, y: 19, w: 1.5, h: 11, label: 'Queue Barrier' }
		],
		hazardZones: [
			{ id: 'ice1', type: 'ice_patch', x: 0, y: 16, w: 20, h: 18, speedMultiplier: 0.55 }
		],
		exits: [
			{ id: 'e1', edge: 'east', x: 80, y: 25, widthM: 6, isEmergency: true },
			{ id: 'e2', edge: 'south', x: 40, y: 50, widthM: 8, isEmergency: false },
			{ id: 'e3', edge: 'west', x: 0, y: 25, widthM: 5, isEmergency: true }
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
	{ op: 'move_obstacle', id: 'st5', x: 12, y: 39 },
	{ op: 'move_obstacle', id: 'st2', x: 10, y: 31 },
	{ op: 'move_obstacle', id: 'st4', x: 54, y: 35 },
	{ op: 'move_obstacle', id: 'bar1', x: 64, y: 9 }
];

export function cloneLayout(layout: VenueLayout): VenueLayout {
	return structuredClone(layout);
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