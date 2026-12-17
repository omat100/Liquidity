<script lang="ts">
	import { fairStore } from '#lib/stores/fairStore.svelte.js';
	import { formatDimensions } from '#lib/utils/units.js';
</script>

<header class="topbar">
	<div class="brand-group">
		<div class="logo">
			<span class="logo-dot"></span>
			<span class="logo-text">MarketTwin</span>
			<span class="logo-sub">Crowd Safety Twin</span>
		</div>

		<button
			type="button"
			class="layout-btn"
			onclick={() => (fairStore.setupModalOpen = true)}
		>
			<span>Presets / Custom</span>
			<span class="mono dims">
				{formatDimensions(
					fairStore.activeLayout.widthM,
					fairStore.activeLayout.lengthM,
					fairStore.unit,
					0
				)}
			</span>
		</button>

		{#if fairStore.mode === 'simulate'}
			<select
				class="layout-select"
				value={fairStore.activeLayoutId}
				aria-label="Switch saved layout"
				onchange={(e) => fairStore.selectLayout((e.currentTarget as HTMLSelectElement).value)}
			>
				{#each fairStore.savedLayouts as item (item.id)}
					<option value={item.id}>{item.name}</option>
				{/each}
			</select>
		{/if}
	</div>

	<nav class="mode-switch" aria-label="Editor, Simulate or Game mode">
		<button
			type="button"
			class="mode-btn"
			class:active={fairStore.mode === 'edit'}
			onclick={() => fairStore.setMode('edit')}
		>
			Edit Layout
		</button>
		<button
			type="button"
			class="mode-btn"
			class:active={fairStore.mode === 'simulate'}
			onclick={() => fairStore.setMode('simulate')}
		>
			Simulate
		</button>
		<button type="button" class="mode-btn" onclick={() => fairStore.setMode('game')}>Game</button>
	</nav>

	<div class="actions">
		<div
			class="backend-status-pill {fairStore.simState.backendConnected ? 'connected' : 'disconnected'}"
			title={fairStore.simState.executionDetail}
			role="status"
			aria-live="polite"
		>
			<span class="status-dot"></span>
			<span>
				{#if fairStore.simState.backendConnected}
					Backend Connected ({fairStore.simState.executionEnvironment === 'aws' ? 'AWS' : 'Local'})
				{:else}
					Backend Not Connected
				{/if}
			</span>
		</div>

		{#if fairStore.ultraLargeWarnings.length > 0}
			<span class="pill pill-amber">
				⚠ {fairStore.ultraLargeWarnings.length} ultraLarge warning
			</span>
		{/if}

		<div class="unit-toggle" role="group" aria-label="Unit toggle">
			<button
				type="button"
				class:active={fairStore.unit === 'm'}
				onclick={() => (fairStore.unit = 'm')}
			>
				m
			</button>
			<button
				type="button"
				class:active={fairStore.unit === 'ft'}
				onclick={() => (fairStore.unit = 'ft')}
			>
				ft
			</button>
		</div>
	</div>
</header>

<style>
	.topbar {
		height: var(--topbar-h);
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		padding: 0 14px;
		background: rgba(8, 13, 24, 0.96);
		border-bottom: 1px solid var(--border);
		z-index: 30;
		flex-shrink: 0;
	}

	.brand-group {
		display: flex;
		align-items: center;
		gap: 10px;
		min-width: 0;
	}

	.logo {
		display: flex;
		align-items: center;
		gap: 8px;
		font-weight: 700;
		font-size: 15px;
		letter-spacing: -0.02em;
	}

	.logo-sub {
		font-size: 10px;
		font-weight: 600;
		color: var(--accent-cyan);
		background: rgba(56, 189, 248, 0.12);
		border: 1px solid rgba(56, 189, 248, 0.3);
		padding: 2px 7px;
		border-radius: 999px;
	}

	.logo-dot {
		width: 10px;
		height: 10px;
		border-radius: 50%;
		background: linear-gradient(135deg, #fbbf24, #f97316);
		box-shadow: 0 0 12px rgba(249, 115, 22, 0.8);
	}

	.layout-btn {
		display: flex;
		align-items: center;
		gap: 8px;
		background: var(--bg-card);
		border: 1px solid var(--border-strong);
		border-radius: 8px;
		padding: 5px 10px;
		font-size: 12px;
		font-weight: 600;
	}

	.layout-btn:hover {
		border-color: var(--accent-cyan);
	}

	.dims {
		font-size: 11px;
		color: var(--accent-cyan);
	}

	.layout-select {
		background: var(--bg-card);
		border: 1px solid var(--border-strong);
		border-radius: 8px;
		padding: 6px 10px;
		font-size: 12px;
		font-weight: 500;
		max-width: 220px;
		outline: none;
	}

	.mode-switch {
		display: flex;
		background: var(--bg-card);
		padding: 3px;
		border-radius: 9px;
		border: 1px solid var(--border);
	}

	.mode-btn {
		padding: 5px 14px;
		border-radius: 6px;
		font-size: 12px;
		font-weight: 600;
		color: var(--text-secondary);
		transition: all 0.15s ease;
	}

	.mode-btn:hover {
		color: var(--text-primary);
	}

	.mode-btn.active {
		background: var(--bg-elevated);
		color: #fff;
		box-shadow: inset 0 0 0 1px rgba(148, 163, 184, 0.28);
	}

	.actions {
		display: flex;
		align-items: center;
		gap: 8px;
	}

	.backend-status-pill {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		padding: 4px 10px;
		border-radius: 999px;
		font-size: 11px;
		font-weight: 700;
		border: 1px solid var(--border);
		white-space: nowrap;
	}

	.backend-status-pill.connected {
		background: rgba(16, 185, 129, 0.14);
		border-color: rgba(16, 185, 129, 0.45);
		color: #34d399;
	}

	.backend-status-pill.disconnected {
		background: rgba(239, 68, 68, 0.14);
		border-color: rgba(239, 68, 68, 0.45);
		color: #f87171;
	}

	.status-dot {
		width: 7px;
		height: 7px;
		border-radius: 50%;
		background: currentColor;
		box-shadow: 0 0 8px currentColor;
	}

	.unit-toggle {
		display: flex;
		background: var(--bg-card);
		border: 1px solid var(--border);
		border-radius: 8px;
		padding: 2px;
	}

	.unit-toggle button {
		padding: 4px 10px;
		border-radius: 6px;
		font-size: 11px;
		font-weight: 700;
		color: var(--text-secondary);
	}

	.unit-toggle button.active {
		background: var(--bg-elevated);
		color: #fff;
	}
</style>
