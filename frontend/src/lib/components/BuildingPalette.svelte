<script lang="ts">
	import { GAME_CATEGORIES, GAME_ITEMS, getItemFootprint, type GameSize } from '#lib/data/gameCatalog.js';
	import { fairStore } from '#lib/stores/fairStore.svelte.js';
	import type { PaletteDragPayload } from '#lib/types/fair.js';
	import { formatDimensions } from '#lib/utils/units.js';

	let category = $state('rides');
	let sizes = $state<Record<string, GameSize>>({});
	const categories = GAME_CATEGORIES.filter(c => c.key !== 'paths' && c.key !== 'staff');
	const entries = $derived(GAME_ITEMS.filter(item => item.category === category));

	function payload(key: string): PaletteDragPayload {
		const item = GAME_ITEMS.find(i => i.key === key)!;
		return {
			catalogKey: key,
			buildingType: item.buildingType === 'Ride' ? 'Stage' : item.buildingType ?? 'Stage',
			size: sizes[key] ?? item.size ?? 'small',
			label: item.name,
			isSittingArea: false
		};
	}

	function drag(event: DragEvent, key: string) {
		const item = payload(key);
		fairStore.activeDragItem = item;
		if (event.dataTransfer) {
			event.dataTransfer.effectAllowed = 'copy';
			event.dataTransfer.setData('application/json', JSON.stringify(item));
		}
	}
</script>

<section class="palette">
	<p>Choose an asset to drag onto the layout. Simulation placement is free.</p>
	<div class="tabs">
		{#each categories as tab}
			<button class:active={category === tab.key} onclick={() => category = tab.key}>{tab.name}</button>
		{/each}
	</div>
	{#each entries as item (item.key)}
		{@const size = sizes[item.key] ?? item.size ?? 'small'}
		{@const footprint = getItemFootprint(item, size)}
		<div class="entry" draggable="true" role="listitem" ondragstart={e => drag(e, item.key)} ondragend={() => fairStore.activeDragItem = null}>
			<strong>{item.name}</strong>
			<span>{item.blurb}</span>
			<span>{formatDimensions(footprint.widthM, footprint.depthM, fairStore.unit, 1)}</span>
			{#if item.upgradable}
				<select aria-label="Asset size" value={size} onchange={e => sizes[item.key] = e.currentTarget.value as GameSize}>
					<option value="small">Small</option>
					<option value="medium">Medium</option>
					<option value="large">Large</option>
				</select>
			{/if}
		</div>
	{/each}
</section>

<style>
	.palette { padding: 12px; display: grid; gap: 9px; }
	p, span { color: var(--text-secondary); font-size: 11px; margin: 0; }
	.tabs { display: flex; flex-wrap: wrap; gap: 5px; }
	button, select { border: 1px solid var(--border-strong); border-radius: 6px; padding: 5px 8px; font-size: 11px; }
	button.active { border-color: var(--accent-cyan); color: var(--accent-cyan); }
	.entry { display: grid; gap: 4px; padding: 9px; background: var(--bg-card); border: 1px solid var(--border); border-radius: 8px; cursor: grab; }
</style>
