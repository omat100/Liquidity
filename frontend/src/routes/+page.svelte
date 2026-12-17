<script lang="ts">
	import { onMount } from 'svelte';
	import { copilotApi, hasRemoteApi, runStressTestApi, validateLayoutApi } from '#lib/api/client.js';
	import DiffViewer3D from '#lib/components/DiffViewer3D.svelte';
	import Editor2D from '#lib/components/Editor2D.svelte';
	import RightRail from '#lib/components/RightRail.svelte';
	import TopBar from '#lib/components/TopBar.svelte';
	import Viewer3D from '#lib/components/Viewer3D.svelte';
	import { PRESETS, getPresetById, getSafeFixLayout } from '#lib/data/presets.js';
	import { validateLayoutLocal } from '#lib/sim/cedarLocal.js';
	import { computeFastHeatmap, runLocalSimulation } from '#lib/sim/localSim.js';
	import type {
		AppMode,
		CopilotMessage,
		CopilotResponse,
		Obstacle,
		RunKpis,
		SimRunResult,
		ValidationResult,
		VenueLayout,
		WeatherType
	} from '#lib/types/markettwin.js';

	let selectedPresetId = $state(PRESETS[0].id);
	let layout = $state<VenueLayout>(getPresetById(PRESETS[0].id));
	let mode = $state<AppMode>('replay');
	let railOpen = $state(true);
	let showWelcomeOverlay = $state(true);
	let selectedId = $state<string | null>(null);

	// Simulation & replay state
	let initialRun = runLocalSimulation(getPresetById(PRESETS[0].id), { fast: false });
	let currentRun = $state<SimRunResult>(initialRun);
	let beforeRun = $state<SimRunResult>(initialRun);
	let afterRun = $state<SimRunResult>(initialRun);
	let liveHeatmap = $state<Float32Array>(initialRun.heatmap);
	let validation = $state<ValidationResult>(validateLayoutLocal(getPresetById(PRESETS[0].id)));
	let liveKpis = $state<RunKpis>(initialRun.kpis);

	// Progress & Copilot
	let isRunning = $state(false);
	let progressPct = $state(0);
	let progressLabel = $state('');
	let copilotBusy = $state(false);
	let copilotHistory = $state<CopilotMessage[]>([]);
	let toast = $state<string | null>(null);

	// Playback state
	let isPlaying = $state(true);
	let showHeatmap3D = $state(true);
	let playheadSec = $state(0);

	const maxDurationSec = $derived.by(() => {
		const dur = (r: SimRunResult) => Math.max(10, (r.replay.numFrames - 1) * r.replay.dtSec);
		return mode === 'diff'
			? Math.max(dur(beforeRun), dur(afterRun))
			: dur(currentRun);
	});

	let heatTimer: ReturnType<typeof setTimeout> | null = null;

	function showToast(text: string) {
		toast = text;
		setTimeout(() => {
			if (toast === text) toast = null;
		}, 3200);
	}

	function scheduleLivePreview(next: VenueLayout) {
		validation = validateLayoutLocal(next);
		if (heatTimer) clearTimeout(heatTimer);
		heatTimer = setTimeout(() => {
			const fast = computeFastHeatmap(next);
			liveHeatmap = fast.heatmap;
			liveKpis = {
				...liveKpis,
				p95EgressSec: fast.p95EgressSec,
				peakDensity: fast.peakDensity,
				crushSeconds: fast.crushSeconds,
				hotspot: fast.hotspot,
				mode: 'local'
			};
			void validateLayoutApi(next).then((res) => (validation = res));
		}, 90);
	}

	function handleLayoutChange(next: VenueLayout) {
		layout = next;
		scheduleLivePreview(next);
	}

	function handleSelectPreset(id: string) {
		selectedPresetId = id;
		const fresh = getPresetById(id);
		layout = fresh;
		selectedId = null;
		const sim = runLocalSimulation(fresh, { fast: false });
		currentRun = sim;
		beforeRun = sim;
		afterRun = sim;
		liveHeatmap = sim.heatmap;
		liveKpis = sim.kpis;
		validation = sim.validation;
		playheadSec = 0;
		copilotHistory = [];
	}

	function handleScenarioChange(patch: { crowdCount?: number; weather?: WeatherType }) {
		const next = structuredClone(layout);
		if (patch.crowdCount !== undefined) next.scenario.crowdCount = patch.crowdCount;
		if (patch.weather !== undefined) next.scenario.weather = patch.weather;
		handleLayoutChange(next);
	}

	function handleToggleExit(exitId: string) {
		const next = structuredClone(layout);
		const set = new Set(next.scenario.closedExitIds);
		if (set.has(exitId)) set.delete(exitId);
		else set.add(exitId);
		next.scenario.closedExitIds = Array.from(set);
		handleLayoutChange(next);
	}

	function handleAddObstacle(type: Obstacle['type']) {
		const next = structuredClone(layout);
		const defaults = {
			stall: { w: 8, h: 4, label: 'New Stall' },
			heater_tent: { w: 5, h: 5, label: 'Heater Tent' },
			barricade: { w: 1.5, h: 8, label: 'Barricade' },
			stage: { w: 14, h: 6, label: 'Stage' }
		}[type];
		const id = `${type.slice(0, 2)}${Date.now().toString().slice(-3)}`;
		next.obstacles.push({
			id,
			type,
			x: Math.round(next.widthM / 2 - defaults.w / 2),
			y: Math.round(next.heightM / 2 - defaults.h / 2),
			...defaults
		});
		selectedId = id;
		handleLayoutChange(next);
	}

	function handleDeleteObstacle(id: string) {
		const next = structuredClone(layout);
		next.obstacles = next.obstacles.filter((o) => o.id !== id);
		if (selectedId === id) selectedId = null;
		handleLayoutChange(next);
	}

	async function handleRunStressTest() {
		showWelcomeOverlay = false;
		isRunning = true;
		progressPct = 4;
		progressLabel = 'Initializing…';
		try {
			const res = await runStressTestApi(layout, (pct, lbl) => {
				progressPct = pct;
				progressLabel = lbl;
			});
			currentRun = res;
			liveHeatmap = res.heatmap;
			liveKpis = res.kpis;
			validation = res.validation;
			playheadSec = 0;
			isPlaying = true;
			mode = 'replay';
			showToast(`Completed ${res.kpis.scenariosRun} scenarios · P95 ${res.kpis.p95EgressSec}s`);
		} catch (err) {
			showToast(err instanceof Error ? err.message : 'Stress test failed');
		} finally {
			isRunning = false;
		}
	}

	function handleLoadSampleDiff() {
		showWelcomeOverlay = false;
		const baseLayout = getPresetById(selectedPresetId);
		const fixedLayout = getSafeFixLayout(baseLayout);
		beforeRun = runLocalSimulation(baseLayout, { fast: false });
		afterRun = runLocalSimulation(fixedLayout, { fast: false });
		layout = fixedLayout;
		currentRun = afterRun;
		liveHeatmap = afterRun.heatmap;
		liveKpis = afterRun.kpis;
		validation = afterRun.validation;
		playheadSec = 0;
		isPlaying = true;
		mode = 'diff';
		showToast('Loaded synchronized Before / After 3D comparison');
	}

	async function handleCopilotSubmit(prompt: string) {
		copilotBusy = true;
		try {
			const response = await copilotApi(layout, prompt, liveKpis.hotspot, liveKpis);
			copilotHistory = [
				...copilotHistory,
				{
					id: `msg-${Date.now()}`,
					prompt,
					response,
					applied: false,
					timestamp: new Date().toISOString()
				}
			];
			if (!response.validation.allowed) {
				showToast('Cedar blocked unsafe AI layout edit');
			}
		} catch (err) {
			showToast(err instanceof Error ? err.message : 'Copilot request failed');
		} finally {
			copilotBusy = false;
		}
	}

	function handleApplyCandidate(msgId: string, resp: CopilotResponse) {
		beforeRun = runLocalSimulation(layout, { fast: false });
		const next = structuredClone(resp.candidateLayout);
		afterRun = runLocalSimulation(next, { fast: false });
		layout = next;
		currentRun = afterRun;
		liveHeatmap = afterRun.heatmap;
		liveKpis = afterRun.kpis;
		validation = afterRun.validation;
		copilotHistory = copilotHistory.map((m) => (m.id === msgId ? { ...m, applied: true } : m));
		playheadSec = 0;
		isPlaying = true;
		mode = 'diff';
		showToast('Applied Cedar-verified edit · Showing side-by-side 3D diff');
	}

	onMount(() => {
		let raf = 0;
		let last = performance.now();
		const tick = (now: number) => {
			raf = requestAnimationFrame(tick);
			const dt = Math.min(0.08, (now - last) / 1000);
			last = now;
			if (isPlaying && (mode === 'replay' || mode === 'diff')) {
				const speed = 2.5; // 2.5× sim speed for crisp visual pacing
				playheadSec = (playheadSec + dt * speed) % Math.max(1, maxDurationSec);
			}
		};
		raf = requestAnimationFrame(tick);
		return () => cancelAnimationFrame(raf);
	});
</script>

<div class="shell">
	<TopBar
		presets={PRESETS}
		{selectedPresetId}
		{mode}
		{isRunning}
		cedarAllowed={validation.allowed}
		{railOpen}
		onSelectPreset={handleSelectPreset}
		onModeChange={(m) => {
			showWelcomeOverlay = false;
			mode = m;
		}}
		onRunStressTest={handleRunStressTest}
		onLoadSampleDiff={handleLoadSampleDiff}
		onToggleRail={() => (railOpen = !railOpen)}
	/>

	<div class="workspace">
		<main class="stage">
			{#if mode === 'editor'}
				<Editor2D
					{layout}
					heatmap={liveHeatmap}
					violations={validation.violations}
					{selectedId}
					onLayoutChange={handleLayoutChange}
					onSelect={(id) => (selectedId = id)}
					onToggleExit={handleToggleExit}
					onAddObstacle={handleAddObstacle}
					onDeleteObstacle={handleDeleteObstacle}
				/>
			{:else if mode === 'diff'}
				<DiffViewer3D
					beforeLayout={beforeRun.layoutSnapshot}
					afterLayout={afterRun.layoutSnapshot}
					{beforeRun}
					{afterRun}
					{playheadSec}
					showHeatmap={showHeatmap3D}
				/>
			{:else}
				<Viewer3D
					layout={currentRun.layoutSnapshot}
					replay={currentRun.replay}
					heatmap={currentRun.heatmap}
					{playheadSec}
					showHeatmap={showHeatmap3D}
					label="{currentRun.layoutSnapshot.name} · {currentRun.kpis.p95EgressSec}s P95"
				/>
			{/if}

			<!-- Judge-first landing hero overlay -->
			{#if showWelcomeOverlay && mode === 'replay'}
				<div class="welcome-card">
					<span class="pill pill-amber">NYE Waterfront · 12:01 AM · Icy Rain</span>
					<h1>1,200 guests rushing three winter exits.</h1>
					<p>
						Test crowd crush points, run 400 parallel winter disruption scenarios, and enforce
						deterministic Cedar fire-safety rules on every AI fix.
					</p>
					<div class="welcome-actions">
						<button
							class="w-primary"
							onclick={() => {
								showWelcomeOverlay = false;
								mode = 'editor';
							}}
						>
							Open 2D Layout
						</button>
						<button class="w-secondary" onclick={handleLoadSampleDiff}>
							See Safe Fix (Compare)
						</button>
					</div>
				</div>
			{/if}

			<!-- Playback scrub bar (3D modes only) -->
			{#if mode === 'replay' || mode === 'diff'}
				<div class="playback-bar">
					<button class="play-btn" onclick={() => (isPlaying = !isPlaying)}>
						{isPlaying ? 'Pause' : 'Play'}
					</button>
					<span class="mono time">{Math.round(playheadSec)}s / {Math.round(maxDurationSec)}s</span>
					<input
						type="range"
						min="0"
						max={maxDurationSec}
						step="0.5"
						bind:value={playheadSec}
						aria-label="Replay time scrubber"
					/>
					<label class="hm-toggle">
						<input type="checkbox" bind:checked={showHeatmap3D} />
						<span>Heatmap</span>
					</label>
				</div>
			{/if}

			<!-- Progress overlay during stress test -->
			{#if isRunning}
				<div class="progress-overlay">
					<div class="progress-box">
						<strong>Running 400-Scenario Stress Test</strong>
						<p>{progressLabel}</p>
						<div class="pbar"><div class="pfill" style="width: {progressPct}%"></div></div>
					</div>
				</div>
			{/if}

			{#if toast}
				<div class="toast">{toast}</div>
			{/if}
		</main>

		{#if railOpen}
			<RightRail
				{layout}
				kpis={liveKpis}
				{validation}
				{copilotBusy}
				{copilotHistory}
				isRemoteApi={hasRemoteApi}
				onScenarioChange={handleScenarioChange}
				onToggleExit={handleToggleExit}
				onCopilotSubmit={handleCopilotSubmit}
				onApplyCandidate={handleApplyCandidate}
			/>
		{/if}
	</div>
</div>

<style>
	.shell {
		height: 100vh;
		display: flex;
		flex-direction: column;
		overflow: hidden;
	}

	.workspace {
		flex: 1;
		display: flex;
		min-height: 0;
	}

	.stage {
		position: relative;
		flex: 1;
		min-width: 0;
		min-height: 0;
	}

	.welcome-card {
		position: absolute;
		left: 20px;
		bottom: 70px;
		max-width: 400px;
		padding: 18px 20px;
		border-radius: 14px;
		background: rgba(9, 14, 27, 0.88);
		border: 1px solid var(--border-strong);
		backdrop-filter: blur(12px);
		box-shadow: 0 20px 50px rgba(0, 0, 0, 0.55);
		z-index: 15;
		display: flex;
		flex-direction: column;
		gap: 10px;
		align-items: flex-start;
	}

	.welcome-card h1 {
		margin: 0;
		font-size: 20px;
		line-height: 1.2;
		letter-spacing: -0.02em;
	}

	.welcome-card p {
		margin: 0;
		font-size: 12px;
		line-height: 1.5;
		color: var(--text-secondary);
	}

	.welcome-actions {
		display: flex;
		gap: 8px;
		margin-top: 2px;
	}

	.w-primary {
		background: linear-gradient(135deg, #f59e0b, #ea580c);
		color: #fff;
		font-weight: 700;
		font-size: 12px;
		padding: 8px 14px;
		border-radius: 8px;
	}

	.w-secondary {
		background: var(--bg-elevated);
		border: 1px solid var(--border-strong);
		color: #e2e8f0;
		font-weight: 600;
		font-size: 12px;
		padding: 8px 14px;
		border-radius: 8px;
	}

	.playback-bar {
		position: absolute;
		left: 50%;
		bottom: 14px;
		transform: translateX(-50%);
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 7px 14px;
		border-radius: 999px;
		background: rgba(9, 14, 27, 0.9);
		border: 1px solid var(--border-strong);
		backdrop-filter: blur(10px);
		width: min(560px, 90%);
		z-index: 12;
	}

	.play-btn {
		padding: 4px 12px;
		border-radius: 999px;
		background: var(--bg-elevated);
		border: 1px solid var(--border-strong);
		font-size: 11px;
		font-weight: 700;
		min-width: 56px;
	}

	.time {
		font-size: 11px;
		color: var(--text-secondary);
		white-space: nowrap;
	}

	.playback-bar input[type='range'] {
		flex: 1;
	}

	.hm-toggle {
		display: flex;
		align-items: center;
		gap: 4px;
		font-size: 11px;
		color: var(--text-secondary);
		cursor: pointer;
	}

	.progress-overlay {
		position: absolute;
		inset: 0;
		background: rgba(7, 12, 22, 0.72);
		display: flex;
		align-items: center;
		justify-content: center;
		z-index: 40;
		backdrop-filter: blur(4px);
	}

	.progress-box {
		width: 340px;
		background: var(--bg-panel);
		border: 1px solid var(--border-strong);
		border-radius: 12px;
		padding: 18px 20px;
		display: flex;
		flex-direction: column;
		gap: 8px;
	}

	.progress-box p {
		margin: 0;
		font-size: 12px;
		color: var(--text-secondary);
	}

	.pbar {
		height: 7px;
		border-radius: 4px;
		background: rgba(148, 163, 184, 0.18);
		overflow: hidden;
	}

	.pfill {
		height: 100%;
		background: linear-gradient(90deg, #f59e0b, #38bdf8);
		transition: width 0.2s ease;
	}

	.toast {
		position: absolute;
		top: 14px;
		left: 50%;
		transform: translateX(-50%);
		background: rgba(15, 23, 42, 0.96);
		border: 1px solid var(--accent-cyan);
		padding: 7px 14px;
		border-radius: 999px;
		font-size: 12px;
		font-weight: 600;
		z-index: 50;
		box-shadow: 0 10px 30px rgba(0, 0, 0, 0.5);
	}
</style>