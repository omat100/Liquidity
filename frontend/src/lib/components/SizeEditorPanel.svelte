<script lang="ts">
	import { fairStore } from '#lib/stores/fairStore.svelte.js';
	import type { Size } from '#lib/types/fair.js';
	import { SIZE_OPTIONS, metersToUnit, unitToMeters } from '#lib/utils/units.js';

	function toDisplayValue(meters: number): number {
		return Number(metersToUnit(meters, fairStore.unit).toFixed(1));
	}

	function handleDimensionEdit(size: Size, axis: 'width' | 'depth', rawValue: string) {
		const parsed = parseFloat(rawValue);
		if (!Number.isFinite(parsed) || parsed <= 0) return;
		const meters = unitToMeters(parsed, fairStore.unit);
		const current = fairStore.sizeDefaults[size];
		if (axis === 'width') {
			fairStore.updateSizeDefault(size, meters, current.depthM);
		} else {
			fairStore.updateSizeDefault(size, current.widthM, meters);
		}
	}
</script>

<section class="panel-section">
	<div class="sec-head">
		<span>Size Defaults ({fairStore.unit})</span>
		<button type="button" class="reset-btn" onclick={() => fairStore.resetSizeDefaults()}>
			Reset
		</button>
	</div>

	<p class="sub-note">
		Editing a size immediately updates all placed and future buildings referencing it.
	</p>

	<div class="size-rows">
		{#each SIZE_OPTIONS as opt (opt.value)}
			{@const fp = fairStore.sizeDefaults[opt.value]}
			<div class="size-row">
				<span class="size-key mono">{opt.value}</span>
				<div class="inputs">
					<label>
						<span>W</span>
						<input
							type="number"
							min="1"
							max="120"
							step="0.5"
							value={toDisplayValue(fp.widthM)}
							onchange={(e) =>
								handleDimensionEdit(
									opt.value,
									'width',
									(e.currentTarget as HTMLInputElement).value
								)}
						/>
					</label>
					<span class="sep">×</span>
					<label>
						<span>D</span>
						<input
							type="number"
							min="1"
							max="120"
							step="0.5"
							value={toDisplayValue(fp.depthM)}
							onchange={(e) =>
								handleDimensionEdit(
									opt.value,
									'depth',
									(e.currentTarget as HTMLInputElement).value
								)}
						/>
					</label>
				</div>
			</div>
		{/each}
	</div>

	{#if fairStore.ultraLargeWarnings.length > 0}
		<div class="warning-box">
			<div class="warn-title">⚠ Sitting Area Rule Warning</div>
			{#each fairStore.ultraLargeWarnings as w (w.buildingId)}
				<div class="warn-item">{w.message}</div>
			{/each}
		</div>
	{/if}
</section>

<style>
	.panel-section {
		padding: 12px 14px;
		display: flex;
		flex-direction: column;
		gap: 8px;
	}

	.sec-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		font-size: 11px;
		font-weight: 700;
		text-transform: uppercase;
		letter-spacing: 0.05em;
		color: var(--text-secondary);
	}

	.reset-btn {
		font-size: 10px;
		font-weight: 600;
		color: var(--accent-cyan);
		padding: 2px 6px;
		border-radius: 5px;
		border: 1px solid rgba(56, 189, 248, 0.35);
	}

	.sub-note {
		margin: 0;
		font-size: 10px;
		color: var(--text-muted);
		line-height: 1.4;
	}

	.size-rows {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}

	.size-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		padding: 6px 8px;
		border-radius: 7px;
		background: var(--bg-card);
		border: 1px solid var(--border);
	}

	.size-key {
		font-size: 11px;
		font-weight: 600;
		color: var(--text-primary);
	}

	.inputs {
		display: flex;
		align-items: center;
		gap: 4px;
	}

	.inputs label {
		display: flex;
		align-items: center;
		gap: 3px;
		font-size: 10px;
		color: var(--text-muted);
	}

	.inputs input {
		width: 52px;
		background: rgba(8, 13, 24, 0.8);
		border: 1px solid var(--border-strong);
		border-radius: 5px;
		padding: 3px 5px;
		font-size: 11px;
		text-align: right;
		outline: none;
	}

	.sep {
		font-size: 11px;
		color: var(--text-muted);
	}

	.warning-box {
		margin-top: 4px;
		padding: 8px 10px;
		border-radius: 8px;
		background: rgba(245, 158, 11, 0.14);
		border: 1px solid rgba(245, 158, 11, 0.5);
		display: flex;
		flex-direction: column;
		gap: 4px;
	}

	.warn-title {
		font-size: 11px;
		font-weight: 700;
		color: #fbbf24;
	}

	.warn-item {
		font-size: 11px;
		color: #fde68a;
		line-height: 1.35;
	}
</style>
