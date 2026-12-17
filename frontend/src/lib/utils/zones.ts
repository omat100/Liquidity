import type {
	FairLayout,
	OpenAreaZone,
	PathZone,
	SizeDefaults
} from '#lib/types/fair.js';
import { getBuildingFootprint } from './units.js';

const CELL_SIZE_M = 1;

function pointToSegmentDistSq(
	px: number,
	pz: number,
	x1: number,
	z1: number,
	x2: number,
	z2: number
): number {
	const dx = x2 - x1;
	const dz = z2 - z1;
	const lenSq = dx * dx + dz * dz;
	if (lenSq < 1e-6) {
		return (px - x1) * (px - x1) + (pz - z1) * (pz - z1);
	}
	const t = Math.max(0, Math.min(1, ((px - x1) * dx + (pz - z1) * dz) / lenSq));
	const projX = x1 + t * dx;
	const projZ = z1 + t * dz;
	return (px - projX) * (px - projX) + (pz - projZ) * (pz - projZ);
}

function isCellCoveredByPath(cx: number, cz: number, path: PathZone): boolean {
	const halfW = path.widthM / 2;
	return pointToSegmentDistSq(cx, cz, path.x1, path.z1, path.x2, path.z2) <= halfW * halfW;
}

function isCellCoveredByRect(
	cx: number,
	cz: number,
	rx: number,
	rz: number,
	rw: number,
	rl: number
): boolean {
	return cx >= rx && cx <= rx + rw && cz >= rz && cz <= rz + rl;
}

/**
 * Fills every unassigned walkable cell in the layout with OpenArea zones
 * using greedy 2D rectangle merging when leaving Edit mode.
 */
export function fillUnassignedAsOpenArea(
	layout: FairLayout,
	sizeDefaults: SizeDefaults
): OpenAreaZone[] {
	const cols = Math.max(1, Math.ceil(layout.widthM / CELL_SIZE_M));
	const rows = Math.max(1, Math.ceil(layout.lengthM / CELL_SIZE_M));
	const manualOpenAreas = layout.openAreas.filter((z) => !z.isAutoFilled);

	// occupied[r * cols + c] === 1 means covered by building, path, or manual OpenArea
	const occupied = new Uint8Array(cols * rows);

	for (let r = 0; r < rows; r++) {
		const cz = Math.min(layout.lengthM - 0.01, (r + 0.5) * CELL_SIZE_M);
		for (let c = 0; c < cols; c++) {
			const cx = Math.min(layout.widthM - 0.01, (c + 0.5) * CELL_SIZE_M);
			const idx = r * cols + c;

			let covered = false;

			for (const b of layout.buildings) {
				const fp = getBuildingFootprint(b, sizeDefaults);
				if (
					Math.abs(cx - b.x) <= fp.widthM / 2 &&
					Math.abs(cz - b.z) <= fp.depthM / 2
				) {
					covered = true;
					break;
				}
			}

			if (!covered) {
				for (const oa of manualOpenAreas) {
					if (isCellCoveredByRect(cx, cz, oa.x, oa.z, oa.widthM, oa.lengthM)) {
						covered = true;
						break;
					}
				}
			}

			if (!covered) {
				for (const p of layout.paths) {
					if (isCellCoveredByPath(cx, cz, p)) {
						covered = true;
						break;
					}
				}
			}

			if (covered) {
				occupied[idx] = 1;
			}
		}
	}

	const autoZones: OpenAreaZone[] = [];
	let counter = 1;

	for (let r = 0; r < rows; r++) {
		for (let c = 0; c < cols; c++) {
			if (occupied[r * cols + c] === 1) continue;

			// Expand maximal width on row r
			let wCells = 1;
			while (c + wCells < cols && occupied[r * cols + c + wCells] === 0) {
				wCells++;
			}

			// Expand downward while entire width is unassigned
			let hCells = 1;
			outer: while (r + hCells < rows) {
				for (let kc = 0; kc < wCells; kc++) {
					if (occupied[(r + hCells) * cols + c + kc] === 1) {
						break outer;
					}
				}
				hCells++;
			}

			for (let dr = 0; dr < hCells; dr++) {
				for (let dc = 0; dc < wCells; dc++) {
					occupied[(r + dr) * cols + c + dc] = 1;
				}
			}

			const x = c * CELL_SIZE_M;
			const z = r * CELL_SIZE_M;
			const widthM = Math.min(wCells * CELL_SIZE_M, layout.widthM - x);
			const lengthM = Math.min(hCells * CELL_SIZE_M, layout.lengthM - z);
			if (widthM > 0.05 && lengthM > 0.05) {
				autoZones.push({
					id: `auto-open-${counter++}`,
					kind: 'OpenArea',
					x,
					z,
					widthM,
					lengthM,
					isAutoFilled: true
				});
			}
		}
	}

	return [...manualOpenAreas, ...autoZones];
}
