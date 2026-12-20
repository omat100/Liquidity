<script lang="ts">
	import { fairStore } from '#lib/stores/fairStore.svelte.js';
	import { onDestroy } from 'svelte';
	import type { AreaKind } from '#lib/stores/fairStore.svelte.js';
	import { newId } from '#lib/utils/browser.js';
	type Area = { id: string; x: number; z: number; widthM: number; lengthM: number; kind: AreaKind };
	const KINDS: Record<AreaKind, { label: string; fill: string; stroke: string }> = {
		free: { label: 'Free', fill: '#38a992', stroke: '#087967' },
		staffOnly: { label: 'Staff Only', fill: '#e0b23a', stroke: '#9a7410' },
		noEntry: { label: 'No Entry', fill: '#df6454', stroke: '#a62f21' }
	};
	let areas = $state<Area[]>($state.snapshot(fairStore.areaSettings[fairStore.activeLayoutId] ?? []));
	let width = $state(fairStore.activeLayout.widthM);
	let length = $state(fairStore.activeLayout.lengthM);
	let kind = $state<AreaKind>('noEntry');
	const ORDER: AreaKind[] = ['free', 'staffOnly', 'noEntry'];
	let x = $state(0), z = $state(0), w = $state(5), l = $state(5);
	let selected = $state<string | null>(null);
	let error = $state('');
	let showDimensions = $state(false);
	let anchor = $state<{ x: number; z: number } | null>(null);
	let preview = $state<{ x: number; z: number; widthM: number; lengthM: number } | null>(null);
	let map = $state<SVGSVGElement>();
	$effect(() => { fairStore.areaPreview = $state.snapshot(areas); });
	onDestroy(() => { fairStore.areaPreview = null; });
	const validVenue = $derived(Number.isFinite(width) && Number.isFinite(length) &&
		width >= fairStore.activeLayout.widthM && length >= fairStore.activeLayout.lengthM && width <= 150 && length <= 150);

	function point(e: PointerEvent) {
		const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(map!.getScreenCTM()!.inverse());
		return { x: Math.max(0, Math.min(width, p.x)), z: Math.max(0, Math.min(length, p.y)) };
	}
	function rectangle(a: {x:number; z:number}, b: {x:number; z:number}) {
		return { x: +Math.min(a.x,b.x).toFixed(1), z: +Math.min(a.z,b.z).toFixed(1),
			widthM: +Math.abs(a.x-b.x).toFixed(1), lengthM: +Math.abs(a.z-b.z).toFixed(1) };
	}
	function selectArea(a: Area) {
		selected = a.id; kind = a.kind;
		x = a.x; z = a.z; w = a.widthM; l = a.lengthM; showDimensions = true; error = '';
	}
	function clearSelection() {
		selected = null; x = 0; z = 0; w = 5; l = 5; error = '';
	}
	function saveArea() {
		if (!validVenue || ![x,z,w,l].every(Number.isFinite) || x < 0 || z < 0 || w <= 0 || l <= 0 || x+w > width || z+l > length) {
			error = 'Use positive dimensions that fit inside the venue.'; return;
		}
		const area = { id: selected ?? newId(), x, z, widthM: w, lengthM: l, kind };
		areas = selected ? areas.map(a => a.id === selected ? area : a) : [...areas, area];
		clearSelection();
	}
	function apply() {
		if (!validVenue || areas.some(a => a.x+a.widthM > width || a.z+a.lengthM > length)) {
			error = 'Check the venue dimensions and area boundaries.'; return;
		}
		if (width !== fairStore.activeLayout.widthM || length !== fairStore.activeLayout.lengthM)
			if (!fairStore.resizeSimulationVenue(width, length)) { error = 'Could not expand the venue.'; return; }
		fairStore.setSimulationAreas(areas);
		fairStore.simSettingsOpen = false;
		void fairStore.resetSimulation().then(() => fairStore.startSimulation());
	}
	function close() { fairStore.simSettingsOpen = false; }
</script>

<svelte:window onkeydown={(e) => { if (e.key === 'Escape') close(); }} />
<div class="overlay">
	<div class="dialog" role="dialog" aria-modal="true" aria-label="Venue and movement areas">
		<header>
			<div><div class="eyebrow">SIMULATION SETTINGS</div><h2>Venue &amp; movement areas</h2></div>
			<button class="close" aria-label="Close settings" onclick={close}>✕</button>
		</header>
		<div class="body">
			<div class="map-panel">
				<div class="tools">
					{#each Object.entries(KINDS) as [k, v]}
						<button class:chosen={kind === k} onclick={() => kind = k as AreaKind}><span style:color={v.fill}>●</span> {v.label}</button>
					{/each}
				</div>
				<p class="hint">Drag across the map to draw an area. Select an area in the list to edit its dimensions.</p>
				{#if validVenue}
					<!-- svelte-ignore a11y_no_static_element_interactions -->
					<svg bind:this={map} viewBox={`0 0 ${width} ${length}`} aria-label="Venue drawing map"
						onpointerdown={(e) => {
							if (e.button !== 0) return;
							anchor = point(e); preview = rectangle(anchor, anchor); map!.setPointerCapture(e.pointerId);
						}}
						onpointermove={(e) => { if (anchor) preview = rectangle(anchor, point(e)); }}
						onpointerup={(e) => {
							if (!anchor) return;
							const r = rectangle(anchor, point(e)); anchor = null; preview = null;
							if (r.widthM > 0 && r.lengthM > 0) {
								selected = null; x = r.x; z = r.z; w = r.widthM; l = r.lengthM; saveArea();
							}
						}} onpointercancel={() => { anchor = null; preview = null; }}>
						<defs><pattern id="area-grid" width="1" height="1" patternUnits="userSpaceOnUse">
							<path d="M 1 0 L 0 0 0 1" fill="none" stroke="#a4bebd" stroke-width=".06"/>
						</pattern></defs>
						<rect width={width} height={length} fill="#e4efea"/>
						<rect width={width} height={length} fill="url(#area-grid)"/>
						{#each fairStore.activeLayout.paths as p}
							<line x1={p.x1} y1={p.z1} x2={p.x2} y2={p.z2} stroke="#dfb35f" stroke-width={p.widthM} stroke-linecap="round"/>
						{/each}
						{#each fairStore.activeLayout.buildings as b}
							<circle cx={b.x} cy={b.z} r="1.2" fill="#51889b"/>
						{/each}
						<!-- the stronger kinds on top, like they take priority -->
						{#each [...areas].sort((p, q) => ORDER.indexOf(p.kind) - ORDER.indexOf(q.kind)) as a (a.id)}
							<rect x={a.x} y={a.z} width={a.widthM} height={a.lengthM}
								fill={KINDS[a.kind].fill} fill-opacity=".5"
								stroke={selected === a.id ? '#253b48' : KINDS[a.kind].stroke} stroke-width=".22"/>
						{/each}
						{#if preview}
							<rect x={preview.x} y={preview.z} width={preview.widthM} height={preview.lengthM}
								fill={KINDS[kind].fill} fill-opacity=".45" stroke="#244c53" stroke-width=".2" stroke-dasharray=".5 .3"/>
						{/if}
					</svg>
					<div class="legend"><span><i class="walk"></i>Free</span><span><i class="staff"></i>Staff Only</span><span><i class="block"></i>No Entry</span><span><i class="building"></i>Building</span><span><i class="path"></i>Path</span></div>
				{:else}
					<p class="error">Venue dimensions must be between the current size and 150 m.</p>
				{/if}
			</div>
			<div class="details">
				<h3>Venue size</h3>
				<div class="inputs">
					<label>Width (m)<input type="number" min={fairStore.activeLayout.widthM} max="150" bind:value={width}/></label>
					<label>Length (m)<input type="number" min={fairStore.activeLayout.lengthM} max="150" bind:value={length}/></label>
				</div>
				<p class="hint">Expand the venue while keeping existing buildings in place.</p>
				<div class="divider"></div>
				<h3>Areas <small>{areas.length}</small></h3>
				{#if !areas.length}<p class="hint">No areas yet. Draw on the map or add one below.</p>{/if}
				<div class="area-list">
					{#each areas as a, i (a.id)}
						<div class="area-row" class:selected={selected === a.id}>
							<button class="area-info" onclick={() => selectArea(a)}>
								<strong>{KINDS[a.kind].label} {i+1}</strong>
								<small>{a.widthM} × {a.lengthM} m · X {a.x}, Z {a.z}</small>
							</button>
							<button class="remove" aria-label={`Remove area ${i+1}`} onclick={() => {
								areas = areas.filter(v => v.id !== a.id); if (selected === a.id) clearSelection();
							}}>✕</button>
						</div>
					{/each}
				</div>
				<button class="outline" onclick={() => { clearSelection(); showDimensions = !showDimensions; }}>
					{showDimensions ? 'Hide dimensions' : '+ Enter dimensions'}
				</button>
				{#if showDimensions}
					<div class="inputs">
						<label>X (m)<input type="number" min="0" bind:value={x}/></label>
						<label>Z (m)<input type="number" min="0" bind:value={z}/></label>
						<label>Width (m)<input type="number" min=".1" step=".1" bind:value={w}/></label>
						<label>Length (m)<input type="number" min=".1" step=".1" bind:value={l}/></label>
					</div>
					<button class="primary" onclick={saveArea}>{selected ? 'Save area' : 'Add area'}</button>
				{/if}
				<p class="hint">No Entry is for nobody and Staff Only for staff alone; they take priority over Free. If any Free areas exist, visitors stay within them and only staff walk outside.</p>
			</div>
		</div>
		<footer>
			{#if error}<p class="error" role="alert">{error}</p>{/if}
			<button class="outline" onclick={close}>Cancel</button>
			<button class="primary" disabled={!validVenue} onclick={apply}>Apply &amp; restart</button>
		</footer>
	</div>
</div>

<style>
	.overlay { position:fixed; inset:0; z-index:100; background:#101a29a6; display:grid; place-items:center; }
	.dialog { width:min(1000px, 96vw); max-height:94vh; overflow:auto; background:#faf3e5; color:#443824; border:1px solid #c7ac80; border-radius:18px; box-shadow:0 18px 70px #0005; }
	header, footer { display:flex; align-items:center; gap:10px; padding:18px 22px; }
	header { justify-content:space-between; border-bottom:1px solid #ddcaa9; }
	h2, h3, p { margin:0; }
	h2 { font-size:24px; } h3 { font-size:17px; }
	.eyebrow { color:#187589; font-size:11px; font-weight:800; letter-spacing:.09em; }
	.body { display:grid; grid-template-columns:minmax(0, 1.65fr) minmax(240px, 1fr); }
	.map-panel, .details { padding:18px 22px; display:flex; flex-direction:column; gap:12px; min-width:0; }
	.details { border-left:1px solid #ddcaa9; background:#f3e8d3; }
	.tools, .legend { display:flex; flex-wrap:wrap; gap:8px; }
	button { font:inherit; font-weight:650; cursor:pointer; border:1px solid #c9ad80; background:#eddbb8; color:#493a28; border-radius:8px; padding:8px 12px; }
	button:focus-visible, input:focus-visible { outline:3px solid #23849b; outline-offset:2px; }
	button:disabled { opacity:.5; cursor:default; }
	.chosen, .primary { background:#197a8b; border-color:#197a8b; color:white; }
	.close, .remove { padding:6px 10px; }
	.hint { font-size:13px; line-height:1.45; color:#705f48; }
	svg { width:100%; max-height:55vh; background:#e4efea; border:1px solid #79a6a4; border-radius:10px; touch-action:none; cursor:crosshair; }
	.legend { font-size:12px; } .legend span { display:flex; align-items:center; gap:4px; }
	i { width:12px; height:12px; border-radius:3px; } .walk { background:#38a992; } .block { background:#df6454; } .staff { background:#e0b23a; } .building { background:#51889b; } .path { background:#dfb35f; }
	.inputs { display:grid; grid-template-columns:1fr 1fr; gap:8px; }
	label { display:grid; gap:4px; font-size:12px; font-weight:650; }
	input { width:100%; min-width:0; padding:8px; border:1px solid #c6ad87; border-radius:7px; background:#fffaf1; color:#493a28; }
	.divider { border-top:1px solid #d7c29e; } small { font-size:12px; font-weight:500; }
	.area-list { display:grid; gap:6px; max-height:200px; overflow:auto; }
	.area-row { display:flex; align-items:center; border:1px solid #d6bf98; border-radius:8px; background:#fff6e7; padding:4px; }
	.area-row.selected { border-color:#197a8b; }
	.area-info { flex:1; display:grid; gap:2px; text-align:left; background:transparent; border:0; }
	footer { justify-content:flex-end; border-top:1px solid #ddcaa9; flex-wrap:wrap; }
	.error { color:#a03424; font-size:13px; }
	@media (max-width:700px) { .body { grid-template-columns:1fr; } .details { border-left:0; border-top:1px solid #ddcaa9; } }
</style>
