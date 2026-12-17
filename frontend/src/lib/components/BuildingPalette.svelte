<script lang="ts">
	import { fairStore } from '#lib/stores/fairStore.svelte.js';
	import type { BuildingType, PaletteDragPayload, Size } from '#lib/types/fair.js';
	import {
		SIZE_OPTIONS,
		formatDimensions,
		isUltraLargeDisallowed
	} from '#lib/utils/units.js';

	interface PaletteEntry {
		key: string;
		buildingType: BuildingType;
		title: string;
		subtitle: string;
		defaultLabel: string;
		isSittingArea: boolean;
		fixedSize?: Size;
		accent: string;
	}

	const PALETTE_ENTRIES: PaletteEntry[] = [
		{
			key: 'stall',
			buildingType: 'Stall',
			title: 'Stall',
			subtitle: 'Food, drink, or craft booth',
			defaultLabel: 'Market Stall',
			isSittingArea: false,
			accent: '#f59e0b'
		},
		{
			key: 'heater',
			buildingType: 'HeaterTent',
			title: 'HeaterTent',
			subtitle: 'Warming tent with brazier',
			defaultLabel: 'Heater Tent',
			isSittingArea: false,
			accent: '#fb923c'
		},
		{
			key: 'stage',
			buildingType: 'Stage',
			title: 'Stage',
			subtitle: 'Performance deck & rig',
			defaultLabel: 'Fair Stage',
			isSittingArea: false,
			accent: '#818cf8'
		},
		{
			key: 'sitting-area',
			buildingType: 'HeaterTent',
			title: 'Sitting Area',
			subtitle: 'Maps to HeaterTent · ultraLarge',
			defaultLabel: 'Sitting Area',
			isSittingArea: true,
			fixedSize: 'ultraLarge',
			accent: '#2dd4bf'
		}
	];

	let selectedSizes = $state<Record<string, Size>>({
		stall: 'medium',
		heater: 'small',
		stage: 'large',
		'sitting-area': 'ultraLarge'
	});

	function getPayload(entry: PaletteEntry): PaletteDragPayload {
		const size = entry.fixedSize ?? selectedSizes[entry.key] ?? 'medium';
		return {
			buildingType: entry.buildingType,
			size,
			label: entry.defaultLabel,
			isSittingArea: entry.isSittingArea
		};
	}

	function handleDragStart(e: DragEvent, entry: PaletteEntry) {
		const payload = getPayload(entry);
		fairStore.activeDragItem = payload;
		if (e.dataTransfer) {
			e.dataTransfer.effectAllowed = 'copy';
			e.dataTransfer.setData('application/json', JSON.stringify(payload));
		}
	}

	function handleDragEnd() {
		fairStore.activeDragItem = null;
	}

	function placeAtCenter(entry: PaletteEntry) {
		const payload = getPayload(entry);
		fairStore.addBuilding(
			payload,
			fairStore.activeLayout.widthM / 2,
			fairStore.activeLayout.lengthM / 2
		);
	}
</script>

<section class="panel-section">
	<div class="sec-head">
		<span>Building Palette</span>
		<span class="hint-tag">Drag onto floor</span>
	</div>

	<div class="palette-list">
		{#each PALETTE_ENTRIES as entry (entry.key)}
			{@const size = entry.fixedSize ?? selectedSizes[entry.key]}
			{@const fp = fairStore.sizeDefaults[size]}
			{@const warnUltra = size === 'ultraLarge' && !entry.isSittingArea}

			<div
				class="palette-card"
				class:warn-border={warnUltra}
				role="listitem"
				draggable="true"
				ondragstart={(e) => handleDragStart(e, entry)}
				ondragend={handleDragEnd}
			>
				<div class="card-top">
					<div class="title-row">
						<span class="dot" style="background: {entry.accent}"></span>
						<div>
							<div class="title">{entry.title}</div>
							<div class="sub">{entry.subtitle}</div>
						</div>
					</div>
					<button
						type="button"
						class="quick-add"
						title="Place near layout center"
						onclick={() => placeAtCenter(entry)}
					>
						+ Place
					</button>
				</div>

				<div class="card-controls">
					{#if entry.fixedSize}
						<span class="pill pill-safe mono">ultraLarge (Sitting Area)</span>
					{:else}
						<label class="size-select-wrap">
							<span>Size</span>
							<select
								value={size}
								onchange={(e) => {
									selectedSizes[entry.key] = (e.currentTarget as HTMLSelectElement)
										.value as Size;
								}}
							>
								{#each SIZE_OPTIONS as opt}
									<option value={opt.value}>{opt.value}</option>
								{/each}
							</select>
						</label>
					{/if}
					<span class="mono fp-text">
						{formatDimensions(fp.widthM, fp.depthM, fairStore.unit, 1)}
					</span>
				</div>

				{#if warnUltra}
					<div class="ultra-warn">
						⚠ <strong>ultraLarge</strong> is meant for sitting areas only.
					</div>
				{/if}
			</div>
		{/each}
	</div>

	{#if fairStore.selectedBuilding}
		{@const sel = fairStore.selectedBuilding}
		{@const selFp = fairStore.sizeDefaults[sel.size]}
		{@const selWarn = isUltraLargeDisallowed(sel)}
		<div class="selected-box">
			<div class="sec-head">
				<span>Selected Object</span>
				<span class="mono tag">{sel.buildingType}</span>
			</div>

			<label class="field-row">
				<span>Label</span>
				<input
					type="text"
					value={sel.label}
					oninput={(e) =>
						fairStore.updateBuildingProperties(sel.id, {
							label: (e.currentTarget as HTMLInputElement).value
						})}
				/>
			</label>

			<label class="field-row">
				<span>Size ({formatDimensions(selFp.widthM, selFp.depthM, fairStore.unit, 1)})</span>
				<select
					value={sel.size}
					onchange={(e) =>
						fairStore.updateBuildingProperties(sel.id, {
							size: (e.currentTarget as HTMLSelectElement).value as Size
						})}
				>
					{#each SIZE_OPTIONS as opt}
						<option value={opt.value}>{opt.value}</option>
					{/each}
				</select>
			</label>

			{#if sel.buildingType === 'HeaterTent' && sel.size === 'ultraLarge'}
				<label class="sit-check">
					<input
						type="checkbox"
						checked={Boolean(sel.isSittingArea)}
						onchange={(e) =>
							fairStore.updateBuildingProperties(sel.id, {
								isSittingArea: (e.currentTarget as HTMLInputElement).checked
							})}
					/>
					<span>Mark as Sitting Area (clears ultraLarge warning)</span>
				</label>
			{/if}

			{#if selWarn}
				<div class="ultra-warn">
					⚠ <strong>ultraLarge</strong> is meant for sitting areas.
				</div>
			{/if}

			<button
				type="button"
				class="delete-btn"
				onclick={() => fairStore.deleteBuilding(sel.id)}
			>
				Delete Object
			</button>
		</div>
	{/if}
</section>

<style>
	.panel-section {
		padding: 12px 14px;
		border-bottom: 1px solid var(--border);
		display: flex;
		flex-direction: column;
		gap: 10px;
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

	.hint-tag {
		font-size: 10px;
		font-weight: 500;
		text-transform: none;
		color: var(--text-muted);
	}

	.palette-list {
		display: flex;
		flex-direction: column;
		gap: 7px;
	}

	.palette-card {
		background: var(--bg-card);
		border: 1px solid var(--border);
		border-radius: 9px;
		padding: 8px 10px;
		display: flex;
		flex-direction: column;
		gap: 7px;
		cursor: grab;
		transition: border-color 0.15s ease;
	}

	.palette-card:hover {
		border-color: var(--border-strong);
	}

	.palette-card:active {
		cursor: grabbing;
	}

	.palette-card.warn-border {
		border-color: rgba(245, 158, 11, 0.6);
	}

	.card-top {
		display: flex;
		justify-content: space-between;
		align-items: flex-start;
		gap: 8px;
	}

	.title-row {
		display: flex;
		align-items: center;
		gap: 8px;
	}

	.dot {
		width: 10px;
		height: 10px;
		border-radius: 3px;
		flex-shrink: 0;
	}

	.title {
		font-weight: 700;
		font-size: 12px;
	}

	.sub {
		font-size: 10px;
		color: var(--text-muted);
	}

	.quick-add {
		padding: 3px 8px;
		border-radius: 6px;
		background: var(--bg-elevated);
		border: 1px solid var(--border);
		font-size: 10px;
		font-weight: 600;
		color: var(--text-secondary);
	}

	.quick-add:hover {
		color: #fff;
		border-color: var(--accent-cyan);
	}

	.card-controls {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
	}

	.size-select-wrap {
		display: flex;
		align-items: center;
		gap: 6px;
		font-size: 11px;
		color: var(--text-secondary);
	}

	.size-select-wrap select,
	.field-row select,
	.field-row input {
		background: rgba(8, 13, 24, 0.75);
		border: 1px solid var(--border-strong);
		border-radius: 6px;
		padding: 3px 7px;
		font-size: 11px;
		outline: none;
	}

	.fp-text {
		font-size: 10px;
		color: var(--text-secondary);
	}

	.ultra-warn {
		font-size: 11px;
		line-height: 1.35;
		padding: 5px 8px;
		border-radius: 6px;
		background: rgba(245, 158, 11, 0.14);
		border: 1px solid rgba(245, 158, 11, 0.45);
		color: #fde68a;
	}

	.selected-box {
		margin-top: 2px;
		padding: 9px 10px;
		border-radius: 9px;
		background: rgba(56, 189, 248, 0.08);
		border: 1px solid rgba(56, 189, 248, 0.35);
		display: flex;
		flex-direction: column;
		gap: 8px;
	}

	.tag {
		color: var(--accent-cyan);
		font-size: 10px;
	}

	.field-row {
		display: flex;
		flex-direction: column;
		gap: 3px;
		font-size: 11px;
		color: var(--text-secondary);
	}

	.sit-check {
		display: flex;
		align-items: center;
		gap: 6px;
		font-size: 11px;
		color: #a7f3d0;
		cursor: pointer;
	}

	.delete-btn {
		padding: 6px;
		border-radius: 7px;
		background: rgba(239, 68, 68, 0.16);
		border: 1px solid rgba(239, 68, 68, 0.45);
		color: #fecaca;
		font-size: 11px;
		font-weight: 600;
	}

	.delete-btn:hover {
		background: rgba(239, 68, 68, 0.28);
	}
</style>
