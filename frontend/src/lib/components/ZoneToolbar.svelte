<script lang="ts">
	import { fairStore } from '#lib/stores/fairStore.svelte.js';
	import type { EditTool } from '#lib/types/fair.js';

	const TOOLS: ReadonlyArray<{ id: EditTool; label: string; desc: string }> = [
		{ id: 'draw_path', label: 'Draw Path (1D ↔)', desc: 'Hold & drag strip (cannot overlap assets)' },
		{ id: 'draw_open_area', label: 'Draw Open Area (2D ✛)', desc: 'Hold & drag all-direction zone' },
		{ id: 'select', label: 'Select Zone', desc: 'Click an existing zone on floor to delete' }
	];
</script>

<section class="panel-section">
	<div class="sec-head">
		<span>Movement Zones</span>
		<span class="mono counts">
			{fairStore.activeLayout.paths.length} Path · {fairStore.activeLayout.openAreas.length} Open
		</span>
	</div>

	<div class="tool-grid">
		{#each TOOLS as tool (tool.id)}
			<button
				type="button"
				class="tool-btn"
				class:active={fairStore.editTool === tool.id}
				onclick={() => (fairStore.editTool = tool.id)}
			>
				<span class="tool-lbl">{tool.label}</span>
				<span class="tool-desc">{tool.desc}</span>
			</button>
		{/each}
	</div>

	<div class="zone-actions">
		{#if fairStore.selectedZoneId}
			<button
				type="button"
				class="btn-danger-sm"
				onclick={() => fairStore.selectedZoneId && fairStore.deleteZone(fairStore.selectedZoneId)}
			>
				Delete Selected Zone
			</button>
		{/if}

		{#if fairStore.activeLayout.paths.length > 0 || fairStore.activeLayout.openAreas.length > 0}
			<button
				type="button"
				class="btn-ghost-sm"
				onclick={() => fairStore.clearManualZones()}
			>
				Clear All Zones
			</button>
		{/if}
	</div>

	<p class="auto-note">
		Any unassigned walkable floor space automatically becomes <strong>Open Area</strong> when you leave Edit mode.
	</p>
</section>

<style>
	.panel-section {
		padding: 12px 14px;
		border-bottom: 1px solid var(--border);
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

	.counts {
		font-size: 10px;
		color: var(--text-muted);
		text-transform: none;
	}

	.tool-grid {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}

	.tool-btn {
		text-align: left;
		padding: 7px 9px;
		border-radius: 8px;
		background: var(--bg-card);
		border: 1px solid var(--border);
		display: flex;
		flex-direction: column;
		gap: 2px;
	}

	.tool-btn:hover {
		border-color: var(--border-strong);
	}

	.tool-btn.active {
		background: rgba(56, 189, 248, 0.14);
		border-color: var(--accent-cyan);
	}

	.tool-lbl {
		font-weight: 700;
		font-size: 12px;
		color: var(--text-primary);
	}

	.tool-desc {
		font-size: 10px;
		color: var(--text-secondary);
	}

	.zone-actions {
		display: flex;
		gap: 6px;
		flex-wrap: wrap;
	}

	.btn-danger-sm {
		padding: 5px 9px;
		border-radius: 6px;
		font-size: 11px;
		font-weight: 600;
		background: rgba(239, 68, 68, 0.15);
		border: 1px solid rgba(239, 68, 68, 0.4);
		color: #fecaca;
	}

	.btn-ghost-sm {
		padding: 5px 9px;
		border-radius: 6px;
		font-size: 11px;
		font-weight: 600;
		background: var(--bg-elevated);
		border: 1px solid var(--border);
		color: var(--text-secondary);
	}

	.auto-note {
		margin: 0;
		font-size: 10px;
		line-height: 1.4;
		color: var(--text-muted);
	}
</style>
