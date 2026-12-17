import type { ReplayData, RunKpis, SimRunResult, VenueLayout } from '#lib/types/markettwin.js';
import { validateLayoutLocal } from './cedarLocal';
import { cloneLayout } from '#lib/data/presets.js';




const WEATHER_FACTOR = {
	dry_cold: 1.0,
	snow: 0.8,
	icy_rain: 0.65
} as const;

function mulberry32(seed: number): () => number {
	let a = seed >>> 0;
	return () => {
		a |= 0;
		a = (a + 0x6d2b79f5) | 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

interface FlowField {
	gridW: number;
	gridH: number;
	blocked: Uint8Array;
	dirX: Float32Array;
	dirY: Float32Array;
	speedMul: Float32Array;
	dist: Float32Array;
}

function buildFlowField(layout: VenueLayout): FlowField {
	const gridW = Math.round(layout.widthM);
	const gridH = Math.round(layout.heightM);
	const n = gridW * gridH;
	const blocked = new Uint8Array(n);
	const speedMul = new Float32Array(n);
	const wFactor = WEATHER_FACTOR[layout.scenario.weather] ?? 0.8;
	speedMul.fill(wFactor);

	// Mark obstacles impassable
	for (const obs of layout.obstacles) {
		const x0 = Math.max(0, Math.floor(obs.x));
		const x1 = Math.min(gridW - 1, Math.floor(obs.x + obs.w - 0.001));
		const y0 = Math.max(0, Math.floor(obs.y));
		const y1 = Math.min(gridH - 1, Math.floor(obs.y + obs.h - 0.001));
		for (let y = y0; y <= y1; y++) {
			for (let x = x0; x <= x1; x++) {
				blocked[y * gridW + x] = 1;
			}
		}
	}

	// Apply ice hazard slowdown multipliers
	for (const hz of layout.hazardZones) {
		const x0 = Math.max(0, Math.floor(hz.x));
		const x1 = Math.min(gridW - 1, Math.floor(hz.x + hz.w - 0.001));
		const y0 = Math.max(0, Math.floor(hz.y));
		const y1 = Math.min(gridH - 1, Math.floor(hz.y + hz.h - 0.001));
		for (let y = y0; y <= y1; y++) {
			for (let x = x0; x <= x1; x++) {
				speedMul[y * gridW + x] *= hz.speedMultiplier;
			}
		}
	}

	// Multi-source Dijkstra (binary min-heap) from open exits
	const dist = new Float32Array(n);
	dist.fill(1e9);

	const heapIdx: number[] = [];
	const heapDist: number[] = [];

	const push = (idx: number, d: number) => {
		let i = heapIdx.length;
		heapIdx.push(idx);
		heapDist.push(d);
		while (i > 0) {
			const p = (i - 1) >> 1;
			if (heapDist[p] <= heapDist[i]) break;
			[heapIdx[p], heapIdx[i]] = [heapIdx[i], heapIdx[p]];
			[heapDist[p], heapDist[i]] = [heapDist[i], heapDist[p]];
			i = p;
		}
	};

	const pop = (): number => {
		const top = heapIdx[0];
		const lastI = heapIdx.pop()!;
		const lastD = heapDist.pop()!;
		if (heapIdx.length > 0) {
			heapIdx[0] = lastI;
			heapDist[0] = lastD;
			let i = 0;
			while (true) {
				const l = i * 2 + 1;
				const r = l + 1;
				let m = i;
				if (l < heapIdx.length && heapDist[l] < heapDist[m]) m = l;
				if (r < heapIdx.length && heapDist[r] < heapDist[m]) m = r;
				if (m === i) break;
				[heapIdx[i], heapIdx[m]] = [heapIdx[m], heapIdx[i]];
				[heapDist[i], heapDist[m]] = [heapDist[m], heapDist[i]];
				i = m;
			}
		}
		return top;
	};

	const closedSet = new Set(layout.scenario.closedExitIds);
	const openExits = layout.exits.filter((e) => !closedSet.has(e.id));
	for (const ex of openExits) {
		const cx = Math.max(0, Math.min(gridW - 1, Math.floor(ex.x)));
		const cy = Math.max(0, Math.min(gridH - 1, Math.floor(ex.y)));
		const half = Math.ceil(ex.widthM / 2);
		for (let dy = -half; dy <= half; dy++) {
			for (let dx = -half; dx <= half; dx++) {
				const nx = cx + dx;
				const ny = cy + dy;
				if (nx < 0 || ny < 0 || nx >= gridW || ny >= gridH) continue;
				if (Math.hypot(nx + 0.5 - ex.x, ny + 0.5 - ex.y) > ex.widthM * 0.6 + 1.2) continue;
				const idx = ny * gridW + nx;
				if (blocked[idx]) continue;
				if (dist[idx] > 0) {
					dist[idx] = 0;
					push(idx, 0);
				}
			}
		}
	}

	const dirs = [
		[-1, 0, 1.0],
		[1, 0, 1.0],
		[0, -1, 1.0],
		[0, 1, 1.0],
		[-1, -1, 1.414],
		[1, -1, 1.414],
		[-1, 1, 1.414],
		[1, 1, 1.414]
	];

	while (heapIdx.length > 0) {
		const u = pop();
		const ux = u % gridW;
		const uy = (u - ux) / gridW;
		const du = dist[u];
		for (const [dx, dy, baseCost] of dirs) {
			const nx = ux + dx;
			const ny = uy + dy;
			if (nx < 0 || ny < 0 || nx >= gridW || ny >= gridH) continue;
			const v = ny * gridW + nx;
			if (blocked[v]) continue;
			// Penalize cutting diagonally through corners
			if (dx !== 0 && dy !== 0 && (blocked[uy * gridW + nx] || blocked[ny * gridW + ux])) {
				continue;
			}
			const stepCost = baseCost / Math.max(0.45, speedMul[v] / Math.max(0.5, wFactor));
			const nd = du + stepCost;
			if (nd < dist[v]) {
				dist[v] = nd;
				push(v, nd);
			}
		}
	}

	const dirX = new Float32Array(n);
	const dirY = new Float32Array(n);
	for (let y = 0; y < gridH; y++) {
		for (let x = 0; x < gridW; x++) {
			const idx = y * gridW + x;
			if (blocked[idx] || dist[idx] > 1e8) continue;
			let bestD = dist[idx];
			let bx = 0;
			let by = 0;
			for (const [dx, dy] of dirs) {
				const nx = x + dx;
				const ny = y + dy;
				if (nx < 0 || ny < 0 || nx >= gridW || ny >= gridH) continue;
				const v = ny * gridW + nx;
				if (dist[v] < bestD) {
					bestD = dist[v];
					bx = dx;
					by = dy;
				}
			}
			const mag = Math.hypot(bx, by) || 1;
			dirX[idx] = bx / mag;
			dirY[idx] = by / mag;
		}
	}

	return { gridW, gridH, blocked, dirX, dirY, speedMul, dist };
}

function boxBlur3x3(src: Float32Array, gridW: number, gridH: number): Float32Array {
	const out = new Float32Array(src.length);
	for (let y = 0; y < gridH; y++) {
		for (let x = 0; x < gridW; x++) {
			let sum = 0;
			let cnt = 0;
			for (let dy = -1; dy <= 1; dy++) {
				for (let dx = -1; dx <= 1; dx++) {
					const nx = x + dx;
					const ny = y + dy;
					if (nx < 0 || ny < 0 || nx >= gridW || ny >= gridH) continue;
					sum += src[ny * gridW + nx];
					cnt++;
				}
			}
			out[y * gridW + x] = sum / cnt;
		}
	}
	return out;
}

/**
 * Lightweight browser-side crowd simulator matching MarketTwin's .mtwin layout and
 * flow-field + density-slowdown model. Used immediately before AWS is wired up and
 * for instant heatmap feedback while dragging stalls in 2D.
 */
export function runLocalSimulation(
	layout: VenueLayout,
	options: { fast?: boolean; seedOffset?: number } = {}
): SimRunResult {
	const fast = options.fast ?? false;
	const field = buildFlowField(layout);
	const { gridW, gridH, blocked, dirX, dirY, speedMul } = field;
	const nCells = gridW * gridH;
	const rng = mulberry32(layout.scenario.seed + (options.seedOffset ?? 0));

	const closedSet = new Set(layout.scenario.closedExitIds);
	const openExits = layout.exits.filter((e) => !closedSet.has(e.id));

	const numAgents = fast
		? Math.min(360, Math.max(120, Math.round(layout.scenario.crowdCount * 0.3)))
		: layout.scenario.crowdCount;
	const densityScale = layout.scenario.crowdCount / Math.max(1, numAgents);

	const px = new Float32Array(numAgents);
	const py = new Float32Array(numAgents);
	const baseSpeed = new Float32Array(numAgents);
	const exited = new Uint8Array(numAgents);
	const exitTime = new Float32Array(numAgents);
	exitTime.fill(999);

	// Spawn crowd weighted toward central fireworks viewing plaza
	for (let i = 0; i < numAgents; i++) {
		let placed = false;
		for (let tries = 0; tries < 60; tries++) {
			const centered = rng() < 0.72;
			const x = centered
				? gridW * (0.2 + rng() * 0.6)
				: 1.5 + rng() * (gridW - 3);
			const y = centered
				? gridH * (0.18 + rng() * 0.56)
				: 1.5 + rng() * (gridH - 3);
			const cx = Math.floor(x);
			const cy = Math.floor(y);
			if (cx >= 0 && cy >= 0 && cx < gridW && cy < gridH && !blocked[cy * gridW + cx]) {
				px[i] = x;
				py[i] = y;
				placed = true;
				break;
			}
		}
		if (!placed) {
			px[i] = gridW * 0.5;
			py[i] = gridH * 0.5;
		}
		baseSpeed[i] = 1.1 + rng() * 0.34;
	}

	const dtSub = fast ? 0.5 : 0.25;
	const saveEvery = fast ? 1 : 2; // saved dt = 0.5s
	const dtSec = dtSub * saveEvery;
	const maxFrames = fast ? 180 : 280; // up to 140s full replay
	const maxSteps = maxFrames * saveEvery;

	const frames = fast ? new Float32Array(0) : new Float32Array(maxFrames * numAgents * 3);
	const density = new Float32Array(nCells);
	const peakGrid = new Float32Array(nCells);
	const crushCounts = new Float32Array(nCells);

	let exitedCount = 0;
	let actualFrames = 0;
	let crushSeconds = 0;

	for (let step = 0; step < maxSteps; step++) {
		density.fill(0);
		for (let i = 0; i < numAgents; i++) {
			if (exited[i]) continue;
			const cx = Math.max(0, Math.min(gridW - 1, Math.floor(px[i])));
			const cy = Math.max(0, Math.min(gridH - 1, Math.floor(py[i])));
			density[cy * gridW + cx] += densityScale;
		}

		// Accumulate peak density & actual elapsed crush time (any cell > 4.0 ppl/m^2 during this step)
		const smoothed = fast && step % 2 === 1 ? density : boxBlur3x3(density, gridW, gridH);
		let anyCrushThisStep = false;
		for (let c = 0; c < nCells; c++) {
			const val = smoothed[c];
			if (val > peakGrid[c]) peakGrid[c] = val;
			if (val > 4.0) {
				crushCounts[c] += dtSub;
				anyCrushThisStep = true;
			}
		}
		if (anyCrushThisStep) {
			crushSeconds += dtSub;
		}

		const saveFrame = !fast && step % saveEvery === 0;
		const frameIdx = Math.floor(step / saveEvery);
		const frameOffset = frameIdx * numAgents * 3;
		if (saveFrame) actualFrames++;

		const tNow = step * dtSub;

		for (let i = 0; i < numAgents; i++) {
			if (exited[i]) {
				if (saveFrame) {
					const o = frameOffset + i * 3;
					frames[o] = -999;
					frames[o + 1] = -999;
					frames[o + 2] = 0;
				}
				continue;
			}

			const cx = Math.max(0, Math.min(gridW - 1, Math.floor(px[i])));
			const cy = Math.max(0, Math.min(gridH - 1, Math.floor(py[i])));
			const idx = cy * gridW + cx;

			const localD = smoothed[idx];
			// Weidmann-inspired density slowdown factor
			const crowdFactor =
				localD <= 0.9 ? 1.0 : Math.max(0.14, 1.0 - (localD - 0.9) * 0.19);
			const effSpeed = baseSpeed[i] * speedMul[idx] * crowdFactor;
			const congestion = Math.max(0, Math.min(1, 1.0 - effSpeed / baseSpeed[i]));

			if (saveFrame) {
				const o = frameOffset + i * 3;
				frames[o] = px[i];
				frames[o + 1] = py[i];
				frames[o + 2] = congestion;
			}

			// Flow-field heading + mild crowd jitter so lines fan naturally
			const jx = (rng() - 0.5) * 0.38;
			const jy = (rng() - 0.5) * 0.38;
			const vx = dirX[idx] + jx;
			const vy = dirY[idx] + jy;
			const vm = Math.hypot(vx, vy) || 1;

			const nx = Math.max(0.4, Math.min(gridW - 0.4, px[i] + (vx / vm) * effSpeed * dtSub));
			const ny = Math.max(0.4, Math.min(gridH - 0.4, py[i] + (vy / vm) * effSpeed * dtSub));
			const ncx = Math.max(0, Math.min(gridW - 1, Math.floor(nx)));
			const ncy = Math.max(0, Math.min(gridH - 1, Math.floor(ny)));

			if (!blocked[ncy * gridW + ncx]) {
				px[i] = nx;
				py[i] = ny;
			} else if (!blocked[cy * gridW + ncx]) {
				px[i] = nx;
			} else if (!blocked[ncy * gridW + cx]) {
				py[i] = ny;
			}

			for (const ex of openExits) {
				if (Math.hypot(px[i] - ex.x, py[i] - ex.y) <= Math.max(1.8, ex.widthM * 0.5)) {
					exited[i] = 1;
					exitTime[i] = tNow;
					exitedCount++;
					break;
				}
			}
		}

		if (exitedCount >= numAgents && actualFrames >= 12) break;
	}

	// Calculate KPIs
	const sortedTimes = Array.from(exitTime).sort((a, b) => a - b);
	const rawMaxT = maxSteps * dtSub;
	const clampT = (t: number) => Math.min(t, rawMaxT + 45);
	const p50EgressSec = Math.round(clampT(sortedTimes[Math.floor(numAgents * 0.5)]));
	const p95EgressSec = Math.round(clampT(sortedTimes[Math.floor(numAgents * 0.95)]));
	const maxEgressSec = Math.round(clampT(sortedTimes[numAgents - 1]));

	let peakDensity = 0;
	let hotIdx = 0;
	for (let c = 0; c < nCells; c++) {
		if (peakGrid[c] > peakDensity) {
			peakDensity = peakGrid[c];
			hotIdx = c;
		}
	}

	const hotX = hotIdx % gridW;
	const hotY = (hotIdx - hotX) / gridW;

	const trimmedFrames = fast
		? frames
		: frames.subarray(0, actualFrames * numAgents * 3);

	const replay: ReplayData = {
		version: 1,
		numFrames: Math.max(1, actualFrames),
		numAgents,
		dtSec,
		widthM: layout.widthM,
		heightM: layout.heightM,
		frames: trimmedFrames
	};

	const kpis: RunKpis = {
		p50EgressSec,
		p95EgressSec,
		maxEgressSec,
		peakDensity: Number(peakDensity.toFixed(2)),
		crushSeconds: Math.round(crushSeconds),
		hotspot: { x: hotX, y: hotY },
		scenariosRun: 1,
		mode: 'local'
	};

	return {
		runId: `local-${Date.now()}`,
		layoutSnapshot: cloneLayout(layout),
		kpis,
		replay,
		heatmap: boxBlur3x3(peakGrid, gridW, gridH),
		validation: validateLayoutLocal(layout)
	};
}

export function computeFastHeatmap(layout: VenueLayout): {
	heatmap: Float32Array;
	p95EgressSec: number;
	peakDensity: number;
	crushSeconds: number;
	hotspot: { x: number; y: number };
} {
	const res = runLocalSimulation(layout, { fast: true });
	return {
		heatmap: res.heatmap,
		p95EgressSec: res.kpis.p95EgressSec,
		peakDensity: res.kpis.peakDensity,
		crushSeconds: res.kpis.crushSeconds,
		hotspot: res.kpis.hotspot
	};
}