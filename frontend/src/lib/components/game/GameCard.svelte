<script lang="ts">
	import { fly } from 'svelte/transition';
	import { getGameItem, getUpgrade } from '#lib/data/gameCatalog.js';
	import { gameStore } from '#lib/stores/gameStore.svelte.js';

	const item = $derived(gameStore.selected);
	const def = $derived(item && getGameItem(item.key)!);
	const upgrade = $derived(item && def && getUpgrade(def, item.size));
	const stats = $derived((item && gameStore.stats[item.id]) ?? { served: 0, earned: 0 });
	const line = $derived((item && gameStore.lines[item.id]) ?? 0);
	const LINE_ROOM = 9;
	const isRide = $derived(def?.buildingType === 'Ride');
	const condition = $derived(item ? Math.round(gameStore.getCondition(item.id)) : 100);
	const broken = $derived(!!item && gameStore.isBroken(item.id));
	const fixPrice = $derived(item && isRide ? gameStore.fixPrice(item) : 0);
	const repairStatus = $derived.by(() => {
		if (!item || !broken) return '';
		if (gameStore.repairs[item.id]) return 'Broken down. A mechanic is repairing it.';
		return gameStore.mechanics ? 'Broken down. A mechanic will come.' : 'Broken down. There is no mechanic to repair it.';
	});
</script>

{#if item && def}
	<aside class="card" aria-label={def.name} transition:fly={{ x: 340, duration: 200 }}>
		<header>
			<h2>{def.name}</h2>
			<button type="button" class="close" aria-label="Close" onclick={() => (gameStore.selectedId = null)}>×</button>
		</header>

		<div class="body">
			<div class="top">
				<img src={gameStore.pictures[item.key]} alt="" draggable="false" />
				<p>
					{def.blurb}
					{#if def.upgradable}<em>{item.size} size</em>{/if}
				</p>
			</div>

			{#if def.buildingType}
				<div class="line">
					<span>In line</span>
					<span class="meter"><i style="width:{Math.min(100, (line / LINE_ROOM) * 100)}%"></i></span>
					<b data-stat="line">{line}</b>
				</div>
				{#if isRide}
					<div class="line">
						<span>Condition</span>
						<span class="meter condition" class:low={condition < 50}><i style="width:{condition}%"></i></span>
						<b data-stat="condition">{condition}%</b>
					</div>
					{#if broken}<p class="broken" role="status">{repairStatus}</p>{/if}
				{/if}
				<dl>
					<div><dt>Visitors served</dt><dd data-stat="served">{stats.served.toLocaleString('en-US')}</dd></div>
					<div><dt>Coins earned</dt><dd data-stat="earned">{stats.earned.toLocaleString('en-US')}</dd></div>
					<div><dt>Each visit pays</dt><dd>{def.income}</dd></div>
				</dl>
			{/if}

			<div class="buttons">
				<button type="button" class="move" onclick={() => gameStore.startMoving(item)}>Move</button>
				{#if isRide}
					<button
						type="button"
						class="upgrade"
						class:poor={gameStore.coins < fixPrice || !fixPrice}
						disabled={!fixPrice}
						onclick={() => gameStore.fix(item)}
					>
						{broken ? 'Repair now' : 'Service'}
						{#if fixPrice}<small>{fixPrice}</small>{/if}
					</button>
				{/if}
				{#if upgrade}
					<button
						type="button"
						class="upgrade"
						class:poor={gameStore.coins < upgrade.price}
						onclick={() => gameStore.upgrade(item)}
					>
						Upgrade <small>{upgrade.price}</small>
					</button>
				{/if}
				<button type="button" class="sell" onclick={() => gameStore.sell(item)}>
					Sell <small>+{gameStore.sellPrice(item)}</small>
				</button>
			</div>
		</div>
	</aside>
{/if}

<style>
	.card {
		position: absolute;
		right: 16px;
		bottom: 16px;
		width: 320px;
		max-width: calc(100vw - 32px);
		border-radius: 24px;
		background: #fff8e7;
		border: 4px solid #e2c48f;
		box-shadow: 0 8px 24px rgba(30, 50, 70, 0.4);
		color: #4b3a26;
		overflow: hidden;
	}

	header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 8px 10px 8px 18px;
		background: linear-gradient(#37a3b5, #217e92);
		color: #fff;
	}

	h2 {
		margin: 0;
		font-size: 21px;
		font-weight: 700;
		text-shadow: 0 2px 0 #155c6c;
	}

	.close {
		width: 32px;
		height: 32px;
		border-radius: 11px;
		background: #e5533d;
		box-shadow: 0 3px 0 #a5321f;
		color: #fff;
		font-size: 22px;
		font-weight: 700;
		line-height: 1;
	}

	.body {
		display: grid;
		gap: 12px;
		padding: 14px;
	}

	.top {
		display: flex;
		align-items: center;
		gap: 12px;
		font-size: 15px;
		line-height: 1.35;
	}

	.top img {
		width: 92px;
		height: 92px;
		border-radius: 16px;
		background: radial-gradient(#ffffff, #cfe6f2);
	}

	.top p {
		margin: 0;
	}

	em {
		display: block;
		margin-top: 4px;
		font-style: normal;
		font-weight: 600;
		color: #217e92;
		text-transform: capitalize;
	}

	.line {
		display: flex;
		align-items: center;
		gap: 10px;
		font-size: 16px;
	}

	.meter {
		flex: 1;
		height: 14px;
		border-radius: 999px;
		background: #ecd9b0;
		overflow: hidden;
	}

	.meter i {
		display: block;
		height: 100%;
		border-radius: 999px;
		background: linear-gradient(#ffb03f, #ec8412);
		transition: width 0.3s ease;
	}

	.meter.condition i {
		background: linear-gradient(#7dca4f, #4c9e2c);
	}

	.meter.condition.low i {
		background: linear-gradient(#f4695a, #d93a33);
	}

	.broken {
		margin: 0;
		padding: 7px 12px;
		border-radius: 12px;
		background: #ffe3de;
		color: #7c2416;
		font-size: 15px;
	}

	dl {
		margin: 0;
		display: grid;
		gap: 4px;
		font-size: 16px;
	}

	dl div {
		display: flex;
		justify-content: space-between;
	}

	dd {
		margin: 0;
		font-weight: 700;
		font-variant-numeric: tabular-nums;
	}

	.buttons {
		display: flex;
		gap: 8px;
	}

	.buttons button {
		flex: 1 1 auto;
		padding: 8px 6px;
		border-radius: 14px;
		color: #fff;
		font-size: 16px;
		font-weight: 700;
		white-space: nowrap;
	}

	.buttons button:active {
		transform: translateY(3px);
		box-shadow: none;
	}

	small {
		font-size: 13px;
		opacity: 0.9;
	}

	.move {
		background: #2983cf;
		box-shadow: 0 4px 0 #17548c;
	}

	.upgrade {
		background: #4c9e2c;
		box-shadow: 0 4px 0 #2d6617;
	}

	.upgrade.poor {
		background: #b9a58a;
		box-shadow: 0 4px 0 #8f7c62;
	}

	.sell {
		background: #e5533d;
		box-shadow: 0 4px 0 #a5321f;
	}
</style>
