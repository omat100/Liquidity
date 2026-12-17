import { applyPatchOps, cloneLayout, getSafeFixLayout } from '#lib/data/presets.js';
import { validateLayoutLocal } from '#lib/sim/cedarLocal.js';
import { runLocalSimulation } from '#lib/sim/localSim.js';
import { parseHeatmapBuffer, parseMtwinBuffer } from '#lib/sim/mtwinParser.js';

import type {
	CopilotResponse,
	PatchOp,
	RunKpis,
	SimRunResult,
	ValidationResult,
	VenueLayout
} from '#lib/types/markettwin.js';

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '');
export const hasRemoteApi = API_BASE.length > 0;

export async function validateLayoutApi(layout: VenueLayout): Promise<ValidationResult> {
	if (!hasRemoteApi) return validateLayoutLocal(layout);
	try {
		const res = await fetch(`${API_BASE}/validate-layout`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ layout })
		});
		if (!res.ok) throw new Error(`HTTP ${res.status}`);
		const data = await res.json();
		return {
			allowed: Boolean(data.allowed),
			metrics: data.metrics,
			violations: data.violations ?? []
		};
	} catch {
		return validateLayoutLocal(layout);
	}
}

export async function runStressTestApi(
	layout: VenueLayout,
	onProgress?: (pct: number, label: string) => void
): Promise<SimRunResult> {
	if (!hasRemoteApi) {
		// Realistic parallel-batch visual progress while running local sim
		const steps: Array<[number, string]> = [
			[18, 'Dispatching 40 simulated winter batches…'],
			[46, 'Testing icy-rain & surge variations…'],
			[74, 'Extracting P50 / P95 egress & peak density…'],
			[94, 'Encoding .mtwin replay & heatmap…']
		];
		for (const [pct, label] of steps) {
			onProgress?.(pct, label);
			await new Promise((r) => setTimeout(r, 260));
		}
		const result = runLocalSimulation(layout, { fast: false });
		onProgress?.(100, 'Complete');
		return result;
	}

	onProgress?.(10, 'Starting 400-scenario Step Functions run…');
	const startRes = await fetch(`${API_BASE}/stress-test`, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ layout, numScenarios: 400 })
	});
	if (!startRes.ok) throw new Error(`Stress test failed (HTTP ${startRes.status})`);
	const { runId } = await startRes.json();

	for (let attempt = 0; attempt < 90; attempt++) {
		await new Promise((r) => setTimeout(r, 1000));
		onProgress?.(Math.min(90, 15 + attempt * 6), 'Running Rust Lambdas in parallel on AWS…');
		const pollRes = await fetch(`${API_BASE}/runs/${runId}`);
		if (!pollRes.ok) continue;
		const run = await pollRes.json();
		if (run.status === 'FAILED') {
			throw new Error(run.error ?? 'AWS stress test failed.');
		}
		if (run.status === 'COMPLETED') {
			onProgress?.(94, 'Downloading binary .mtwin replay from S3…');
			const [mtwinRes, heatRes] = await Promise.all([
				fetch(run.worstReplayUrl ?? run.medianReplayUrl),
				fetch(run.heatmapUrl)
			]);
			const [mtwinBuf, heatBuf] = await Promise.all([
				mtwinRes.arrayBuffer(),
				heatRes.arrayBuffer()
			]);
			const kpis: RunKpis = {
				p50EgressSec: run.kpis.p50EgressSec,
				p95EgressSec: run.kpis.p95EgressSec,
				maxEgressSec: run.kpis.maxEgressSec,
				peakDensity: run.kpis.peakDensity,
				crushSeconds: run.kpis.crushSeconds,
				hotspot: run.kpis.hotspot ?? { x: layout.widthM / 2, y: layout.heightM / 2 },
				scenariosRun: 400,
				mode: 'aws'
			};
			onProgress?.(100, 'Complete');
			return {
				runId,
				layoutSnapshot: cloneLayout(layout),
				kpis,
				replay: parseMtwinBuffer(mtwinBuf),
				heatmap: parseHeatmapBuffer(heatBuf),
				validation: await validateLayoutApi(layout)
			};
		}
	}
	throw new Error('Timed out waiting for AWS stress test.');
}

/** Local deterministic stand-in for Strands Agents until POST /copilot is live. */
function localCopilot(layout: VenueLayout, prompt: string): CopilotResponse {
	const lower = prompt.toLowerCase();
	let patchOps: PatchOp[] = [];
	let assistantMessage = '';

	if (lower.includes('close') && (lower.includes('exit') || lower.includes('e1') || lower.includes('e3') || lower.includes('west') || lower.includes('east') || lower.includes('emergency'))) {
		const target = lower.includes('e1') || lower.includes('east')
			? layout.exits.find((e) => e.id === 'e1' || e.edge === 'east')
			: lower.includes('e2') || lower.includes('south')
				? layout.exits.find((e) => e.id === 'e2' || e.edge === 'south')
				: layout.exits.find((e) => e.isEmergency && e.edge === 'west') ?? layout.exits[0];
		if (target) {
			patchOps = [{ op: 'set_exit_closed', id: target.id, closed: true }];
			assistantMessage = `Proposed closing exit ${target.id} (${target.edge}) as requested. Passing patch to Cedar safety verifier…`;
		}
	} else if (lower.includes('heater') && (lower.includes('stall') || lower.includes('closer') || lower.includes('move'))) {
		const heater = layout.obstacles.find((o) => o.type === 'heater_tent');
		const stall = layout.obstacles.find((o) => o.type === 'stall');
		if (heater && stall) {
			patchOps = [{ op: 'move_obstacle', id: heater.id, x: stall.x + stall.w + 0.5, y: stall.y }];
			assistantMessage = `Shifted ${heater.label} directly beside ${stall.label}. Checking Cedar thermal clearance rule…`;
		}
	} else {
		const safeTarget = getSafeFixLayout(layout);
		const diffs: PatchOp[] = [];
		for (const o of safeTarget.obstacles) {
			const orig = layout.obstacles.find((x) => x.id === o.id);
			if (!orig) continue;
			if (orig.x !== o.x || orig.y !== o.y) {
				diffs.push({ op: 'move_obstacle', id: o.id, x: o.x, y: o.y });
			}
		}
		for (const ex of safeTarget.exits) {
			const wasClosed = layout.scenario.closedExitIds.includes(ex.id);
			const nowClosed = safeTarget.scenario.closedExitIds.includes(ex.id);
			if (wasClosed && !nowClosed) {
				diffs.push({ op: 'set_exit_closed', id: ex.id, closed: false });
			}
		}
		patchOps = diffs;
		assistantMessage =
			diffs.length > 0
				? 'Widened the congested food-row corridors and cleared exit approaches while preserving heater & ADA buffers.'
				: 'Current layout already matches the balanced egress template—try dragging a stall into the alley or testing an exit closure.';
	}

	const candidateLayout = applyPatchOps(layout, patchOps);
	const validation = validateLayoutLocal(candidateLayout);
	return { assistantMessage, patchOps, candidateLayout, validation };
}

export async function copilotApi(
	layout: VenueLayout,
	prompt: string,
	hotspot?: { x: number; y: number },
	lastKpis?: RunKpis
): Promise<CopilotResponse> {
	if (!hasRemoteApi) {
		await new Promise((r) => setTimeout(r, 420));
		return localCopilot(layout, prompt);
	}
	const res = await fetch(`${API_BASE}/copilot`, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ layout, prompt, hotspot, lastKpis })
	});
	if (!res.ok) throw new Error(`Copilot error (HTTP ${res.status})`);
	return res.json();
}