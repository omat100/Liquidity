<script lang="ts">
	import { fade, fly } from 'svelte/transition';
	import { MECHANICS, GAME_CATEGORIES, GAME_ITEMS, EXTERIOR_KEYS, getGameItem, getItemFootprint, getItemVisitors } from '#lib/data/gameCatalog.js';
	import { gameStore } from '#lib/stores/gameStore.svelte.js';

	const items = $derived(GAME_ITEMS.filter((item) => item.category === gameStore.category && !EXTERIOR_KEYS.has(item.key)));
	const category = $derived(GAME_CATEGORIES.find((entry) => entry.key === gameStore.category));
	const placing = $derived(gameStore.placing);
	const hint = $derived.by(() => {
		if (!placing) return '';
		const def = getGameItem(placing.key)!;
		if (def.tile === 'erase') return 'Drag over tiles to remove them';
		if (def.tile === 'gate') return 'Click along the fence to add a gate';
		if (def.tile) return 'Click or drag on the snow to draw';
		return placing.moveId ? `Choose a new spot for ${def.name}` : `Click on the snow to place ${def.name}`;
	});
</script>

<nav class="categories" aria-label="Things to build">
	{#each GAME_CATEGORIES as entry (entry.key)}
		<button
			type="button"
			class="category {entry.color}"
			class:open={gameStore.category === entry.key}
			aria-expanded={gameStore.category === entry.key}
			onclick={() => gameStore.toggleCategory(entry.key)}
		>
			<span class="picture">
				{#if gameStore.pictures[entry.iconKey]}
					<img src={gameStore.pictures[entry.iconKey]} alt="" draggable="false" />
				{/if}
			</span>
			<span class="label">{entry.name}</span>
		</button>
	{/each}
</nav>

{#if category?.key === 'staff'}
	<section class="tray purple" aria-label="Staff" transition:fly={{ y: 220, duration: 220 }}>
		<div class="item staff">
			<strong>Mechanics</strong>
			<span class="thumb">
				{#if gameStore.pictures.mechanic}
					<img src={gameStore.pictures.mechanic} alt="" draggable="false" />
				{/if}
			</span>
			<span class="facts">
				They repair rides that break down.<br />{MECHANICS.hirePrice} coins to hire, then {MECHANICS.wagePerMinute} a minute each
			</span>
			<span class="stepper">
				<button
					type="button"
					aria-label="Let a mechanic go"
					disabled={!gameStore.mechanics}
					onclick={() => gameStore.letGo()}>−</button
				>
				<b data-stat="mechanics">{gameStore.mechanics} / {MECHANICS.max}</b>
				<button
					type="button"
					class="hire"
					class:poor={gameStore.coins < MECHANICS.hirePrice}
					aria-label="Hire a mechanic"
					disabled={gameStore.mechanics >= MECHANICS.max}
					onclick={() => gameStore.hire()}>+</button
				>
			</span>
		</div>
	</section>
{:else if category}
	<section class="tray {category.color}" aria-label={category.name} transition:fly={{ y: 220, duration: 220 }}>
		{#each items as item (item.key)}
			{@const footprint = getItemFootprint(item, item.size ?? 'small')}
			<button
				type="button"
				class="item"
				class:chosen={placing?.key === item.key}
				class:poor={gameStore.coins < item.price}
				title={item.blurb}
				onclick={() => gameStore.startPlacing(item.key)}
			>
				<strong>{item.name}</strong>
				<span class="thumb">
					{#if gameStore.pictures[item.key]}
						<img src={gameStore.pictures[item.key]} alt="" draggable="false" />
					{:else}
						<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19" /></svg>
					{/if}
				</span>
				<span class="facts">
					{#if item.buildingType}
						+{item.income} coins a visit<br />brings {getItemVisitors(item, item.size ?? 'small')} visitors<br />{footprint.widthM} × {footprint.depthM} m
					{:else}
						{item.blurb}
					{/if}
				</span>
				<span class="price">
					{#if item.price}<i class="coin"></i>{item.price}{:else}Free{/if}
				</span>
			</button>
		{/each}
	</section>
{/if}

{#if placing}
	<div class="hint" class:raised={!!category} transition:fade={{ duration: 120 }}>
		<span>{hint}</span>
		<button type="button" onclick={() => gameStore.cancel()}>Done</button>
	</div>
{/if}

<style>
	.red {
		--light: #f4695a;
		--main: #d93a33;
		--dark: #94201c;
	}
	.orange {
		--light: #ffb03f;
		--main: #ec8412;
		--dark: #a45305;
	}
	.blue {
		--light: #57b3f0;
		--main: #2983cf;
		--dark: #17548c;
	}
	.brown {
		--light: #c69467;
		--main: #9c6a40;
		--dark: #654023;
	}
	.green {
		--light: #7dca4f;
		--main: #4c9e2c;
		--dark: #2d6617;
	}

	.purple {
		--light: #b184e8;
		--main: #8250c4;
		--dark: #4f2b85;
	}

	.categories {
		position: absolute;
		left: 14px;
		top: 76px;
		display: grid;
		gap: 12px;
	}

	.category {
		width: 178px;
		height: 74px;
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 6px 10px 6px 6px;
		border-radius: 20px;
		background: linear-gradient(var(--light), var(--main));
		border: 3px solid var(--dark);
		box-shadow:
			inset 0 3px 0 rgba(255, 255, 255, 0.35),
			0 5px 0 var(--dark),
			0 9px 14px rgba(30, 50, 70, 0.3);
		color: #fff;
		transition: transform 0.12s ease;
	}

	.category:hover {
		transform: translateX(4px);
	}

	.category:active {
		transform: translateY(4px);
	}

	.category.open {
		transform: translateX(10px);
		outline: 4px solid #fff3c9;
	}

	.picture {
		flex: none;
		width: 56px;
		height: 56px;
		border-radius: 14px;
		background: rgba(255, 255, 255, 0.85);
	}

	.picture img,
	.thumb img {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: contain;
	}

	.label {
		flex: 1;
		font-size: 16.5px;
		font-weight: 700;
		line-height: 1.05;
		text-align: left;
		text-shadow: 0 2px 0 var(--dark);
	}

	.tray {
		position: absolute;
		left: 50%;
		bottom: 16px;
		translate: -50% 0;
		display: flex;
		gap: 12px;
		max-width: calc(100vw - 32px);
		overflow-x: auto;
		padding: 14px;
		background: linear-gradient(var(--light), var(--main));
		border: 4px solid var(--dark);
		border-radius: 26px;
		box-shadow: 0 8px 24px rgba(30, 50, 70, 0.4);
	}

	.item {
		flex: none;
		width: 148px;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 5px;
		padding: 9px 8px 10px;
		border-radius: 18px;
		background: #fff8e7;
		border: 3px solid #e2c48f;
		box-shadow: 0 4px 0 var(--dark);
		color: #4b3a26;
		transition: transform 0.12s ease;
	}

	.staff {
		width: 216px;
	}

	.stepper {
		display: flex;
		align-items: center;
		gap: 12px;
		font-size: 18px;
		white-space: nowrap;
	}

	.stepper button {
		width: 38px;
		height: 34px;
		border-radius: 12px;
		background: #e5533d;
		box-shadow: 0 3px 0 #a5321f;
		color: #fff;
		font-size: 22px;
		font-weight: 700;
		line-height: 1;
	}

	.stepper .hire {
		background: #3f9a3a;
		box-shadow: 0 3px 0 #28682a;
	}

	.stepper .poor {
		background: #b9a58a;
		box-shadow: 0 3px 0 #8f7c62;
	}

	button.item:hover {
		transform: translateY(-4px);
	}

	.item.chosen {
		border-color: #ffd23e;
		background: #fffbe0;
		outline: 3px solid #fff;
	}

	.item.poor .thumb {
		filter: grayscale(1);
		opacity: 0.55;
	}

	.item.poor .price {
		background: #b9a58a;
		box-shadow: none;
	}

	.item strong {
		font-size: 16px;
		font-weight: 700;
		white-space: nowrap;
	}

	.thumb {
		width: 92px;
		height: 84px;
		display: grid;
		place-items: center;
		border-radius: 14px;
		background: radial-gradient(#ffffff, #cfe6f2);
	}

	.thumb svg {
		width: 46px;
		stroke: #d93a33;
		stroke-width: 4;
		stroke-linecap: round;
	}

	.facts {
		flex: 1;
		font-size: 12.5px;
		line-height: 1.25;
		text-align: center;
		color: #7a6548;
	}

	.price {
		display: flex;
		align-items: center;
		gap: 6px;
		padding: 3px 14px;
		border-radius: 999px;
		background: #3f9a3a;
		box-shadow: 0 2px 0 #28682a;
		color: #fff;
		font-size: 17px;
		font-weight: 700;
	}

	.coin {
		width: 17px;
		height: 17px;
		border-radius: 50%;
		background: radial-gradient(circle at 35% 30%, #fff0a8, #ffcb2e 45%, #e79a0c);
		border: 2px solid #b36b00;
	}

	.hint {
		position: absolute;
		left: 50%;
		bottom: 24px;
		transform: translateX(-50%);
		display: flex;
		align-items: center;
		gap: 14px;
		padding: 7px 8px 7px 18px;
		border-radius: 999px;
		background: rgba(18, 74, 90, 0.92);
		color: #fff;
		font-size: 16px;
		white-space: nowrap;
	}

	.hint.raised {
		bottom: 290px;
	}

	.hint button {
		padding: 5px 16px;
		border-radius: 999px;
		background: #ffd23e;
		color: #5c3a00;
		font-weight: 700;
	}

	@media (max-width: 900px), (max-height: 700px) {
		.category {
			width: 64px;
			height: 60px;
			padding: 3px;
			justify-content: center;
		}

		.picture {
			width: 46px;
			height: 46px;
		}

		.label {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip-path: inset(50%);
		}

		.categories {
			gap: 10px;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.category,
		.item {
			transition: none;
		}
	}
</style>
