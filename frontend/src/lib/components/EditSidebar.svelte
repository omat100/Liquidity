<script lang="ts">
	import BuildingPalette from '#lib/components/BuildingPalette.svelte';
	import SizeEditorPanel from '#lib/components/SizeEditorPanel.svelte';
	import ZoneToolbar from '#lib/components/ZoneToolbar.svelte';
	import { fairStore } from '#lib/stores/fairStore.svelte.js';
	import type { Size } from '#lib/types/fair.js';
	import { SIZE_OPTIONS, formatDimensions, getBuildingFootprint, isUltraLargeDisallowed } from '#lib/utils/units.js';
	import { getGameItem } from '#lib/data/gameCatalog.js';

	const dialogTitle = $derived(
		fairStore.activeEditDialog === 'add_stall'
			? 'Add Stall & Assets'
			: fairStore.activeEditDialog === 'add_path_area'
				? 'Add Path / Open Area'
				: fairStore.activeEditDialog === 'edit_asset_setting'
					? 'Edit Asset Setting'
					: 'Organize Layout'
	);

	const showSideDialog = $derived(
		fairStore.activeEditDialog !== 'none' ||
			(fairStore.isOrganizingLayout && fairStore.selectedBuilding !== null)
	);
</script>

{#if showSideDialog}
	<div class="side-dialog" role="dialog" aria-label={dialogTitle}>
		<div class="dialog-head">
			<strong>{dialogTitle}</strong>
			{#if fairStore.activeEditDialog !== 'none'}
				<button
					type="button"
					class="dialog-close"
					aria-label="Close side dialogue"
					onclick={() => fairStore.closeEditDialog()}
				>
					✕
				</button>
			{/if}
		</div>

		<div class="dialog-body">
			{#if fairStore.activeEditDialog === 'add_stall'}
				<BuildingPalette />
			{:else if fairStore.activeEditDialog === 'add_path_area'}
				<ZoneToolbar />
			{:else if fairStore.activeEditDialog === 'edit_asset_setting'}
				<SizeEditorPanel />
			{/if}

			{#if (fairStore.isOrganizingLayout || fairStore.activeEditDialog === 'add_stall') && fairStore.selectedBuilding}
				{@const sel = fairStore.selectedBuilding}
				{@const selFp = getBuildingFootprint(sel, fairStore.sizeDefaults)}
				{@const catalogItem = sel.catalogKey ? getGameItem(sel.catalogKey) : null}
				{@const selWarn = isUltraLargeDisallowed(sel)}
				<div class="selected-box">
					<div class="sec-head">
						<span>Selected Asset</span>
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

					{#if !catalogItem || catalogItem.upgradable}
					<label class="field-row">
						<span>Size ({formatDimensions(selFp.widthM, selFp.depthM, fairStore.unit, 1)})</span>
						<select
							value={sel.size}
							onchange={(e) =>
								fairStore.updateBuildingProperties(sel.id, {
									size: (e.currentTarget as HTMLSelectElement).value as Size
								})}
						>
							{#each SIZE_OPTIONS.filter(opt => !catalogItem || opt.value !== 'ultraLarge') as opt}
								<option value={opt.value}>{opt.value}</option>
							{/each}
						</select>
					</label>
					{/if}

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
						Delete Asset
					</button>
				</div>
			{/if}
		</div>
	</div>
{/if}

<aside class="right-sidebar" aria-label="Layout editing controls">
	<button
		type="button"
		class="nav-btn"
		class:active={fairStore.activeEditDialog === 'add_stall'}
		onclick={() => fairStore.toggleEditDialog('add_stall')}
	>
		<span class="btn-title">Add Assets</span>
		<span class="btn-sub">Place rides, stalls, gates &amp; scenery</span>
	</button>

	{#if fairStore.isOrganizingLayout}
		<div class="edit-tx-group">
			<button
				type="button"
				class="nav-btn confirm-btn"
				onclick={() => fairStore.confirmOrganizeLayout()}
			>
				<span class="btn-title">Confirm Changes</span>
				<span class="btn-sub">Save layout arrangement</span>
			</button>
			<button
				type="button"
				class="nav-btn cancel-btn"
				onclick={() => fairStore.cancelOrganizeLayout()}
			>
				<span class="btn-title">Cancel Changes</span>
				<span class="btn-sub">Revert to previous layout</span>
			</button>
		</div>
	{:else}
		<button
			type="button"
			class="nav-btn"
			onclick={() => fairStore.beginOrganizeLayout()}
		>
			<span class="btn-title">Edit Layout</span>
			<span class="btn-sub">Organize &amp; move assets</span>
		</button>
	{/if}

	<button
		type="button"
		class="nav-btn"
		class:active={fairStore.activeEditDialog === 'add_path_area'}
		onclick={() => fairStore.toggleEditDialog('add_path_area')}
	>
		<span class="btn-title">Add Path/Area</span>
		<span class="btn-sub">Draw movement zones on floor</span>
	</button>

	<button
		type="button"
		class="nav-btn"
		class:active={fairStore.activeEditDialog === 'edit_asset_setting'}
		onclick={() => fairStore.toggleEditDialog('edit_asset_setting')}
	>
		<span class="btn-title">Edit Asset Setting</span>
		<span class="btn-sub">Configure S / M / L / XL sizes</span>
	</button>
</aside>

<style>
	.right-sidebar {
		width: 224px;
		flex-shrink: 0;
		background: var(--bg-panel);
		border-left: 1px solid var(--border);
		padding: 14px 12px;
		display: flex;
		flex-direction: column;
		gap: 10px;
		z-index: 20;
	}

	.nav-btn {
		width: 100%;
		text-align: left;
		padding: 12px 12px;
		border-radius: 10px;
		background: var(--bg-card);
		border: 1px solid var(--border-strong);
		display: flex;
		flex-direction: column;
		gap: 3px;
		transition: border-color 0.15s ease, background 0.15s ease;
	}

	.nav-btn:hover {
		border-color: var(--accent-cyan);
		background: var(--bg-elevated);
	}

	.nav-btn.active {
		border-color: var(--accent-cyan);
		background: rgba(56, 189, 248, 0.16);
		box-shadow: inset 0 0 0 1px rgba(56, 189, 248, 0.25);
	}

	.btn-title {
		font-size: 13px;
		font-weight: 700;
		color: var(--text-primary);
	}

	.btn-sub {
		font-size: 11px;
		color: var(--text-secondary);
	}

	.edit-tx-group {
		display: flex;
		flex-direction: column;
		gap: 8px;
		padding: 8px;
		border-radius: 11px;
		background: rgba(245, 158, 11, 0.08);
		border: 1px solid rgba(245, 158, 11, 0.38);
	}

	.confirm-btn {
		background: rgba(16, 185, 129, 0.18);
		border-color: rgba(16, 185, 129, 0.55);
	}

	.confirm-btn:hover {
		background: rgba(16, 185, 129, 0.28);
		border-color: #34d399;
	}

	.cancel-btn {
		background: rgba(239, 68, 68, 0.14);
		border-color: rgba(239, 68, 68, 0.45);
	}

	.cancel-btn:hover {
		background: rgba(239, 68, 68, 0.24);
		border-color: #f87171;
	}

	.side-dialog {
		position: absolute;
		top: 12px;
		right: 236px;
		width: 310px;
		max-height: calc(100vh - var(--topbar-h) - 24px);
		background: rgba(12, 19, 34, 0.96);
		border: 1px solid var(--border-strong);
		border-radius: 12px;
		box-shadow: 0 20px 50px rgba(0, 0, 0, 0.6);
		backdrop-filter: blur(12px);
		display: flex;
		flex-direction: column;
		overflow: hidden;
		z-index: 25;
	}

	.dialog-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 10px 14px;
		border-bottom: 1px solid var(--border);
		background: rgba(20, 30, 50, 0.75);
		font-size: 12px;
	}

	.dialog-close {
		width: 24px;
		height: 24px;
		border-radius: 6px;
		border: 1px solid var(--border);
		color: var(--text-secondary);
		font-size: 12px;
		display: inline-flex;
		align-items: center;
		justify-content: center;
	}

	.dialog-close:hover {
		color: #fff;
		border-color: var(--border-strong);
	}

	.dialog-body {
		overflow-y: auto;
	}

	.selected-box {
		margin: 12px 14px;
		padding: 9px 10px;
		border-radius: 9px;
		background: rgba(56, 189, 248, 0.08);
		border: 1px solid rgba(56, 189, 248, 0.35);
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

	.field-row select,
	.field-row input {
		background: rgba(8, 13, 24, 0.75);
		border: 1px solid var(--border-strong);
		border-radius: 6px;
		padding: 4px 7px;
		font-size: 11px;
		outline: none;
	}

	.sit-check {
		display: flex;
		align-items: center;
		gap: 6px;
		font-size: 11px;
		color: #a7f3d0;
		cursor: pointer;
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

	.delete-btn {
		padding: 6px;
		border-radius: 7px;
		background: rgba(239, 68, 68, 0.16);
		border: 1px solid rgba(239, 68, 68, 0.45);
		color: #fecaca;
		font-size: 11px;
		font-weight: 600;
	}
</style>
