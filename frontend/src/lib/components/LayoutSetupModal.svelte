<script lang="ts">
	import { CUSTOM_DEFAULT_SIZES, FAIR_PRESETS } from '#lib/data/fairPresets.js';
	import { fairStore } from '#lib/stores/fairStore.svelte.js';
	import type { DistanceUnit } from '#lib/types/fair.js';
	import { formatDimensions, metersToUnit, unitToMeters } from '#lib/utils/units.js';

	let tab = $state<'presets' | 'custom'>('presets');
	let customName = $state('Custom Winter Fair');
	let customWidthInput = $state(40);
	let customLengthInput = $state(25);
	let selectedDefaultId = $state<string | null>('standard-rect');

	function switchInputUnit(nextUnit: DistanceUnit) {
		if (nextUnit === fairStore.unit) return;
		const wM = unitToMeters(customWidthInput, fairStore.unit);
		const lM = unitToMeters(customLengthInput, fairStore.unit);
		fairStore.unit = nextUnit;
		customWidthInput = Number(metersToUnit(wM, nextUnit).toFixed(1));
		customLengthInput = Number(metersToUnit(lM, nextUnit).toFixed(1));
	}

	function pickDefaultSize(optId: string) {
		const opt = CUSTOM_DEFAULT_SIZES.find((o) => o.id === optId);
		if (!opt) return;
		selectedDefaultId = opt.id;
		customWidthInput = Number(metersToUnit(opt.widthM, fairStore.unit).toFixed(1));
		customLengthInput = Number(metersToUnit(opt.lengthM, fairStore.unit).toFixed(1));
	}

	function handleCreateCustom(e: SubmitEvent) {
		e.preventDefault();
		const widthM = unitToMeters(customWidthInput, fairStore.unit);
		const lengthM = unitToMeters(customLengthInput, fairStore.unit);
		if (!Number.isFinite(widthM) || !Number.isFinite(lengthM) || widthM < 10 || lengthM < 10) {
			fairStore.notify('Please enter dimensions of at least 10 m × 10 m (33 ft × 33 ft).');
			return;
		}
		fairStore.createCustomLayout(customName, widthM, lengthM);
	}
</script>

<div class="modal-backdrop" role="dialog" aria-modal="true" aria-label="Choose or create fair layout">
	<div class="modal-card">
		<div class="modal-header">
			<div>
				<h1>Winter Fair Layout Setup</h1>
				<p>Choose an example fairground or configure a custom layout before opening the editor.</p>
			</div>

			<div class="header-actions">
				<div class="unit-toggle" role="group" aria-label="Display unit">
					<button
						type="button"
						class:active={fairStore.unit === 'm'}
						onclick={() => switchInputUnit('m')}
					>
						Meters (m)
					</button>
					<button
						type="button"
						class:active={fairStore.unit === 'ft'}
						onclick={() => switchInputUnit('ft')}
					>
						Feet (ft)
					</button>
				</div>

				{#if fairStore.savedLayouts.length > 0}
					<button
						type="button"
						class="close-btn"
						onclick={() => (fairStore.setupModalOpen = false)}
					>
						Close
					</button>
				{/if}
			</div>
		</div>

		<div class="mode-tabs">
			<button
				type="button"
				class="tab-btn"
				class:active={tab === 'presets'}
				onclick={() => (tab = 'presets')}
			>
				Example Presets
			</button>
			<button
				type="button"
				class="tab-btn"
				class:active={tab === 'custom'}
				onclick={() => (tab = 'custom')}
			>
				+ Custom Layout
			</button>
		</div>

		{#if tab === 'presets'}
			<div class="preset-grid">
				{#each FAIR_PRESETS as preset (preset.id)}
					{@const isSquare = Math.abs(preset.widthM - preset.lengthM) < 0.1}
					<button
						type="button"
						class="preset-card"
						onclick={() => fairStore.openPresetInEditor(preset.id)}
					>
						<div class="preset-top">
							<span class="pill {isSquare ? 'pill-info' : 'pill-amber'}">
								{isSquare ? 'Square' : 'Rectangular'}
							</span>
							<span class="mono dims">
								{formatDimensions(preset.widthM, preset.lengthM, fairStore.unit, 0)}
							</span>
						</div>
						<strong>{preset.name}</strong>
						<p>{preset.description}</p>
						<div class="preset-meta mono">
							{preset.buildings.length} buildings · {preset.paths.length} paths
						</div>
					</button>
				{/each}

				<button
					type="button"
					class="preset-card custom-entry"
					onclick={() => (tab = 'custom')}
				>
					<div class="preset-top">
						<span class="pill pill-safe">New</span>
					</div>
					<strong>Custom Layout</strong>
					<p>Enter exact width × length ({fairStore.unit}) or pick a starter footprint.</p>
					<div class="preset-meta">Configure dimensions →</div>
				</button>
			</div>
		{:else}
			<form class="custom-form" onsubmit={handleCreateCustom}>
				<label class="field">
					<span>Layout Name</span>
					<input type="text" bind:value={customName} placeholder="e.g., North Plaza Fair" />
				</label>

				<div class="field">
					<span>Pick a Default Size</span>
					<div class="default-grid">
						{#each CUSTOM_DEFAULT_SIZES as opt (opt.id)}
							<button
								type="button"
								class="default-chip"
								class:active={selectedDefaultId === opt.id}
								onclick={() => pickDefaultSize(opt.id)}
							>
								<strong>{opt.label}</strong>
								<span class="mono">
									{formatDimensions(opt.widthM, opt.lengthM, fairStore.unit, 0)} · {opt.shape}
								</span>
							</button>
						{/each}
					</div>
				</div>

				<div class="dim-inputs">
					<label class="field">
						<span>Width ({fairStore.unit})</span>
						<input
							type="number"
							min="10"
							max="500"
							step="0.5"
							bind:value={customWidthInput}
							oninput={() => (selectedDefaultId = null)}
						/>
					</label>
					<span class="times">×</span>
					<label class="field">
						<span>Length ({fairStore.unit})</span>
						<input
							type="number"
							min="10"
							max="500"
							step="0.5"
							bind:value={customLengthInput}
							oninput={() => (selectedDefaultId = null)}
						/>
					</label>
				</div>

				<div class="form-footer">
					<span class="mono stored-note">
						Stored internally as {unitToMeters(customWidthInput, fairStore.unit).toFixed(1)} m ×
						{unitToMeters(customLengthInput, fairStore.unit).toFixed(1)} m
					</span>
					<div class="footer-btns">
						<button
							type="button"
							class="btn-cancel"
							onclick={() => (fairStore.setupModalOpen = false)}
						>
							Cancel
						</button>
						<button type="submit" class="btn-create">Open in Editor</button>
					</div>
				</div>
			</form>
		{/if}
	</div>
</div>

<style>
	.modal-backdrop {
		position: fixed;
		inset: 0;
		background: rgba(5, 9, 18, 0.82);
		backdrop-filter: blur(8px);
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 20px;
		z-index: 60;
	}

	.modal-card {
		width: min(760px, 100%);
		max-height: 90vh;
		overflow-y: auto;
		background: #0c1322;
		border: 1px solid var(--border-strong);
		border-radius: 16px;
		padding: 20px 22px;
		box-shadow: 0 24px 64px rgba(0, 0, 0, 0.65);
		display: flex;
		flex-direction: column;
		gap: 14px;
	}

	.modal-header {
		display: flex;
		justify-content: space-between;
		align-items: flex-start;
		gap: 12px;
		flex-wrap: wrap;
	}

	.modal-header h1 {
		margin: 0;
		font-size: 19px;
		letter-spacing: -0.02em;
	}

	.modal-header p {
		margin: 4px 0 0;
		font-size: 12px;
		color: var(--text-secondary);
	}

	.header-actions {
		display: flex;
		align-items: center;
		gap: 8px;
	}

	.unit-toggle {
		display: flex;
		background: var(--bg-card);
		border: 1px solid var(--border);
		border-radius: 8px;
		padding: 2px;
	}

	.unit-toggle button {
		padding: 5px 10px;
		border-radius: 6px;
		font-size: 11px;
		font-weight: 600;
		color: var(--text-secondary);
	}

	.unit-toggle button.active {
		background: var(--bg-elevated);
		color: #fff;
	}

	.mode-tabs {
		display: flex;
		gap: 8px;
		border-bottom: 1px solid var(--border);
		padding-bottom: 10px;
	}

	.tab-btn {
		padding: 7px 14px;
		border-radius: 8px;
		font-size: 12px;
		font-weight: 600;
		color: var(--text-secondary);
		background: var(--bg-card);
		border: 1px solid var(--border);
	}

	.tab-btn.active {
		color: #fff;
		border-color: var(--accent-cyan);
		background: rgba(56, 189, 248, 0.14);
	}

	.preset-grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(215px, 1fr));
		gap: 10px;
	}

	.preset-card {
		text-align: left;
		background: var(--bg-card);
		border: 1px solid var(--border);
		border-radius: 11px;
		padding: 12px;
		display: flex;
		flex-direction: column;
		gap: 7px;
		transition: border-color 0.15s ease, transform 0.15s ease;
	}

	.preset-card:hover {
		border-color: var(--accent-cyan);
		transform: translateY(-1px);
	}

	.preset-card.custom-entry {
		border-style: dashed;
		border-color: rgba(16, 185, 129, 0.45);
		background: rgba(16, 185, 129, 0.06);
	}

	.preset-top {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 6px;
	}

	.dims {
		font-size: 11px;
		font-weight: 700;
		color: var(--text-primary);
	}

	.preset-card strong {
		font-size: 13px;
	}

	.preset-card p {
		margin: 0;
		font-size: 11px;
		color: var(--text-secondary);
		line-height: 1.4;
		flex: 1;
	}

	.preset-meta {
		font-size: 10px;
		color: var(--text-muted);
	}

	.custom-form {
		display: flex;
		flex-direction: column;
		gap: 12px;
	}

	.field {
		display: flex;
		flex-direction: column;
		gap: 5px;
		font-size: 11px;
		color: var(--text-secondary);
	}

	.field input {
		background: var(--bg-card);
		border: 1px solid var(--border-strong);
		border-radius: 8px;
		padding: 8px 10px;
		font-size: 13px;
		outline: none;
	}

	.default-grid {
		display: grid;
		grid-template-columns: repeat(2, 1fr);
		gap: 8px;
	}

	.default-chip {
		text-align: left;
		padding: 9px 11px;
		border-radius: 9px;
		background: var(--bg-card);
		border: 1px solid var(--border);
		display: flex;
		flex-direction: column;
		gap: 3px;
	}

	.default-chip.active {
		border-color: var(--accent-cyan);
		background: rgba(56, 189, 248, 0.14);
	}

	.default-chip strong {
		font-size: 12px;
	}

	.default-chip span {
		font-size: 10px;
		color: var(--text-secondary);
	}

	.dim-inputs {
		display: flex;
		align-items: flex-end;
		gap: 10px;
	}

	.dim-inputs .field {
		flex: 1;
	}

	.times {
		padding-bottom: 10px;
		font-size: 14px;
		color: var(--text-muted);
	}

	.form-footer {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 10px;
		flex-wrap: wrap;
		margin-top: 4px;
	}

	.stored-note {
		font-size: 11px;
		color: var(--text-muted);
	}

	.footer-btns {
		display: flex;
		gap: 8px;
	}

	.btn-cancel,
	.close-btn {
		padding: 7px 12px;
		border-radius: 8px;
		font-size: 12px;
		font-weight: 600;
		background: var(--bg-card);
		border: 1px solid var(--border);
		color: var(--text-secondary);
	}

	.btn-create {
		padding: 8px 16px;
		border-radius: 8px;
		font-size: 12px;
		font-weight: 700;
		background: linear-gradient(135deg, #f59e0b, #ea580c);
		color: #fff;
	}
</style>
