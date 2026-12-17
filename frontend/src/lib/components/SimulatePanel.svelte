<script lang="ts">
	import { serializeLayoutForBackend, simulationAdapter } from '#lib/api/simAdapter.js';
	import { fairStore } from '#lib/stores/fairStore.svelte.js';
	import { formatDimensions } from '#lib/utils/units.js';

	let showPayload = $state(false);
	const backendUrl = simulationAdapter.getBaseUrl();

	const autoOpenCount = $derived(
		fairStore.activeLayout.openAreas.filter((oa) => oa.isAutoFilled).length
	);
	const manualOpenCount = $derived(
		fairStore.activeLayout.openAreas.filter((oa) => !oa.isAutoFilled).length
	);
	const serializedPreview = $derived(
		JSON.stringify(
			serializeLayoutForBackend(fairStore.activeLayout, fairStore.sizeDefaults),
			null,
			2
		)
	);
</script>

<aside class="sim-rail">
	<section class="panel-section">
		<div class="sec-head">
			<span>Saved Layouts</span>
			<span class="pill pill-info">{fairStore.savedLayouts.length} saved</span>
		</div>

		<label class="field-row">
			<span>Active Layout</span>
			<select
				class="layout-select"
				value={fairStore.activeLayoutId}
				aria-label="Select saved layout for simulation"
				onchange={(e) => fairStore.selectLayout((e.currentTarget as HTMLSelectElement).value)}
			>
				{#each fairStore.savedLayouts as item (item.id)}
					<option value={item.id}>
						{item.name} ({formatDimensions(item.widthM, item.lengthM, fairStore.unit, 0)})
					</option>
				{/each}
			</select>
		</label>

		<div class="meta-grid">
			<div class="meta-card">
				<span class="meta-lbl">Dimensions</span>
				<span class="meta-val mono">
					{formatDimensions(
						fairStore.activeLayout.widthM,
						fairStore.activeLayout.lengthM,
						fairStore.unit,
						1
					)}
				</span>
			</div>
			<div class="meta-card">
				<span class="meta-lbl">Buildings</span>
				<span class="meta-val mono">{fairStore.activeLayout.buildings.length}</span>
			</div>
			<div class="meta-card">
				<span class="meta-lbl">Paths (1D)</span>
				<span class="meta-val mono">{fairStore.activeLayout.paths.length}</span>
			</div>
			<div class="meta-card">
				<span class="meta-lbl">Open Areas (2D)</span>
				<span class="meta-val mono">
					{manualOpenCount} + {autoOpenCount} auto
				</span>
			</div>
		</div>
	</section>

	<section class="panel-section">
		<div class="sec-head">
			<span>Simulation Controls</span>
			<span
				class="pill {fairStore.simState.status === 'running'
					? 'pill-safe'
					: fairStore.simState.status === 'disconnected'
						? 'pill-amber'
						: 'pill-info'}"
			>
				{fairStore.simState.status}
			</span>
		</div>

		<div class="ctrl-row">
			<button
				type="button"
				class="btn-start"
				disabled={fairStore.simState.status === 'running'}
				onclick={() => fairStore.startSimulation()}
			>
				Start
			</button>
			<button
				type="button"
				class="btn-ctrl"
				disabled={fairStore.simState.status !== 'running'}
				onclick={() => fairStore.pauseSimulation()}
			>
				Pause
			</button>
			<button
				type="button"
				class="btn-ctrl"
				onclick={() => fairStore.resetSimulation()}
			>
				Reset
			</button>
		</div>

		<div class="adapter-status">
			<div class="exec-row">
				<span class="exec-lbl">Execution</span>
				{#if fairStore.simState.executionEnvironment === 'aws'}
					<span class="pill pill-info">AWS Cloud</span>
				{:else if fairStore.simState.executionEnvironment === 'local'}
					<span class="pill pill-safe">Local Computer</span>
				{:else}
					<span class="pill pill-amber">Offline</span>
				{/if}
			</div>
			<p class="exec-detail">
				{#if fairStore.simState.executionEnvironment === 'aws'}
					Simulation performed through <strong>AWS</strong>.
				{:else if fairStore.simState.executionEnvironment === 'local'}
					Simulation performed <strong>locally on your computer</strong>.
				{:else}
					Backend endpoint: <span class="mono">{backendUrl}</span>
				{/if}
			</p>
			<p>{fairStore.simState.message}</p>
			<div class="tick-row mono">
				<span>Agents: {fairStore.simState.agents.length}</span>
				<span>Tick: {fairStore.simState.tick}</span>
			</div>
		</div>

		{#if fairStore.ultraLargeWarnings.length > 0}
			<div class="warning-box">
				<div class="warn-title">⚠ Layout Warnings ({fairStore.ultraLargeWarnings.length})</div>
				{#each fairStore.ultraLargeWarnings as w (w.buildingId)}
					<div class="warn-item">{w.message}</div>
				{/each}
			</div>
		{/if}
	</section>

	<section class="panel-section payload-sec">
		<div class="sec-head">
			<span>Backend Adapter Payload</span>
			<button type="button" class="toggle-btn" onclick={() => (showPayload = !showPayload)}>
				{showPayload ? 'Hide JSON' : 'Inspect JSON'}
			</button>
		</div>

		<p class="sub-note">
			Layout, size definitions, bidirectional Paths, and auto-filled Open Areas are serialized for the backend simulation service.
		</p>

		{#if showPayload}
			<pre class="json-box mono">{serializedPreview}</pre>
		{/if}
	</section>
</aside>

<style>
	.sim-rail {
		width: 320px;
		flex-shrink: 0;
		background: var(--bg-panel);
		border-left: 1px solid var(--border);
		display: flex;
		flex-direction: column;
		overflow-y: auto;
	}

	.panel-section {
		padding: 12px 14px;
		border-bottom: 1px solid var(--border);
		display: flex;
		flex-direction: column;
		gap: 9px;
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

	.field-row {
		display: flex;
		flex-direction: column;
		gap: 4px;
		font-size: 11px;
		color: var(--text-secondary);
	}

	.layout-select {
		background: var(--bg-card);
		border: 1px solid var(--border-strong);
		border-radius: 8px;
		padding: 7px 9px;
		font-size: 12px;
		font-weight: 600;
		outline: none;
	}

	.meta-grid {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 7px;
	}

	.meta-card {
		background: var(--bg-card);
		border: 1px solid var(--border);
		border-radius: 8px;
		padding: 7px 9px;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}

	.meta-lbl {
		font-size: 10px;
		color: var(--text-muted);
	}

	.meta-val {
		font-size: 12px;
		font-weight: 700;
	}

	.ctrl-row {
		display: grid;
		grid-template-columns: 1fr 1fr 1fr;
		gap: 6px;
	}

	.btn-start {
		padding: 8px 10px;
		border-radius: 8px;
		font-weight: 700;
		font-size: 12px;
		background: linear-gradient(135deg, #10b981, #059669);
		color: #fff;
	}

	.btn-ctrl {
		padding: 8px 10px;
		border-radius: 8px;
		font-weight: 600;
		font-size: 12px;
		background: var(--bg-elevated);
		border: 1px solid var(--border-strong);
		color: var(--text-primary);
	}

	.adapter-status {
		padding: 8px 10px;
		border-radius: 8px;
		background: var(--bg-card);
		border: 1px solid var(--border);
		display: flex;
		flex-direction: column;
		gap: 6px;
	}

	.adapter-status p {
		margin: 0;
		font-size: 11px;
		line-height: 1.4;
		color: var(--text-secondary);
	}

	.exec-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
	}

	.exec-lbl {
		font-size: 10px;
		font-weight: 700;
		text-transform: uppercase;
		letter-spacing: 0.04em;
		color: var(--text-muted);
	}

	.exec-detail {
		color: var(--text-primary) !important;
	}

	.tick-row {
		display: flex;
		justify-content: space-between;
		font-size: 10px;
		color: var(--text-muted);
	}

	.warning-box {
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
	}

	.payload-sec {
		border-bottom: none;
		flex: 1;
		min-height: 0;
	}

	.toggle-btn {
		font-size: 10px;
		font-weight: 600;
		color: var(--accent-cyan);
		padding: 2px 7px;
		border-radius: 5px;
		border: 1px solid rgba(56, 189, 248, 0.35);
	}

	.sub-note {
		margin: 0;
		font-size: 10px;
		color: var(--text-muted);
		line-height: 1.4;
	}

	.json-box {
		margin: 0;
		padding: 8px;
		border-radius: 8px;
		background: #040812;
		border: 1px solid var(--border);
		font-size: 10px;
		line-height: 1.4;
		max-height: 260px;
		overflow: auto;
		color: #93c5fd;
	}
</style>
