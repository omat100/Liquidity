<script lang="ts">
	import { onMount } from 'svelte';
	import { multiplayer } from '#lib/api/multiplayer.svelte.js';
	import EditSidebar from '#lib/components/EditSidebar.svelte';
	import GameView from '#lib/components/game/GameView.svelte';
	import FairCanvas3D from '#lib/components/FairCanvas3D.svelte';
	import LayoutSetupModal from '#lib/components/LayoutSetupModal.svelte';
	import SimulatePanel from '#lib/components/SimulatePanel.svelte';
	import TopBar from '#lib/components/TopBar.svelte';
	import { fairStore } from '#lib/stores/fairStore.svelte.js';

	onMount(() => {
		// invite links open the game, where the player can join
		if (multiplayer.invite || multiplayer.error) fairStore.setMode('game');
	});
</script>

{#if fairStore.mode === 'game'}
	<GameView />
{:else}
<div class="shell">
	<TopBar />

	<div class="workspace">
		<main class="stage">
			<FairCanvas3D />

			{#if fairStore.toastMessage}
				<div class="toast" role="status">{fairStore.toastMessage}</div>
			{/if}
		</main>

		{#if fairStore.mode === 'edit'}
			<EditSidebar />
		{:else}
			<SimulatePanel />
		{/if}
	</div>

	{#if fairStore.setupModalOpen}
		<LayoutSetupModal />
	{/if}
</div>
{/if}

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
