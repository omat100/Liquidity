<script lang="ts">
	import BuildingPalette from '#lib/components/BuildingPalette.svelte';
	import FairCanvas3D from '#lib/components/FairCanvas3D.svelte';
	import LayoutSetupModal from '#lib/components/LayoutSetupModal.svelte';
	import SimulatePanel from '#lib/components/SimulatePanel.svelte';
	import SizeEditorPanel from '#lib/components/SizeEditorPanel.svelte';
	import TopBar from '#lib/components/TopBar.svelte';
	import ZoneToolbar from '#lib/components/ZoneToolbar.svelte';
	import { fairStore } from '#lib/stores/fairStore.svelte.js';
</script>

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
			<aside class="edit-rail">
				<BuildingPalette />
				<ZoneToolbar />
				<SizeEditorPanel />
			</aside>
		{:else}
			<SimulatePanel />
		{/if}
	</div>

	{#if fairStore.setupModalOpen}
		<LayoutSetupModal />
	{/if}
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

	.edit-rail {
		width: 320px;
		flex-shrink: 0;
		background: var(--bg-panel);
		border-left: 1px solid var(--border);
		display: flex;
		flex-direction: column;
		overflow-y: auto;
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
