<script lang="ts">
	import { onMount } from 'svelte';
	import { gameStore } from '#lib/stores/gameStore.svelte.js';
	import GameCanvas from './GameCanvas.svelte';
	import GameCard from './GameCard.svelte';
	import GameChat from './GameChat.svelte';
	import GameMenu from './GameMenu.svelte';
	import GameTopBar from './GameTopBar.svelte';

	onMount(() => {
		gameStore.enter();
		return () => gameStore.leave();
	});
</script>

<div class="game">
	<GameCanvas />
	<GameTopBar />
	<GameMenu />
	<GameCard />
	<GameChat />

	<div class="notes" aria-live="polite">
		{#if gameStore.editingLayout}
			<div class="note">Choose an asset below to place it. Select an existing asset to move or sell it. Purchases use your coins.</div>
		{/if}
		{#if gameStore.serverProblem}
			<div class="note problem">{gameStore.serverProblem}</div>
		{/if}
		{#if gameStore.message}
			<div class="note">{gameStore.message}</div>
		{:else if gameStore.items.length === 0 && !gameStore.placing}
			<div class="note">Build your first attraction and visitors will come.</div>
		{/if}
	</div>
</div>

<style>
	.game {
		position: fixed;
		inset: 0;
		overflow: hidden;
		font-family: 'Fredoka', 'Baloo 2', 'Nunito', system-ui, sans-serif;
		font-weight: 500;
		user-select: none;
	}

	.notes {
		position: absolute;
		top: 72px;
		left: 50%;
		transform: translateX(-50%);
		display: grid;
		justify-items: center;
		gap: 8px;
		width: max-content;
		max-width: calc(100vw - 300px);
		pointer-events: none;
	}

	.note {
		background: #fff8e7;
		color: #4b3a26;
		border: 3px solid #e2c48f;
		border-radius: 16px;
		padding: 8px 18px;
		font-size: 16px;
		text-align: center;
		box-shadow: 0 4px 0 rgba(59, 42, 20, 0.25);
	}

	.note.problem {
		background: #ffe3de;
		border-color: #e2654f;
		color: #7c2416;
	}
</style>
