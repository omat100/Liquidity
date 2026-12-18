import { getGameItem, getItemFootprint } from '#lib/data/gameCatalog.js';
import type {
	DistanceUnit,
	FairLayout,
	PathZone,
	PlacedBuilding,
	Size,
	SizeDefaults
} from '#lib/types/fair.js';

export const FEET_PER_METER = 3.28084;
export const GRID_SNAP_M = 0.5;

export const SIZE_OPTIONS: ReadonlyArray<{ value: Size; label: string; short: string }> = [
	{ value: 'small', label: 'Small', short: 'S' },
	{ value: 'medium', label: 'Medium', short: 'M' },
	{ value: 'large', label: 'Large', short: 'L' },
	{ value: 'ultraLarge', label: 'Ultra Large', short: 'XL' }
];

export const DEFAULT_SIZE_DEFINITIONS: SizeDefaults = {
	small: { widthM: 3, depthM: 3 },
	medium: { widthM: 5, depthM: 4 },
	large: { widthM: 8, depthM: 5 },
	ultraLarge: { widthM: 12, depthM: 8 }
};

export function metersToUnit(meters: number, unit: DistanceUnit): number {
	return unit === 'ft' ? meters * FEET_PER_METER : meters;
}

export function unitToMeters(value: number, unit: DistanceUnit): number {
	return unit === 'ft' ? value / FEET_PER_METER : value;
}

export function formatLength(meters: number, unit: DistanceUnit, decimals = 1): string {
	const converted = metersToUnit(meters, unit);
	const rounded = Number(converted.toFixed(decimals));
	return `${rounded} ${unit}`;
}

export function formatDimensions(
	widthM: number,
	lengthM: number,
	unit: DistanceUnit,
	decimals = 0
): string {
	const w = Number(metersToUnit(widthM, unit).toFixed(decimals));
	const l = Number(metersToUnit(lengthM, unit).toFixed(decimals));
	return `${w} ${unit} × ${l} ${unit}`;
}

export function snapToGrid(valueM: number, step = GRID_SNAP_M): number {
	return Math.round(valueM / step) * step;
}

export function getBuildingFootprint(
	building: Pick<PlacedBuilding, 'size' | 'catalogKey'>,
	sizeDefaults: SizeDefaults
): { widthM: number; depthM: number } {
	const item = building.catalogKey && getGameItem(building.catalogKey);
	if (item) return getItemFootprint(item, building.size === 'ultraLarge' ? 'large' : building.size);
	return sizeDefaults[building.size];
}

export function clampBuildingCenter(
	x: number,
	z: number,
	widthM: number,
	depthM: number,
	layoutWidthM: number,
	layoutLengthM: number
): { x: number; z: number } {
	const halfW = widthM / 2;
	const halfD = depthM / 2;
	const minX = halfW;
	const maxX = Math.max(halfW, layoutWidthM - halfW);
	const minZ = halfD;
	const maxZ = Math.max(halfD, layoutLengthM - halfD);
	return {
		x: Math.max(minX, Math.min(maxX, x)),
		z: Math.max(minZ, Math.min(maxZ, z))
	};
}

export function isInsideBounds(
	x: number,
	z: number,
	widthM: number,
	depthM: number,
	layoutWidthM: number,
	layoutLengthM: number
): boolean {
	const eps = 1e-4;
	return (
		x - widthM / 2 >= -eps &&
		x + widthM / 2 <= layoutWidthM + eps &&
		z - depthM / 2 >= -eps &&
		z + depthM / 2 <= layoutLengthM + eps
	);
}

export function footprintsOverlap(
	ax: number,
	az: number,
	aw: number,
	ad: number,
	bx: number,
	bz: number,
	bw: number,
	bd: number
): boolean {
	const eps = 1e-4;
	return (
		Math.abs(ax - bx) < (aw + bw) / 2 - eps &&
		Math.abs(az - bz) < (ad + bd) / 2 - eps
	);
}

/**
 * Exact 2D Separating Axis Theorem (SAT) intersection check between an oriented Path strip
 * and an axis-aligned building footprint.
 */
export function doesPathOverlapBuilding(
	path: Pick<PathZone, 'x1' | 'z1' | 'x2' | 'z2' | 'widthM'>,
	building: { x: number; z: number; widthM: number; depthM: number }
): boolean {
	const eps = 1e-4;
	const dx = path.x2 - path.x1;
	const dz = path.z2 - path.z1;
	const len = Math.hypot(dx, dz);
	const bw = building.widthM / 2;
	const bd = building.depthM / 2;
	const hv = path.widthM / 2;

	if (len < 1e-6) {
		return (
			Math.abs(path.x1 - building.x) < bw + hv - eps &&
			Math.abs(path.z1 - building.z) < bd + hv - eps
		);
	}

	const pcx = (path.x1 + path.x2) / 2;
	const pcz = (path.z1 + path.z2) / 2;
	const hu = len / 2;
	const ux = dx / len;
	const uz = dz / len;
	const vx = -uz;
	const vz = ux;

	const tx = pcx - building.x;
	const tz = pcz - building.z;

	// Axis (1, 0)
	if (Math.abs(tx) >= bw + hu * Math.abs(ux) + hv * Math.abs(vx) - eps) return false;
	// Axis (0, 1)
	if (Math.abs(tz) >= bd + hu * Math.abs(uz) + hv * Math.abs(vz) - eps) return false;
	// Axis u (along path)
	if (Math.abs(tx * ux + tz * uz) >= hu + bw * Math.abs(ux) + bd * Math.abs(uz) - eps) {
		return false;
	}
	// Axis v (perpendicular to path)
	if (Math.abs(tx * vx + tz * vz) >= hv + bw * Math.abs(vx) + bd * Math.abs(vz) - eps) {
		return false;
	}

	return true;
}

export function canPlacePathZone(
	candidatePath: Pick<PathZone, 'x1' | 'z1' | 'x2' | 'z2' | 'widthM'>,
	layout: Pick<FairLayout, 'buildings'>,
	sizeDefaults: SizeDefaults
): boolean {
	for (const existing of layout.buildings) {
		const fp = getBuildingFootprint(existing, sizeDefaults);
		if (
			doesPathOverlapBuilding(candidatePath, {
				x: existing.x,
				z: existing.z,
				widthM: fp.widthM,
				depthM: fp.depthM
			})
		) {
			return false;
		}
	}
	return true;
}

export function canPlaceBuilding(
	candidate: { id?: string; x: number; z: number; widthM: number; depthM: number },
	layout: Pick<FairLayout, 'widthM' | 'lengthM' | 'buildings' | 'paths'>,
	sizeDefaults: SizeDefaults
): boolean {
	if (
		!isInsideBounds(
			candidate.x,
			candidate.z,
			candidate.widthM,
			candidate.depthM,
			layout.widthM,
			layout.lengthM
		)
	) {
		return false;
	}

	for (const existing of layout.buildings) {
		if (candidate.id && existing.id === candidate.id) continue;
		const fp = getBuildingFootprint(existing, sizeDefaults);
		if (
			footprintsOverlap(
				candidate.x,
				candidate.z,
				candidate.widthM,
				candidate.depthM,
				existing.x,
				existing.z,
				fp.widthM,
				fp.depthM
			)
		) {
			return false;
		}
	}

	for (const path of layout.paths) {
		if (doesPathOverlapBuilding(path, candidate)) {
			return false;
		}
	}

	return true;
}

export function isUltraLargeDisallowed(building: Pick<PlacedBuilding, 'buildingType' | 'size' | 'isSittingArea'>): boolean {
	return (
		building.size === 'ultraLarge' &&
		!(building.buildingType === 'HeaterTent' && building.isSittingArea === true)
	);
}
