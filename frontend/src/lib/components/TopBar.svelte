<script lang="ts">
	import type { AppMode, VenueLayout } from '#lib/types/markettwin.js';

	interface Props {
		presets: VenueLayout[];
		selectedPresetId: string;
		mode: AppMode;
		isRunning: boolean;
		cedarAllowed: boolean;
		railOpen: boolean;
		onSelectPreset: (id: string) => void;
		onModeChange: (mode: AppMode) => void;
		onRunStressTest: () => void;
		onLoadSampleDiff: () => void;
		onToggleRail: () => void;
	}

	let {
		presets,
		selectedPresetId,
		mode,
		isRunning,
		cedarAllowed,
		railOpen,
		onSelectPreset,
		onModeChange,
		onRunStressTest,
		onLoadSampleDiff,
		onToggleRail
	}: Props = $props();
</script>

<header class="topbar">
	<div class="brand-group">
		<div class="logo">
			<span class="logo-dot"></span>
			<span class="logo-text">MarketTwin</span>
		</div>

		<select
			class="preset-select"
			value={selectedPresetId}
			aria-label="Select winter market preset"
			onchange={(e) => onSelectPreset((e.currentTarget as HTMLSelectElement).value)}
		>
			{#each presets as p}
				<option value={p.id}>{p.name}</option>
			{/each}
		</select>
	</div>

	<nav class="mode-switch" aria-label="View mode">
		<button
			class="mode-btn"
			class:active={mode === 'replay'}
			onclick={() => onModeChange('replay')}
		>
			3D Replay
		</button>
		<button
			class="mode-btn"
			class:active={mode === 'editor'}
			onclick={() => onModeChange('editor')}
		>
			2D Design
		</button>
		<button
			class="mode-btn"
			class:active={mode === 'diff'}
			onclick={() => onModeChange('diff')}
		>
			Before / After Diff
		</button>
	</nav>

	<div class="actions">
		<span class="pill {cedarAllowed ? 'pill-safe' : 'pill-danger'} cedar-pill">
			{cedarAllowed ? 'Cedar OK' : 'Cedar Alert'}
		</span>

		<button class="btn-secondary" onclick={onLoadSampleDiff} disabled={isRunning}>
			See Safe Fix
		</button>

		<button class="btn-primary" onclick={onRunStressTest} disabled={isRunning}>
			{isRunning ? 'Simulating…' : 'Run 400-Scenario Test'}
		</button>

		<button
			class="btn-icon"
			title={railOpen ? 'Collapse inspector panel' : 'Open inspector panel'}
			onclick={onToggleRail}
		>
			{railOpen ? '⟩' : '⟨'}
		</button>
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
		gap: 12px;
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

	.logo-dot {
		width: 10px;
		height: 10px;
		border-radius: 50%;
		background: linear-gradient(135deg, #fbbf24, #f97316);
		box-shadow: 0 0 12px rgba(249, 115, 22, 0.8);
	}

	.preset-select {
		background: var(--bg-card);
		border: 1px solid var(--border-strong);
		border-radius: 8px;
		padding: 6px 10px;
		font-size: 12px;
		font-weight: 500;
		max-width: 240px;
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
		padding: 5px 12px;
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

	.btn-primary {
		background: linear-gradient(135deg, #f59e0b, #ea580c);
		color: #fff;
		font-weight: 600;
		font-size: 12px;
		padding: 7px 14px;
		border-radius: 8px;
		box-shadow: 0 2px 12px rgba(234, 88, 12, 0.35);
		transition: filter 0.15s ease;
		white-space: nowrap;
	}

	.btn-primary:hover:not(:disabled) {
		filter: brightness(1.08);
	}

	.btn-secondary {
		background: rgba(56, 189, 248, 0.12);
		border: 1px solid rgba(56, 189, 248, 0.38);
		color: #bae6fd;
		font-weight: 600;
		font-size: 12px;
		padding: 6px 12px;
		border-radius: 8px;
		white-space: nowrap;
	}

	.btn-secondary:hover:not(:disabled) {
		background: rgba(56, 189, 248, 0.2);
	}

	.btn-icon {
		width: 30px;
		height: 30px;
		border-radius: 7px;
		border: 1px solid var(--border);
		background: var(--bg-card);
		color: var(--text-secondary);
		font-size: 14px;
	}

	.btn-icon:hover {
		color: #fff;
		border-color: var(--border-strong);
	}

	@media (max-width: 1080px) {
		.cedar-pill {
			display: none;
		}
		.preset-select {
			max-width: 165px;
		}
	}
</style>