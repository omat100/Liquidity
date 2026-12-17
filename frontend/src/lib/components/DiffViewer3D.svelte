<script lang="ts">
	import type { CameraSyncState, SimRunResult, VenueLayout } from '#lib/types/markettwin.js';
	import Viewer3D from './Viewer3D.svelte';

	interface Props {
		beforeLayout: VenueLayout;
		afterLayout: VenueLayout;
		beforeRun: SimRunResult;
		afterRun: SimRunResult;
		playheadSec: number;
		showHeatmap: boolean;
	}

	let {
		beforeLayout,
		afterLayout,
		beforeRun,
		afterRun,
		playheadSec,
		showHeatmap
	}: Props = $props();

	let syncLeft: CameraSyncState | null = $state(null);
	let syncRight: CameraSyncState | null = $state(null);
	let seq = 0;

	const p95DeltaPct = $derived(
		Math.round(
			((afterRun.kpis.p95EgressSec - beforeRun.kpis.p95EgressSec) /
				Math.max(1, beforeRun.kpis.p95EgressSec)) *
				100
		)
	);

	const crushDeltaPct = $derived(
		beforeRun.kpis.crushSeconds > 0
			? Math.round(
					((afterRun.kpis.crushSeconds - beforeRun.kpis.crushSeconds) /
						beforeRun.kpis.crushSeconds) *
						100
				)
			: 0
	);
</script>

<div class="diff-root">
	<div class="delta-banner">
		<div class="metric">
			<span class="lbl">P95 Egress</span>
			<span class="mono">
				{beforeRun.kpis.p95EgressSec}s → <strong>{afterRun.kpis.p95EgressSec}s</strong>
			</span>
			<span class="pill {p95DeltaPct <= 0 ? 'pill-safe' : 'pill-danger'}">
				{p95DeltaPct > 0 ? `+${p95DeltaPct}%` : `${p95DeltaPct}%`}
			</span>
		</div>

		<div class="metric">
			<span class="lbl">Peak Density</span>
			<span class="mono">
				{beforeRun.kpis.peakDensity} → <strong>{afterRun.kpis.peakDensity} ppl/m²</strong>
			</span>
		</div>

		<div class="metric">
			<span class="lbl">Crush-Seconds (&gt; 4 ppl/m²)</span>
			<span class="mono">
				{beforeRun.kpis.crushSeconds}s → <strong>{afterRun.kpis.crushSeconds}s</strong>
			</span>
			{#if beforeRun.kpis.crushSeconds > 0}
				<span class="pill {crushDeltaPct <= 0 ? 'pill-safe' : 'pill-danger'}">
					{crushDeltaPct > 0 ? `+${crushDeltaPct}%` : `${crushDeltaPct}%`}
				</span>
			{/if}
		</div>
	</div>

	<div class="split-grid">
		<div class="pane">
			<Viewer3D
				layout={beforeLayout}
				replay={beforeRun.replay}
				heatmap={beforeRun.heatmap}
				{playheadSec}
				{showHeatmap}
				label="BASELINE · {beforeRun.kpis.p95EgressSec}s P95"
				cameraSyncState={syncLeft}
				onCameraMove={(state) => {
					syncRight = { ...state, seq: ++seq };
				}}
			/>
		</div>
		<div class="pane">
			<Viewer3D
				layout={afterLayout}
				replay={afterRun.replay}
				heatmap={afterRun.heatmap}
				{playheadSec}
				{showHeatmap}
				label="CEDAR-VERIFIED FIX · {afterRun.kpis.p95EgressSec}s P95"
				cameraSyncState={syncRight}
				onCameraMove={(state) => {
					syncLeft = { ...state, seq: ++seq };
				}}
			/>
		</div>
	</div>
</div>

<style>
	.diff-root {
		display: flex;
		flex-direction: column;
		width: 100%;
		height: 100%;
	}

	.delta-banner {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: center;
		gap: 20px;
		padding: 8px 16px;
		background: rgba(12, 19, 34, 0.96);
		border-bottom: 1px solid var(--border);
		font-size: 12px;
	}

	.metric {
		display: flex;
		align-items: center;
		gap: 8px;
	}

	.lbl {
		color: var(--text-secondary);
		font-size: 11px;
		font-weight: 600;
	}

	.split-grid {
		flex: 1;
		display: grid;
		grid-template-columns: 1fr 1fr;
		min-height: 0;
		gap: 2px;
		background: var(--border-strong);
	}

	.pane {
		min-width: 0;
		min-height: 0;
		position: relative;
	}

	@media (max-width: 820px) {
		.split-grid {
			grid-template-columns: 1fr;
			grid-template-rows: 1fr 1fr;
		}
	}
</style>