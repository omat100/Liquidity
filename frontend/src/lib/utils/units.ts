import type { DistanceUnit, FairLayout, PlacedBuilding, Size, SizeDefaults } from '#lib/types/fair.js';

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
	building: Pick<PlacedBuilding, 'size'>,
	sizeDefaults: SizeDefaults
): { widthM: number; depthM: number } {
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

export function canPlaceBuilding(
	candidate: { id?: string; x: number; z: number; widthM: number; depthM: number },
	layout: Pick<FairLayout, 'widthM' | 'lengthM' | 'buildings'>,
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

	return true;
}

export function isUltraLargeDisallowed(building: Pick<PlacedBuilding, 'buildingType' | 'size' | 'isSittingArea'>): boolean {
	return (
		building.size === 'ultraLarge' &&
		!(building.buildingType === 'HeaterTent' && building.isSittingArea === true)
	);
}
