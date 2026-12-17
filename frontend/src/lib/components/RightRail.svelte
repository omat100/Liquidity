<script lang="ts">
	import type {
		CopilotMessage,
		CopilotResponse,
		RunKpis,
		ValidationResult,
		VenueLayout,
		WeatherType
	} from '#lib/types/markettwin.js';

	interface Props {
		layout: VenueLayout;
		kpis: RunKpis;
		validation: ValidationResult;
		copilotBusy: boolean;
		copilotHistory: CopilotMessage[];
		isRemoteApi: boolean;
		onScenarioChange: (patch: { crowdCount?: number; weather?: WeatherType }) => void;
		onToggleExit: (exitId: string) => void;
		onCopilotSubmit: (prompt: string) => void;
		onApplyCandidate: (msgId: string, resp: CopilotResponse) => void;
	}

	let {
		layout,
		kpis,
		validation,
		copilotBusy,
		copilotHistory,
		isRemoteApi,
		onScenarioChange,
		onToggleExit,
		onCopilotSubmit,
		onApplyCandidate
	}: Props = $props();

	let promptText = $state('');

	function submit(text?: string) {
		const trimmed = (text ?? promptText).trim();
		if (!trimmed || copilotBusy) return;
		promptText = '';
		onCopilotSubmit(trimmed);
	}
</script>

<aside class="rail">
	<!-- 4 KPI Cards -->
	<section class="section">
		<div class="sec-head">
			<span>Safety Telemetry</span>
			<span class="pill {kpis.mode === 'aws' ? 'pill-info' : 'pill-amber'}">
				{kpis.mode === 'aws'
					? `AWS Cloud (${kpis.scenariosRun}×)`
					: `Local Computer (${kpis.scenariosRun} run)`}
			</span>
		</div>

		<div class="kpi-grid">
			<div class="kpi">
				<span class="kpi-lbl">P95 Egress</span>
				<span class="kpi-val mono">{kpis.p95EgressSec}s</span>
			</div>
			<div class="kpi">
				<span class="kpi-lbl">Peak Density</span>
				<span class="kpi-val mono" class:danger={kpis.peakDensity >= 4}>
					{kpis.peakDensity} <small>ppl/m²</small>
				</span>
			</div>
			<div class="kpi">
				<span class="kpi-lbl">Crush-Seconds</span>
				<span class="kpi-val mono" class:danger={kpis.crushSeconds > 30}>
					{kpis.crushSeconds}s
				</span>
			</div>
			<div class="kpi">
				<span class="kpi-lbl">Cedar Policy</span>
				<span class="kpi-status {validation.allowed ? 'safe' : 'bad'}">
					{validation.allowed ? 'Verified' : `${validation.violations.length} Blocked`}
				</span>
			</div>
		</div>

		{#if !validation.allowed}
			<div class="cedar-alert">
				{#each validation.violations as v}
					<div class="viol-item">
						<strong>{v.ruleId}</strong>
						<span>{v.message}</span>
					</div>
				{/each}
			</div>
		{/if}
	</section>

	<!-- Scenario Knobs -->
	<section class="section">
		<div class="sec-head"><span>Scenario Controls</span></div>

		<label class="ctrl-label">
			<span>Crowd Surge: <strong class="mono">{layout.scenario.crowdCount}</strong> guests</span>
			<input
				type="range"
				min="400"
				max="1800"
				step="50"
				value={layout.scenario.crowdCount}
				oninput={(e) =>
					onScenarioChange({
						crowdCount: parseInt((e.currentTarget as HTMLInputElement).value, 10)
					})}
			/>
		</label>

		<div class="weather-row">
			{#each [
				['dry_cold', 'Dry Cold'],
				['snow', 'Snow'],
				['icy_rain', 'Icy Rain']
			] as [val, lbl]}
				<button
					class="chip"
					class:active={layout.scenario.weather === val}
					onclick={() => onScenarioChange({ weather: val as WeatherType })}
				>
					{lbl}
				</button>
			{/each}
		</div>

		<div class="exit-list">
			{#each layout.exits as ex}
				{@const closed = layout.scenario.closedExitIds.includes(ex.id)}
				<button class="exit-chip" class:closed onclick={() => onToggleExit(ex.id)}>
					<span>
						{ex.id.toUpperCase()} · {ex.edge}
						{#if ex.isEmergency}<em>★</em>{/if}
					</span>
					<span class="state">{closed ? 'CLOSED' : 'OPEN'}</span>
				</button>
			{/each}
		</div>
	</section>

	<!-- AI Copilot + Cedar Guardrails -->
	<section class="section copilot-section">
		<div class="sec-head">
			<span>AI Safety Copilot</span>
			<span class="pill pill-info">{isRemoteApi ? 'Strands + Cedar' : 'Preview + Cedar'}</span>
		</div>

		<div class="quick-prompts">
			<button
				class="qp"
				onclick={() => submit('Close west emergency exit e3 to stop cold drafts')}
			>
				Test illegal closure
			</button>
			<button
				class="qp"
				onclick={() => submit('West pier iced over — rebalance stalls safely')}
			>
				Rebalance market
			</button>
		</div>

		<div class="chat-feed">
			{#if copilotHistory.length === 0}
				<p class="empty">
					Ask for a layout change—every AI edit is checked by Cedar safety rules before applying.
				</p>
			{/if}

			{#each copilotHistory as msg (msg.id)}
				<div class="msg">
					<div class="msg-user">{msg.prompt}</div>
					<div class="msg-bot">
						<p>{msg.response.assistantMessage}</p>
						<div class="badge-row">
							{#if msg.response.validation.allowed}
								<span class="pill pill-safe">Cedar Verified</span>
							{:else}
								<span class="pill pill-danger">Cedar Blocked</span>
							{/if}
							<span class="mono ops-count">{msg.response.patchOps.length} op(s)</span>
						</div>

						{#if !msg.response.validation.allowed}
							<div class="block-reason">
								{#each msg.response.validation.violations as v}
									<div>{v.message}</div>
								{/each}
							</div>
						{:else if msg.response.patchOps.length > 0 && !msg.applied}
							<button
								class="apply-btn"
								onclick={() => onApplyCandidate(msg.id, msg.response)}
							>
								Apply &amp; Compare 3D Diff
							</button>
						{:else if msg.applied}
							<div class="applied-note">✓ Applied &amp; compared</div>
						{/if}
					</div>
				</div>
			{/each}
		</div>

		<form
			class="prompt-form"
			onsubmit={(e) => {
				e.preventDefault();
				submit();
			}}
		>
			<textarea
				rows="2"
				placeholder="e.g., Exit E2 is jammed—widen the food corridor…"
				bind:value={promptText}
				onkeydown={(e) => {
					if (e.key === 'Enter' && !e.shiftKey) {
						e.preventDefault();
						submit();
					}
				}}
			></textarea>
			<button type="submit" class="send-btn" disabled={copilotBusy || !promptText.trim()}>
				{copilotBusy ? '…' : 'Send'}
			</button>
		</form>
	</section>
</aside>

<style>
	.rail {
		width: 312px;
		flex-shrink: 0;
		background: var(--bg-panel);
		border-left: 1px solid var(--border);
		display: flex;
		flex-direction: column;
		overflow: hidden;
	}

	.section {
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

	.kpi-grid {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 7px;
	}

	.kpi {
		background: var(--bg-card);
		border: 1px solid var(--border);
		border-radius: 8px;
		padding: 8px 10px;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}

	.kpi-lbl {
		font-size: 10px;
		color: var(--text-muted);
		font-weight: 600;
	}

	.kpi-val {
		font-size: 17px;
		font-weight: 700;
	}

	.kpi-val small {
		font-size: 10px;
		font-weight: 400;
		color: var(--text-secondary);
	}

	.kpi-val.danger {
		color: #f87171;
	}

	.kpi-status {
		font-size: 12px;
		font-weight: 700;
	}

	.kpi-status.safe {
		color: #34d399;
	}

	.kpi-status.bad {
		color: #f87171;
	}

	.cedar-alert {
		background: rgba(239, 68, 68, 0.12);
		border: 1px solid rgba(239, 68, 68, 0.4);
		border-radius: 8px;
		padding: 7px 9px;
		display: flex;
		flex-direction: column;
		gap: 5px;
		font-size: 11px;
	}

	.viol-item {
		display: flex;
		flex-direction: column;
		gap: 1px;
		color: #fecaca;
	}

	.viol-item strong {
		font-family: var(--font-mono);
		font-size: 10px;
		color: #f87171;
	}

	.ctrl-label {
		display: flex;
		flex-direction: column;
		gap: 4px;
		font-size: 12px;
		color: var(--text-secondary);
	}

	.weather-row {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 5px;
	}

	.chip {
		padding: 6px 4px;
		border-radius: 7px;
		font-size: 11px;
		font-weight: 600;
		background: var(--bg-card);
		border: 1px solid var(--border);
		color: var(--text-secondary);
	}

	.chip.active {
		background: rgba(56, 189, 248, 0.15);
		border-color: rgba(56, 189, 248, 0.5);
		color: #bae6fd;
	}

	.exit-list {
		display: flex;
		flex-direction: column;
		gap: 5px;
	}

	.exit-chip {
		display: flex;
		justify-content: space-between;
		align-items: center;
		padding: 5px 9px;
		border-radius: 7px;
		border: 1px solid rgba(16, 185, 129, 0.35);
		background: rgba(16, 185, 129, 0.08);
		font-size: 11px;
	}

	.exit-chip em {
		color: var(--accent-cyan);
		font-style: normal;
		margin-left: 4px;
	}

	.exit-chip .state {
		font-family: var(--font-mono);
		font-size: 10px;
		font-weight: 700;
		color: #34d399;
	}

	.exit-chip.closed {
		border-color: rgba(239, 68, 68, 0.4);
		background: rgba(239, 68, 68, 0.1);
	}

	.exit-chip.closed .state {
		color: #f87171;
	}

	.copilot-section {
		flex: 1;
		min-height: 0;
		border-bottom: none;
	}

	.quick-prompts {
		display: flex;
		gap: 5px;
	}

	.qp {
		flex: 1;
		font-size: 10px;
		font-weight: 600;
		padding: 5px 6px;
		border-radius: 6px;
		background: var(--bg-elevated);
		border: 1px solid var(--border);
		color: var(--text-secondary);
	}

	.qp:hover {
		color: #fff;
		border-color: var(--border-strong);
	}

	.chat-feed {
		flex: 1;
		overflow-y: auto;
		display: flex;
		flex-direction: column;
		gap: 8px;
		padding-right: 2px;
	}

	.empty {
		font-size: 11px;
		color: var(--text-muted);
		line-height: 1.45;
		margin: 4px 0;
	}

	.msg {
		display: flex;
		flex-direction: column;
		gap: 4px;
	}

	.msg-user {
		align-self: flex-end;
		max-width: 90%;
		padding: 6px 9px;
		border-radius: 9px 9px 2px 9px;
		background: rgba(56, 189, 248, 0.16);
		border: 1px solid rgba(56, 189, 248, 0.25);
		font-size: 11px;
	}

	.msg-bot {
		padding: 8px 9px;
		border-radius: 9px;
		background: var(--bg-card);
		border: 1px solid var(--border);
		font-size: 11px;
		display: flex;
		flex-direction: column;
		gap: 6px;
	}

	.msg-bot p {
		margin: 0;
		line-height: 1.4;
		color: var(--text-primary);
	}

	.badge-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}

	.ops-count {
		font-size: 10px;
		color: var(--text-muted);
	}

	.block-reason {
		font-size: 10px;
		color: #fca5a5;
		background: rgba(239, 68, 68, 0.1);
		padding: 5px 7px;
		border-radius: 6px;
	}

	.apply-btn {
		padding: 6px;
		border-radius: 7px;
		font-size: 11px;
		font-weight: 700;
		background: rgba(16, 185, 129, 0.18);
		border: 1px solid rgba(16, 185, 129, 0.45);
		color: #6ee7b7;
	}

	.apply-btn:hover {
		background: rgba(16, 185, 129, 0.28);
	}

	.applied-note {
		font-size: 10px;
		color: #34d399;
		font-weight: 600;
	}

	.prompt-form {
		display: flex;
		gap: 6px;
		align-items: flex-end;
	}

	.prompt-form textarea {
		flex: 1;
		resize: none;
		background: var(--bg-card);
		border: 1px solid var(--border-strong);
		border-radius: 8px;
		padding: 7px 9px;
		font-size: 11px;
		outline: none;
	}

	.send-btn {
		padding: 8px 12px;
		border-radius: 8px;
		font-weight: 600;
		font-size: 11px;
		background: var(--accent-cyan);
		color: #082f49;
	}
</style>