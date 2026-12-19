<script lang="ts">
	import { fairStore } from '#lib/stores/fairStore.svelte.js';
	import { multiplayer } from '#lib/api/multiplayer.svelte.js';
	import { gameStore } from '#lib/stores/gameStore.svelte.js';
	import GameMultiplayer from './GameMultiplayer.svelte';

	let menuOpen = $state(false);
	// an opened invite link shows its park, or what's wrong with the link
	let playersOpen = $state(!!(multiplayer.invite || multiplayer.error));
	let confirming = $state(false);

	function newPark() {
		gameStore.newPark();
		menuOpen = confirming = false;
	}
</script>

<header class="bar">
	<nav class="modes" aria-label="Editor, Simulate or Game mode">
		<button type="button" class:active={gameStore.editingLayout} onclick={() => {
			gameStore.editingLayout = !gameStore.editingLayout;
			gameStore.cancel();
			gameStore.category = null;
		}}>{gameStore.editingLayout ? 'Finish Editing' : 'Edit Layout'}</button>
		<button type="button" onclick={() => fairStore.setMode('simulate')}>Simulate</button>
		<button type="button" class:active={!gameStore.editingLayout} onclick={() => {
			gameStore.editingLayout = false;
			gameStore.cancel();
		}}>Game</button>
	</nav>

	<div class="stats">
		<span class="stat" title="Visitors in the park">
			<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="7" r="4.5" /><path d="M3.5 21c0-5 3.8-8 8.5-8s8.5 3 8.5 8z" /></svg>
			<b data-stat="visitors">{gameStore.visitors.toLocaleString('en-US')}</b> Visitors
		</span>
		<span class="stat" title="Coins, and what visitors paid in the last minute after wages">
			<i class="coin"></i>
			<b data-stat="coins">{gameStore.coins.toLocaleString('en-US')}</b>
			<span class="income" class:loss={gameStore.incomePerMinute < 0}>{gameStore.incomePerMinute < 0 ? '−' : '+'}{Math.abs(gameStore.incomePerMinute).toLocaleString('en-US')} / min</span>
		</span>
	</div>

	<div class="actions">
		<button
			type="button"
			class="round players"
			aria-label="Play together"
			aria-expanded={playersOpen}
			onclick={() => {
				playersOpen = !playersOpen;
				menuOpen = false;
			}}
		>
			<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="8.5" cy="7.5" r="3.5" /><circle cx="16.5" cy="8.5" r="3" /><path d="M1.5 20c0-4 3.1-6.5 7-6.5s7 2.5 7 6.5zM14.5 13.6c.6-.1 1.3-.1 2-.1 3.4 0 6 2.1 6 5.5h-5.6c-.3-2.2-1.1-4-2.4-5.4z" /></svg>
			{#if multiplayer.sessionId}<span class="count">{multiplayer.members.length}</span>{/if}
		</button>
		<button
			type="button"
			class="round"
			aria-label={gameStore.paused ? 'Let the visitors walk again' : 'Pause the visitors'}
			onclick={() => gameStore.togglePause()}
		>
			<svg viewBox="0 0 24 24" aria-hidden="true">
				<path d={gameStore.paused ? 'M7 4l13 8-13 8z' : 'M6 4h4.5v16H6zM13.5 4H18v16h-4.5z'} />
			</svg>
		</button>
		<button
			type="button"
			class="round"
			aria-label="Settings"
			aria-expanded={menuOpen}
			onclick={() => {
				menuOpen = !menuOpen;
				playersOpen = false;
				confirming = false;
			}}
		>
			<svg viewBox="0 0 24 24" aria-hidden="true">
				<path fill-rule="evenodd" d="M10 2h4l.6 2.9 2 .9 2.6-1.6 2.6 2.7-1.6 2.5.9 2.1 2.9.6v3.8l-2.9.6-.9 2 1.6 2.6-2.7 2.6-2.5-1.6-2 .9L14 24h-4l-.6-2.9-2-.9-2.6 1.6-2.6-2.7 1.6-2.5-.9-2L0 14v-4l2.9-.6.9-2L2.200 4.800 4.900 2.200l2.500 1.600 2-.9zM12 8.200a3.800 3.800 0 100 7.600 3.800 3.800 0 000-7.600z" />
			</svg>
		</button>
	</div>
</header>

{#if playersOpen}
	<GameMultiplayer onclose={() => (playersOpen = false)} />
{/if}

{#if menuOpen}
	<div class="menu">
		{#if confirming}
			<p>Start over? Your park and coins will be gone.</p>
			<button type="button" class="danger" onclick={newPark}>Yes, start over</button>
			<button type="button" onclick={() => (confirming = false)}>Keep my park</button>
		{:else}
			<p>Drag to move around, scroll to zoom, right-drag to turn. Your park is saved in this browser.</p>
			<button type="button" class="danger" onclick={() => (confirming = true)}>New park</button>
		{/if}
	</div>
{/if}

<style>
	.bar {
		position: absolute;
		inset: 0 0 auto;
		height: 56px;
		display: grid;
		grid-template-columns: 1fr auto 1fr;
		align-items: center;
		gap: 16px;
		padding: 0 14px;
		background: linear-gradient(#37a3b5, #217e92);
		border-bottom: 4px solid #155c6c;
		box-shadow: 0 4px 12px rgba(20, 60, 80, 0.3);
		color: #fff;
	}

	.modes {
		justify-self: start;
		display: flex;
		padding: 3px;
		border-radius: 14px;
		background: rgba(10, 60, 74, 0.45);
	}

	.modes button {
		padding: 6px 14px;
		border-radius: 11px;
		font-size: 15px;
		font-weight: 600;
		white-space: nowrap;
		color: #d4f1f6;
	}

	.modes button:hover {
		color: #fff;
	}

	.modes .active {
		background: #fff8e7;
		color: #1c6a7b;
	}

	.stats {
		display: flex;
		gap: 12px;
	}

	.stat {
		display: flex;
		align-items: center;
		gap: 7px;
		padding: 5px 16px 5px 10px;
		border-radius: 999px;
		background: rgba(10, 60, 74, 0.45);
		font-size: 17px;
		white-space: nowrap;
	}

	.stat b {
		font-size: 20px;
		font-variant-numeric: tabular-nums;
	}

	svg {
		width: 20px;
		height: 20px;
		fill: currentColor;
	}

	.coin {
		width: 22px;
		height: 22px;
		border-radius: 50%;
		background: radial-gradient(circle at 35% 30%, #fff0a8, #ffcb2e 45%, #e79a0c);
		border: 2px solid #b36b00;
	}

	.income {
		color: #c9ffb0;
		font-size: 15px;
	}

	.income.loss {
		color: #ffc2b5;
	}

	.actions {
		justify-self: end;
		display: flex;
		gap: 10px;
	}

	.round {
		width: 42px;
		height: 42px;
		display: grid;
		place-items: center;
		border-radius: 14px;
		background: linear-gradient(#fffdf6, #f3dfb8);
		border: 2px solid #b98f4e;
		box-shadow: 0 3px 0 #94713b;
		color: #1c6a7b;
	}

	.players {
		position: relative;
	}

	.count {
		position: absolute;
		top: -6px;
		right: -6px;
		min-width: 18px;
		padding: 0 4px;
		border-radius: 9px;
		background: #5cbf3a;
		color: #fff;
		font-size: 12px;
		line-height: 18px;
	}

	.round:active {
		transform: translateY(3px);
		box-shadow: none;
	}

	.menu {
		position: absolute;
		top: 68px;
		right: 14px;
		width: 270px;
		display: grid;
		gap: 10px;
		padding: 16px;
		background: #fff8e7;
		border: 4px solid #e2c48f;
		border-radius: 20px;
		box-shadow: 0 8px 24px rgba(40, 60, 80, 0.35);
		color: #4b3a26;
		font-size: 15px;
		line-height: 1.4;
	}

	.menu p {
		margin: 0;
	}

	.menu button {
		padding: 9px;
		border-radius: 13px;
		font-size: 16px;
		font-weight: 600;
		background: #ecd9b0;
		box-shadow: 0 3px 0 #c9ab72;
	}

	.menu .danger {
		background: #e5533d;
		box-shadow: 0 3px 0 #a5321f;
		color: #fff;
	}

	@media (max-width: 900px) {
		.bar {
			gap: 8px;
			padding: 0 8px;
		}

		.modes button {
			padding: 6px 8px;
			font-size: 13px;
		}

		.income {
			display: none;
		}
	}
</style>
