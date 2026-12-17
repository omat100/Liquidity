<script lang="ts">
	import { onMount } from 'svelte';
	import type { CedarViolation, Obstacle, VenueLayout } from '#lib/types/markettwin.js';

	interface Props {
		layout: VenueLayout;
		heatmap: Float32Array;
		violations: CedarViolation[];
		selectedId: string | null;
		onLayoutChange: (next: VenueLayout) => void;
		onSelect: (id: string | null) => void;
		onToggleExit: (exitId: string) => void;
		onAddObstacle: (type: Obstacle['type']) => void;
		onDeleteObstacle: (id: string) => void;
	}

	let {
		layout,
		heatmap,
		violations,
		selectedId,
		onLayoutChange,
		onSelect,
		onToggleExit,
		onAddObstacle,
		onDeleteObstacle
	}: Props = $props();

	let containerEl: HTMLDivElement | undefined = $state();
	let canvasEl: HTMLCanvasElement | undefined = $state();
	let heatCanvas: HTMLCanvasElement | null = null;
	let showHeatmap = $state(true);

	let viewW = $state(800);
	let viewH = $state(500);
	let dragging: { id: string; offX: number; offY: number } | null = null;

	const violatingIds = $derived(
		new Set(violations.flatMap((v) => v.objectIds))
	);

	const selectedObstacle = $derived(
		layout.obstacles.find((o) => o.id === selectedId) ?? null
	);

	const transform = $derived.by(() => {
		const pad = 42;
		const scale = Math.min(
			(viewW - pad * 2) / layout.widthM,
			(viewH - pad * 2) / layout.heightM
		);
		const ox = (viewW - layout.widthM * scale) / 2;
		const oy = (viewH - layout.heightM * scale) / 2;
		return { scale: Math.max(2, scale), ox, oy };
	});

	function densityColor(v: number): [number, number, number, number] {
		if (v < 0.8) return [0, 0, 0, 0];
		if (v < 1.8) {
			const t = (v - 0.8) / 1.0;
			return [16, 185, 129, Math.round(40 + t * 90)];
		}
		if (v < 3.0) {
			const t = (v - 1.8) / 1.2;
			return [
				Math.round(16 + t * (245 - 16)),
				Math.round(185 + t * (158 - 185)),
				Math.round(129 + t * (11 - 129)),
				Math.round(130 + t * 45)
			];
		}
		if (v < 4.2) {
			const t = (v - 3.0) / 1.2;
			return [
				Math.round(245 + t * (239 - 245)),
				Math.round(158 + t * (68 - 158)),
				Math.round(11 + t * (68 - 11)),
				Math.round(175 + t * 45)
			];
		}
		return [185, 28, 28, 225];
	}

	function rebuildHeatmapCanvas() {
		if (typeof document === 'undefined') return;
		const gw = Math.round(layout.widthM);
		const gh = Math.round(layout.heightM);
		if (!heatCanvas) heatCanvas = document.createElement('canvas');
		heatCanvas.width = gw;
		heatCanvas.height = gh;
		const hctx = heatCanvas.getContext('2d');
		if (!hctx) return;
		const img = hctx.createImageData(gw, gh);
		for (let i = 0; i < gw * gh; i++) {
			const [r, g, b, a] = densityColor(heatmap[i] ?? 0);
			img.data[i * 4] = r;
			img.data[i * 4 + 1] = g;
			img.data[i * 4 + 2] = b;
			img.data[i * 4 + 3] = a;
		}
		hctx.putImageData(img, 0, 0);
	}

	function draw() {
		if (!canvasEl) return;
		const dpr = window.devicePixelRatio || 1;
		canvasEl.width = Math.round(viewW * dpr);
		canvasEl.height = Math.round(viewH * dpr);
		const ctx = canvasEl.getContext('2d');
		if (!ctx) return;

		ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
		ctx.fillStyle = '#09101d';
		ctx.fillRect(0, 0, viewW, viewH);

		const { scale, ox, oy } = transform;
		const wPx = layout.widthM * scale;
		const hPx = layout.heightM * scale;

		// Venue ground
		ctx.fillStyle = '#111a2d';
		ctx.fillRect(ox, oy, wPx, hPx);

		// 5 m metric grid
		ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
		ctx.lineWidth = 1;
		for (let x = 0; x <= layout.widthM; x += 5) {
			const sx = ox + x * scale;
			ctx.beginPath();
			ctx.moveTo(sx, oy);
			ctx.lineTo(sx, oy + hPx);
			ctx.stroke();
		}
		for (let y = 0; y <= layout.heightM; y += 5) {
			const sy = oy + y * scale;
			ctx.beginPath();
			ctx.moveTo(ox, sy);
			ctx.lineTo(ox + wPx, sy);
			ctx.stroke();
		}

		// Ice hazard zones
		for (const hz of layout.hazardZones) {
			const x = ox + hz.x * scale;
			const y = oy + hz.y * scale;
			const w = hz.w * scale;
			const h = hz.h * scale;
			ctx.save();
			ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
			ctx.strokeStyle = 'rgba(56, 189, 248, 0.5)';
			ctx.setLineDash([5, 4]);
			ctx.lineWidth = 1.5;
			ctx.fillRect(x, y, w, h);
			ctx.strokeRect(x, y, w, h);
			ctx.clip();
			ctx.strokeStyle = 'rgba(125, 211, 252, 0.14)';
			ctx.setLineDash([]);
			for (let i = -h; i < w + h; i += 14) {
				ctx.beginPath();
				ctx.moveTo(x + i, y);
				ctx.lineTo(x + i + h, y + h);
				ctx.stroke();
			}
			ctx.restore();
			ctx.fillStyle = '#7dd3fc';
			ctx.font = '600 10px Inter, sans-serif';
			ctx.fillText(`ICE ${Math.round(hz.speedMultiplier * 100)}% speed`, x + 6, y + 14);
		}

		// Live density heatmap overlay
		if (showHeatmap && heatCanvas) {
			ctx.save();
			ctx.imageSmoothingEnabled = true;
			ctx.drawImage(heatCanvas, ox, oy, wPx, hPx);
			ctx.restore();
		}

		// Perimeter border
		ctx.strokeStyle = 'rgba(203, 213, 225, 0.4)';
		ctx.lineWidth = 2;
		ctx.strokeRect(ox, oy, wPx, hPx);

		// Heater 2.5m clearance rings drawn beneath obstacles
		for (const obs of layout.obstacles) {
			if (obs.type !== 'heater_tent') continue;
			const pad = 2.5 * scale;
			ctx.save();
			ctx.strokeStyle = violatingIds.has(obs.id)
				? 'rgba(239, 68, 68, 0.85)'
				: 'rgba(249, 115, 22, 0.55)';
			ctx.fillStyle = 'rgba(249, 115, 22, 0.06)';
			ctx.setLineDash([4, 4]);
			ctx.lineWidth = 1.5;
			ctx.beginPath();
			ctx.roundRect(
				ox + obs.x * scale - pad,
				oy + obs.y * scale - pad,
				obs.w * scale + pad * 2,
				obs.h * scale + pad * 2,
				8
			);
			ctx.fill();
			ctx.stroke();
			ctx.restore();
		}

		// Obstacles
		for (const obs of layout.obstacles) {
			const x = ox + obs.x * scale;
			const y = oy + obs.y * scale;
			const w = obs.w * scale;
			const h = obs.h * scale;
			const isSelected = obs.id === selectedId;
			const isBad = violatingIds.has(obs.id);

			const palette = {
				stall: { fill: '#92400e', stroke: '#f59e0b' },
				heater_tent: { fill: '#9a3412', stroke: '#fb923c' },
				stage: { fill: '#3730a3', stroke: '#818cf8' },
				barricade: { fill: '#334155', stroke: '#94a3b8' }
			}[obs.type];

			ctx.save();
			if (isBad) {
				ctx.shadowColor = '#ef4444';
				ctx.shadowBlur = 14;
			}
			ctx.fillStyle = palette.fill;
			ctx.strokeStyle = isBad ? '#ef4444' : isSelected ? '#38bdf8' : palette.stroke;
			ctx.lineWidth = isBad || isSelected ? 2.5 : 1.5;
			ctx.beginPath();
			ctx.roundRect(x, y, w, h, 4);
			ctx.fill();
			ctx.stroke();
			ctx.restore();

			// Label
			if (w > 26 && h > 16) {
				ctx.fillStyle = '#f8fafc';
				ctx.font = '600 10px Inter, sans-serif';
				ctx.textAlign = 'center';
				ctx.textBaseline = 'middle';
				ctx.fillText(obs.label.slice(0, 16), x + w / 2, y + h / 2);
				ctx.textAlign = 'start';
				ctx.textBaseline = 'alphabetic';
			}
		}

		// Exits on perimeter
		const closedSet = new Set(layout.scenario.closedExitIds);
		for (const ex of layout.exits) {
			const closed = closedSet.has(ex.id);
			const bad = violatingIds.has(ex.id);
			const cx = ox + ex.x * scale;
			const cy = oy + ex.y * scale;
			const vertical = ex.edge === 'east' || ex.edge === 'west';
			const ew = vertical ? 10 : ex.widthM * scale;
			const eh = vertical ? ex.widthM * scale : 10;

			ctx.save();
			if (bad) {
				ctx.shadowColor = '#ef4444';
				ctx.shadowBlur = 14;
			}
			ctx.fillStyle = closed ? '#475569' : ex.isEmergency ? '#06b6d4' : '#10b981';
			ctx.strokeStyle = bad ? '#ef4444' : '#e2e8f0';
			ctx.lineWidth = bad ? 2.5 : 1.5;
			ctx.fillRect(cx - ew / 2, cy - eh / 2, ew, eh);
			ctx.strokeRect(cx - ew / 2, cy - eh / 2, ew, eh);
			ctx.restore();

			ctx.fillStyle = closed ? '#fca5a5' : '#e2e8f0';
			ctx.font = '600 10px JetBrains Mono, monospace';
			ctx.textAlign = 'center';
			const labelY = ex.edge === 'south' ? cy + 20 : cy - 12;
			ctx.fillText(
				`${ex.id.toUpperCase()}${ex.isEmergency ? ' ★' : ''}${closed ? ' CLOSED' : ''}`,
				ex.edge === 'west' ? cx + 28 : ex.edge === 'east' ? cx - 28 : cx,
				labelY
			);
			ctx.textAlign = 'start';
		}

		// Dimensions footer
		ctx.fillStyle = 'rgba(148, 163, 184, 0.65)';
		ctx.font = '500 10px JetBrains Mono, monospace';
		ctx.fillText(`${layout.widthM} m × ${layout.heightM} m  |  Snap: 0.5 m`, ox, oy - 10);
	}

	function pointerToVenue(e: PointerEvent): { x: number; y: number } {
		const rect = canvasEl!.getBoundingClientRect();
		const sx = e.clientX - rect.left;
		const sy = e.clientY - rect.top;
		return {
			x: (sx - transform.ox) / transform.scale,
			y: (sy - transform.oy) / transform.scale
		};
	}

	function handlePointerDown(e: PointerEvent) {
		const { x, y } = pointerToVenue(e);

		// Check exit click toggle
		for (const ex of layout.exits) {
			if (Math.hypot(x - ex.x, y - ex.y) <= Math.max(2.6, ex.widthM * 0.55)) {
				onToggleExit(ex.id);
				return;
			}
		}

		// Check obstacle hit (topmost first)
		for (let i = layout.obstacles.length - 1; i >= 0; i--) {
			const obs = layout.obstacles[i];
			if (x >= obs.x && x <= obs.x + obs.w && y >= obs.y && y <= obs.y + obs.h) {
				onSelect(obs.id);
				dragging = { id: obs.id, offX: x - obs.x, offY: y - obs.y };
				canvasEl?.setPointerCapture(e.pointerId);
				return;
			}
		}

		onSelect(null);
	}

	function handlePointerMove(e: PointerEvent) {
		if (!dragging) return;
		const { x, y } = pointerToVenue(e);
		const snap = (v: number) => Math.round(v * 2) / 2;
		const next = structuredClone(layout);
		const obs = next.obstacles.find((o) => o.id === dragging!.id);
		if (!obs) return;
		obs.x = Math.max(0.5, Math.min(layout.widthM - obs.w - 0.5, snap(x - dragging.offX)));
		obs.y = Math.max(0.5, Math.min(layout.heightM - obs.h - 0.5, snap(y - dragging.offY)));
		onLayoutChange(next);
	}

	function handlePointerUp(e: PointerEvent) {
		if (!dragging) return;
		dragging = null;
		try {
			canvasEl?.releasePointerCapture(e.pointerId);
		} catch {
			// ignore if already released
		}
	}

	function updateObstacleSize(field: 'w' | 'h', val: number) {
		if (!selectedObstacle) return;
		const next = structuredClone(layout);
		const target = next.obstacles.find((o) => o.id === selectedObstacle.id);
		if (!target) return;
		target[field] = val;
		target.x = Math.min(target.x, layout.widthM - target.w - 0.5);
		target.y = Math.min(target.y, layout.heightM - target.h - 0.5);
		onLayoutChange(next);
	}

	onMount(() => {
		const ro = new ResizeObserver((entries) => {
			for (const entry of entries) {
				viewW = Math.max(300, entry.contentRect.width);
				viewH = Math.max(240, entry.contentRect.height);
			}
		});
		if (containerEl) ro.observe(containerEl);
		return () => ro.disconnect();
	});

	$effect(() => {
		// Re-rasterize heatmap when data changes
		void heatmap;
		void layout.widthM;
		void layout.heightM;
		rebuildHeatmapCanvas();
		draw();
	});

	$effect(() => {
		void layout;
		void violations;
		void selectedId;
		void showHeatmap;
		void viewW;
		void viewH;
		draw();
	});
</script>

<div class="editor-wrap" bind:this={containerEl}>
	<canvas
		bind:this={canvasEl}
		class="editor-canvas"
		onpointerdown={handlePointerDown}
		onpointermove={handlePointerMove}
		onpointerup={handlePointerUp}
		onpointercancel={handlePointerUp}
	></canvas>

	<!-- Top-left quick tools -->
	<div class="toolbar">
		<button class="tool-btn" onclick={() => onAddObstacle('stall')}>+ Stall</button>
		<button class="tool-btn" onclick={() => onAddObstacle('heater_tent')}>+ Heater Tent</button>
		<button class="tool-btn" onclick={() => onAddObstacle('barricade')}>+ Barricade</button>
		<label class="toggle">
			<input type="checkbox" bind:checked={showHeatmap} />
			<span>Live Heatmap</span>
		</label>
	</div>

	<!-- Legend -->
	<div class="legend">
		<span>Low</span>
		<div class="bar"></div>
		<span>&gt; 4 ppl/m² Crush</span>
	</div>

	<!-- Selected item floating inspector -->
	{#if selectedObstacle}
		<div class="inspector">
			<div class="ins-head">
				<strong>{selectedObstacle.label}</strong>
				<span class="mono tag">{selectedObstacle.id}</span>
			</div>
			<label class="ins-row">
				<span>Width ({selectedObstacle.w.toFixed(1)} m)</span>
				<input
					type="range"
					min="1"
					max="24"
					step="0.5"
					value={selectedObstacle.w}
					oninput={(e) =>
						updateObstacleSize('w', parseFloat((e.currentTarget as HTMLInputElement).value))}
				/>
			</label>
			<label class="ins-row">
				<span>Depth ({selectedObstacle.h.toFixed(1)} m)</span>
				<input
					type="range"
					min="1"
					max="14"
					step="0.5"
					value={selectedObstacle.h}
					oninput={(e) =>
						updateObstacleSize('h', parseFloat((e.currentTarget as HTMLInputElement).value))}
				/>
			</label>
			<button class="del-btn" onclick={() => onDeleteObstacle(selectedObstacle.id)}>
				Remove Obstacle
			</button>
		</div>
	{/if}

	<div class="hint">Drag stalls to test crowd risk live · Click any exit gate to close/open</div>
</div>

<style>
	.editor-wrap {
		position: relative;
		width: 100%;
		height: 100%;
		overflow: hidden;
	}

	.editor-canvas {
		width: 100%;
		height: 100%;
		display: block;
		touch-action: none;
		cursor: grab;
	}

	.editor-canvas:active {
		cursor: grabbing;
	}

	.toolbar {
		position: absolute;
		top: 12px;
		left: 12px;
		display: flex;
		align-items: center;
		gap: 6px;
		background: var(--bg-panel);
		border: 1px solid var(--border);
		border-radius: 10px;
		padding: 6px 8px;
		backdrop-filter: blur(8px);
	}

	.tool-btn {
		padding: 5px 9px;
		border-radius: 6px;
		background: var(--bg-elevated);
		border: 1px solid var(--border);
		font-size: 11px;
		font-weight: 600;
	}

	.tool-btn:hover {
		border-color: var(--accent-amber);
	}

	.toggle {
		display: flex;
		align-items: center;
		gap: 5px;
		font-size: 11px;
		color: var(--text-secondary);
		padding-left: 6px;
		cursor: pointer;
	}

	.legend {
		position: absolute;
		bottom: 14px;
		left: 14px;
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 6px 10px;
		border-radius: 8px;
		background: var(--bg-panel);
		border: 1px solid var(--border);
		font-size: 11px;
		color: var(--text-secondary);
	}

	.bar {
		width: 100px;
		height: 8px;
		border-radius: 4px;
		background: linear-gradient(90deg, #10b981, #f59e0b, #ef4444, #991b1b);
	}

	.inspector {
		position: absolute;
		top: 12px;
		right: 12px;
		width: 210px;
		background: var(--bg-panel);
		border: 1px solid var(--border-strong);
		border-radius: 10px;
		padding: 10px 12px;
		display: flex;
		flex-direction: column;
		gap: 8px;
		backdrop-filter: blur(10px);
	}

	.ins-head {
		display: flex;
		justify-content: space-between;
		align-items: center;
		font-size: 12px;
	}

	.tag {
		color: var(--accent-cyan);
		font-size: 10px;
	}

	.ins-row {
		display: flex;
		flex-direction: column;
		gap: 3px;
		font-size: 11px;
		color: var(--text-secondary);
	}

	.del-btn {
		background: rgba(239, 68, 68, 0.14);
		border: 1px solid rgba(239, 68, 68, 0.4);
		color: #fca5a5;
		padding: 5px;
		border-radius: 6px;
		font-size: 11px;
		font-weight: 600;
	}

	.hint {
		position: absolute;
		bottom: 14px;
		right: 14px;
		font-size: 11px;
		color: var(--text-muted);
		pointer-events: none;
	}
</style>