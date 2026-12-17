<script lang="ts">
	import { onMount } from 'svelte';
	import { cloneLayout } from '#lib/data/presets.js';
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

	const isWaterfront = $derived(layout.id === 'nye-waterfront');
	const violatingIds = $derived(new Set(violations.flatMap((v) => v.objectIds)));
	const selectedObstacle = $derived(layout.obstacles.find((o) => o.id === selectedId) ?? null);

	const transform = $derived.by(() => {
		const padTop = isWaterfront ? 68 : 42;
		const padSide = 44;
		const padBottom = 46;
		const scale = Math.min(
			(viewW - padSide * 2) / layout.widthM,
			(viewH - padTop - padBottom) / layout.heightM
		);
		const ox = (viewW - layout.widthM * scale) / 2;
		const oy = padTop + (viewH - padTop - padBottom - layout.heightM * scale) / 2;
		return { scale: Math.max(2, scale), ox, oy };
	});

	function densityColor(v: number): [number, number, number, number] {
		if (v < 0.8) return [0, 0, 0, 0];
		if (v < 1.8) {
			const t = (v - 0.8) / 1.0;
			return [16, 185, 129, Math.round(45 + t * 85)];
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

	function rectClosestPair(a: Obstacle, b: Obstacle) {
		const ax =
			a.x + a.w < b.x
				? a.x + a.w
				: b.x + b.w < a.x
					? a.x
					: (Math.max(a.x, b.x) + Math.min(a.x + a.w, b.x + b.w)) / 2;
		const ay =
			a.y + a.h < b.y
				? a.y + a.h
				: b.y + b.h < a.y
					? a.y
					: (Math.max(a.y, b.y) + Math.min(a.y + a.h, b.y + b.h)) / 2;
		const bx = b.x + b.w < a.x ? b.x + b.w : a.x + a.w < b.x ? b.x : ax;
		const by = b.y + b.h < a.y ? b.y + b.h : a.y + a.h < b.y ? b.y : ay;
		return { ax, ay, bx, by, dist: Math.hypot(bx - ax, by - ay) };
	}

	function draw() {
		if (!canvasEl) return;
		const dpr = window.devicePixelRatio || 1;
		canvasEl.width = Math.round(viewW * dpr);
		canvasEl.height = Math.round(viewH * dpr);
		const ctx = canvasEl.getContext('2d');
		if (!ctx) return;

		ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
		ctx.fillStyle = '#080e1a';
		ctx.fillRect(0, 0, viewW, viewH);

		const { scale, ox, oy } = transform;
		const wPx = layout.widthM * scale;
		const hPx = layout.heightM * scale;

		// North harbor water strip for NYE Waterfront preset
		if (isWaterfront) {
			const waterH = Math.min(oy, 52);
			const wg = ctx.createLinearGradient(0, oy - waterH, 0, oy);
			wg.addColorStop(0, '#041226');
			wg.addColorStop(1, '#0b2a4a');
			ctx.fillStyle = wg;
			ctx.fillRect(ox - 12, oy - waterH, wPx + 24, waterH);

			ctx.strokeStyle = 'rgba(125, 211, 252, 0.16)';
			ctx.lineWidth = 1;
			for (let r = 0; r < 5; r++) {
				const ry = oy - 8 - r * 8;
				ctx.beginPath();
				ctx.moveTo(ox + (r % 2) * 18, ry);
				ctx.lineTo(ox + wPx - ((r + 1) % 2) * 24, ry);
				ctx.stroke();
			}

			ctx.fillStyle = 'rgba(125, 211, 252, 0.72)';
			ctx.font = '600 10px JetBrains Mono, monospace';
			ctx.textAlign = 'center';
			ctx.fillText('≈  HARBOR WATERFRONT · FIREWORKS VIEW NORTH  ≈', ox + wPx / 2, oy - 14);
			ctx.textAlign = 'start';
		}

		// Venue plaza ground
		ctx.fillStyle = '#131d31';
		ctx.fillRect(ox, oy, wPx, hPx);

		// Waterfront timber boardwalk promenade along north edge + central avenue tint
		if (isWaterfront) {
			const boardH = 10 * scale;
			ctx.fillStyle = 'rgba(120, 74, 42, 0.22)';
			ctx.fillRect(ox, oy, wPx, boardH);
			ctx.strokeStyle = 'rgba(217, 155, 102, 0.12)';
			ctx.lineWidth = 1;
			for (let x = 0; x <= layout.widthM; x += 2) {
				ctx.beginPath();
				ctx.moveTo(ox + x * scale, oy);
				ctx.lineTo(ox + x * scale, oy + boardH);
				ctx.stroke();
			}

			ctx.fillStyle = 'rgba(248, 250, 252, 0.03)';
			ctx.fillRect(ox + 30 * scale, oy + boardH, 20 * scale, hPx - boardH);

			ctx.fillStyle = 'rgba(226, 232, 240, 0.26)';
			ctx.font = '600 10px Inter, sans-serif';
			ctx.textAlign = 'center';
			ctx.fillText('FIREWORKS VIEWING PLAZA', ox + 40 * scale, oy + 13.5 * scale);
			ctx.textAlign = 'start';
		}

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
			ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
			ctx.setLineDash([5, 4]);
			ctx.lineWidth = 1.5;
			ctx.fillRect(x, y, w, h);
			ctx.strokeRect(x, y, w, h);
			ctx.clip();
			ctx.strokeStyle = 'rgba(125, 211, 252, 0.16)';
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
			ctx.fillText(`WEST PIER ICE · ${Math.round(hz.speedMultiplier * 100)}% speed`, x + 6, y + 14);
		}

		// Live density heatmap overlay
		if (showHeatmap && heatCanvas) {
			ctx.save();
			ctx.imageSmoothingEnabled = true;
			ctx.drawImage(heatCanvas, ox, oy, wPx, hPx);
			ctx.restore();
		}

		// Subtle festoon string-light guide lines across waterfront alley
		if (isWaterfront) {
			const leftStalls = ['st1', 'st2', 'st3'];
			ctx.save();
			ctx.strokeStyle = 'rgba(253, 224, 71, 0.2)';
			ctx.setLineDash([2, 6]);
			ctx.lineWidth = 1.2;
			leftStalls.forEach((lid, i) => {
				const l = layout.obstacles.find((o) => o.id === lid);
				const r = layout.obstacles.find((o) => o.id === ['st4', 'st5', 'st6'][i]);
				if (!l || !r) return;
				ctx.beginPath();
				ctx.moveTo(ox + (l.x + l.w) * scale, oy + (l.y + l.h / 2) * scale);
				ctx.lineTo(ox + r.x * scale, oy + (r.y + r.h / 2) * scale);
				ctx.stroke();
			});
			ctx.restore();
		}

		// Perimeter border & harbor bollards
		ctx.strokeStyle = isWaterfront ? 'rgba(217, 155, 102, 0.5)' : 'rgba(203, 213, 225, 0.4)';
		ctx.lineWidth = 2;
		ctx.strokeRect(ox, oy, wPx, hPx);
		if (isWaterfront) {
			ctx.fillStyle = '#fbbf24';
			for (let x = 4; x < layout.widthM; x += 8) {
				ctx.beginPath();
				ctx.arc(ox + x * scale, oy, 2.5, 0, Math.PI * 2);
				ctx.fill();
			}
		}

		// Heater 2.5 m clearance rings beneath obstacles
		for (const obs of layout.obstacles) {
			if (obs.type !== 'heater_tent') continue;
			const pad = 2.5 * scale;
			ctx.save();
			ctx.strokeStyle = violatingIds.has(obs.id)
				? 'rgba(239, 68, 68, 0.9)'
				: 'rgba(249, 115, 22, 0.55)';
			ctx.fillStyle = 'rgba(249, 115, 22, 0.07)';
			ctx.setLineDash([4, 4]);
			ctx.lineWidth = 1.5;
			ctx.beginPath();
			ctx.roundRect(
				ox + obs.x * scale - pad,
				oy + obs.y * scale - pad,
				obs.w * scale + pad * 2,
				obs.h * scale + pad * 2,
				10
			);
			ctx.fill();
			ctx.stroke();
			ctx.restore();
		}

		// Live aisle / heater violation lines matching Cedar thresholds
		for (let i = 0; i < layout.obstacles.length; i++) {
			for (let j = i + 1; j < layout.obstacles.length; j++) {
				const a = layout.obstacles[i];
				const b = layout.obstacles[j];
				const pair = rectClosestPair(a, b);
				const isHeaterPair = a.type === 'heater_tent' || b.type === 'heater_tent';
				const limit = isHeaterPair ? 2.5 : 3.0;
				if (pair.dist < limit) {
					ctx.save();
					ctx.strokeStyle = '#ef4444';
					ctx.lineWidth = 2;
					ctx.setLineDash([3, 3]);
					ctx.beginPath();
					ctx.moveTo(ox + pair.ax * scale, oy + pair.ay * scale);
					ctx.lineTo(ox + pair.bx * scale, oy + pair.by * scale);
					ctx.stroke();
					ctx.setLineDash([]);
					const mx = ox + ((pair.ax + pair.bx) / 2) * scale;
					const my = oy + ((pair.ay + pair.by) / 2) * scale;
					ctx.fillStyle = '#7f1d1d';
					ctx.fillRect(mx - 19, my - 8, 38, 16);
					ctx.fillStyle = '#fecaca';
					ctx.font = '700 9px JetBrains Mono, monospace';
					ctx.textAlign = 'center';
					ctx.textBaseline = 'middle';
					ctx.fillText(`${pair.dist.toFixed(1)}m`, mx, my);
					ctx.restore();
				}
			}
		}

		// Obstacles with chalet/stage/gazebo architectural styling
		const paletteMap: Record<Obstacle['type'], { fill: string; stroke: string; stripe: string }> = {
			stall: { fill: '#7c2d12', stroke: '#f59e0b', stripe: 'rgba(254, 243, 199, 0.16)' },
			heater_tent: { fill: '#9a3412', stroke: '#fb923c', stripe: 'rgba(253, 186, 116, 0.25)' },
			stage: { fill: '#312e81', stroke: '#818cf8', stripe: 'rgba(165, 180, 252, 0.2)' },
			barricade: { fill: '#334155', stroke: '#cbd5e1', stripe: 'rgba(248, 250, 252, 0.2)' }
		};

		for (const obs of layout.obstacles) {
			const x = ox + obs.x * scale;
			const y = oy + obs.y * scale;
			const w = obs.w * scale;
			const h = obs.h * scale;
			const isSelected = obs.id === selectedId;
			const isBad = violatingIds.has(obs.id);
			const palette = paletteMap[obs.type];

			ctx.save();
			if (isBad) {
				ctx.shadowColor = '#ef4444';
				ctx.shadowBlur = 14;
			}
			ctx.fillStyle = palette.fill;
			ctx.strokeStyle = isBad ? '#ef4444' : isSelected ? '#38bdf8' : palette.stroke;
			ctx.lineWidth = isBad || isSelected ? 2.5 : 1.5;
			ctx.beginPath();
			ctx.roundRect(x, y, w, h, obs.type === 'heater_tent' ? 10 : 4);
			ctx.fill();

			if (obs.type === 'stall') {
				ctx.strokeStyle = palette.stripe;
				ctx.lineWidth = 1;
				ctx.beginPath();
				ctx.moveTo(x + 2, y + h / 2);
				ctx.lineTo(x + w - 2, y + h / 2);
				ctx.stroke();
				for (let sx = x + 6; sx < x + w - 4; sx += 10) {
					ctx.fillStyle = palette.stripe;
					ctx.fillRect(sx, y + 1, 4, h - 2);
				}
			} else if (obs.type === 'heater_tent') {
				ctx.fillStyle = 'rgba(254, 215, 170, 0.35)';
				ctx.beginPath();
				ctx.arc(x + w / 2, y + h / 2, Math.min(w, h) * 0.24, 0, Math.PI * 2);
				ctx.fill();
			} else if (obs.type === 'stage') {
				ctx.fillStyle = palette.stripe;
				ctx.fillRect(x + 4, y + 3, w - 8, 5);
			}

			ctx.stroke();
			ctx.restore();

			if (w > 26 && h > 16) {
				ctx.fillStyle = '#f8fafc';
				ctx.font = '600 10px Inter, sans-serif';
				ctx.textAlign = 'center';
				ctx.textBaseline = 'middle';
				ctx.fillText(obs.label.slice(0, 18), x + w / 2, y + h / 2);
				ctx.textAlign = 'start';
				ctx.textBaseline = 'alphabetic';
			}
		}

		// Exit gates anchored on perimeter edges
		const closedSet = new Set(layout.scenario.closedExitIds);
		for (const ex of layout.exits) {
			const closed = closedSet.has(ex.id);
			const bad = violatingIds.has(ex.id);
			const cx = ox + ex.x * scale;
			const cy = oy + ex.y * scale;
			const vertical = ex.edge === 'east' || ex.edge === 'west';
			const ew = vertical ? 11 : ex.widthM * scale;
			const eh = vertical ? ex.widthM * scale : 11;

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
			ctx.font = '700 10px JetBrains Mono, monospace';
			ctx.textAlign = 'center';
			const labelX = ex.edge === 'west' ? cx + 34 : ex.edge === 'east' ? cx - 34 : cx;
			const labelY = ex.edge === 'south' ? cy + 20 : cy - 16;
			ctx.fillText(
				`${ex.id.toUpperCase()}${ex.isEmergency ? ' ★' : ''}${closed ? ' CLOSED' : ''}`,
				labelX,
				labelY
			);
			ctx.textAlign = 'start';
		}

		ctx.fillStyle = 'rgba(148, 163, 184, 0.72)';
		ctx.font = '500 10px JetBrains Mono, monospace';
		ctx.fillText(`${layout.widthM} m × ${layout.heightM} m  |  Snap: 0.5 m`, ox, oy + hPx + 34);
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

		for (const ex of layout.exits) {
			if (Math.hypot(x - ex.x, y - ex.y) <= Math.max(2.6, ex.widthM * 0.55)) {
				onToggleExit(ex.id);
				return;
			}
		}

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
		const next = cloneLayout(layout);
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
			// already released
		}
	}

	function updateObstacleSize(field: 'w' | 'h', val: number) {
		if (!selectedObstacle) return;
		const next = cloneLayout(layout);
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

	<div class="toolbar">
		<button class="tool-btn" onclick={() => onAddObstacle('stall')}>+ Stall</button>
		<button class="tool-btn" onclick={() => onAddObstacle('heater_tent')}>+ Heater Tent</button>
		<button class="tool-btn" onclick={() => onAddObstacle('barricade')}>+ Barricade</button>
		<label class="toggle">
			<input type="checkbox" bind:checked={showHeatmap} />
			<span>Live Heatmap</span>
		</label>
	</div>

	<div class="legend">
		<span>Low</span>
		<div class="bar"></div>
		<span>&gt; 4 ppl/m² Crush</span>
	</div>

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