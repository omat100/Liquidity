<script lang="ts">
	import { onMount } from 'svelte';
	import * as THREE from 'three';
	import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
	import type { CameraSyncState, ReplayData, VenueLayout } from '#lib/types/markettwin.js';

	interface Props {
		layout: VenueLayout;
		replay: ReplayData | null;
		heatmap: Float32Array;
		playheadSec: number;
		showHeatmap?: boolean;
		label?: string;
		cameraSyncState?: CameraSyncState | null;
		onCameraMove?: (state: { pos: [number, number, number]; target: [number, number, number] }) => void;
	}

	let {
		layout,
		replay,
		heatmap,
		playheadSec,
		showHeatmap = true,
		label,
		cameraSyncState = null,
		onCameraMove
	}: Props = $props();

	let hostEl: HTMLDivElement | undefined = $state();

	let renderer: THREE.WebGLRenderer | null = null;
	let scene: THREE.Scene | null = null;
	let camera: THREE.PerspectiveCamera | null = null;
	let controls: OrbitControls | null = null;
	let venueGroup: THREE.Group | null = null;
	let heatMesh: THREE.Mesh | null = null;
	let heatTex: THREE.CanvasTexture | null = null;
	let crowdMesh: THREE.InstancedMesh | null = null;
	let snowPoints: THREE.Points | null = null;
	let heaterLights: THREE.PointLight[] = [];
	let applyingSync = false;
	let rafId = 0;

	const MAX_INSTANCES = 2000;
	const dummy = new THREE.Object3D();
	const colorTmp = new THREE.Color();
	const colGreen = new THREE.Color('#22c55e');
	const colAmber = new THREE.Color('#f59e0b');
	const colRed = new THREE.Color('#ef4444');

	// Track latest reactive values for rAF loop
	let latestPlayhead = 0;
	let latestReplay: ReplayData | null = null;
	let latestWeather: VenueLayout['scenario']['weather'] = 'icy_rain';

	$effect(() => {
		latestPlayhead = playheadSec;
		latestReplay = replay;
		latestWeather = layout.scenario.weather;
	});

	function createHeatmapCanvas(data: Float32Array, w: number, h: number): HTMLCanvasElement {
		const c = document.createElement('canvas');
		c.width = w;
		c.height = h;
		const ctx = c.getContext('2d')!;
		const img = ctx.createImageData(w, h);
		for (let i = 0; i < w * h; i++) {
			const v = data[i] ?? 0;
			let r = 0, g = 0, b = 0, a = 0;
			if (v >= 0.8 && v < 1.8) {
				const t = v - 0.8;
				r = 16; g = 185; b = 129; a = Math.round(35 + t * 85);
			} else if (v >= 1.8 && v < 3.0) {
				const t = (v - 1.8) / 1.2;
				r = Math.round(16 + t * 229);
				g = Math.round(185 - t * 27);
				b = Math.round(129 - t * 118);
				a = Math.round(120 + t * 50);
			} else if (v >= 3.0 && v < 4.2) {
				const t = (v - 3.0) / 1.2;
				r = Math.round(245 - t * 6);
				g = Math.round(158 - t * 90);
				b = Math.round(11 + t * 57);
				a = Math.round(170 + t * 55);
			} else if (v >= 4.2) {
				r = 220; g = 38; b = 38; a = 225;
			}
			img.data[i * 4] = r;
			img.data[i * 4 + 1] = g;
			img.data[i * 4 + 2] = b;
			img.data[i * 4 + 3] = a;
		}
		ctx.putImageData(img, 0, 0);
		return c;
	}

	function rebuildSceneGeometry() {
		if (!scene || !venueGroup) return;
		while (venueGroup.children.length > 0) {
			const child = venueGroup.children.pop()!;
			child.traverse((obj) => {
				if ((obj as THREE.Mesh).geometry) (obj as THREE.Mesh).geometry.dispose();
				const mat = (obj as THREE.Mesh).material;
				if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
				else if (mat) mat.dispose();
			});
		}
		heaterLights = [];

		const halfW = layout.widthM / 2;
		const halfH = layout.heightM / 2;

		// Snowy dark plaza ground
		const groundGeo = new THREE.PlaneGeometry(layout.widthM, layout.heightM);
		groundGeo.rotateX(-Math.PI / 2);
		const groundMat = new THREE.MeshStandardMaterial({
			color: '#182235',
			roughness: 0.88,
			metalness: 0.08
		});
		const ground = new THREE.Mesh(groundGeo, groundMat);
		ground.receiveShadow = true;
		venueGroup.add(ground);

		// Subtle outer apron snow ring
		const outerGeo = new THREE.PlaneGeometry(layout.widthM + 40, layout.heightM + 40);
		outerGeo.rotateX(-Math.PI / 2);
		const outerMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.95 });
		const outer = new THREE.Mesh(outerGeo, outerMat);
		outer.position.y = -0.04;
		venueGroup.add(outer);

		// Perimeter fence curb
		const fenceMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.6 });
		const borderEdges = [
			[layout.widthM, 0.7, 0.4, 0, 0.35, -halfH],
			[layout.widthM, 0.7, 0.4, 0, 0.35, halfH],
			[0.4, 0.7, layout.heightM, -halfW, 0.35, 0],
			[0.4, 0.7, layout.heightM, halfW, 0.35, 0]
		];
		for (const [w, h, d, x, y, z] of borderEdges) {
			const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), fenceMat);
			m.position.set(x, y, z);
			venueGroup.add(m);
		}

		// Ice hazard patches with glossy wet sheen
		for (const hz of layout.hazardZones) {
			const geo = new THREE.PlaneGeometry(hz.w, hz.h);
			geo.rotateX(-Math.PI / 2);
			const mat = new THREE.MeshStandardMaterial({
				color: '#38bdf8',
				transparent: true,
				opacity: 0.24,
				roughness: 0.14,
				metalness: 0.55,
				emissive: '#0284c7',
				emissiveIntensity: 0.25
			});
			const mesh = new THREE.Mesh(geo, mat);
			mesh.position.set(hz.x + hz.w / 2 - halfW, 0.03, hz.y + hz.h / 2 - halfH);
			venueGroup.add(mesh);
		}

		// Floating heatmap decal texture
		heatTex?.dispose();
		const gw = Math.round(layout.widthM);
		const gh = Math.round(layout.heightM);
		heatTex = new THREE.CanvasTexture(createHeatmapCanvas(heatmap, gw, gh));
		heatTex.minFilter = THREE.LinearFilter;
		heatTex.magFilter = THREE.LinearFilter;
		const hGeo = new THREE.PlaneGeometry(layout.widthM, layout.heightM);
		hGeo.rotateX(-Math.PI / 2);
		const hMat = new THREE.MeshBasicMaterial({
			map: heatTex,
			transparent: true,
			opacity: 0.72,
			depthWrite: false
		});
		heatMesh = new THREE.Mesh(hGeo, hMat);
		heatMesh.position.y = 0.08;
		heatMesh.visible = showHeatmap;
		venueGroup.add(heatMesh);

		// Obstacles (stalls, heater tents, stage, barricades)
		let pointLightCount = 0;
		for (const obs of layout.obstacles) {
			const cx = obs.x + obs.w / 2 - halfW;
			const cz = obs.y + obs.h / 2 - halfH;

			if (obs.type === 'stall') {
				// Timber base
				const body = new THREE.Mesh(
					new THREE.BoxGeometry(obs.w, 2.4, obs.h),
					new THREE.MeshStandardMaterial({ color: '#5c3a21', roughness: 0.85 })
				);
				body.position.set(cx, 1.2, cz);
				venueGroup.add(body);

				// Warm snow-dusted roof awning
				const roof = new THREE.Mesh(
					new THREE.BoxGeometry(obs.w + 0.6, 0.45, obs.h + 0.6),
					new THREE.MeshStandardMaterial({
						color: '#7c2d12',
						emissive: '#451a03',
						emissiveIntensity: 0.4,
						roughness: 0.6
					})
				);
				roof.position.set(cx, 2.65, cz);
				venueGroup.add(roof);

				// Warm festive lantern strip along front eaves
				const strip = new THREE.Mesh(
					new THREE.BoxGeometry(obs.w + 0.2, 0.16, 0.18),
					new THREE.MeshStandardMaterial({
						color: '#fde68a',
						emissive: '#fbbf24',
						emissiveIntensity: 2.0
					})
				);
				strip.position.set(cx, 2.35, cz + obs.h / 2 + 0.15);
				venueGroup.add(strip);
			} else if (obs.type === 'heater_tent') {
				const base = new THREE.Mesh(
					new THREE.ConeGeometry(Math.max(obs.w, obs.h) * 0.56, 3.6, 4),
					new THREE.MeshStandardMaterial({
						color: '#9a3412',
						emissive: '#ea580c',
						emissiveIntensity: 0.65,
						roughness: 0.65
					})
				);
				base.rotation.y = Math.PI / 4;
				base.position.set(cx, 1.8, cz);
				venueGroup.add(base);

				// Glowing ground warmth halo
				const haloGeo = new THREE.CircleGeometry(Math.max(obs.w, obs.h) * 0.85, 24);
				haloGeo.rotateX(-Math.PI / 2);
				const halo = new THREE.Mesh(
					haloGeo,
					new THREE.MeshBasicMaterial({
						color: '#fb923c',
						transparent: true,
						opacity: 0.22,
						depthWrite: false
					})
				);
				halo.position.set(cx, 0.1, cz);
				venueGroup.add(halo);

				// Keep real point lights capped for 60 FPS
				if (pointLightCount < 3) {
					const pl = new THREE.PointLight('#fb923c', 26, 22, 1.6);
					pl.position.set(cx, 3.2, cz);
					venueGroup.add(pl);
					heaterLights.push(pl);
					pointLightCount++;
				}
			} else if (obs.type === 'stage') {
				const deck = new THREE.Mesh(
					new THREE.BoxGeometry(obs.w, 1.2, obs.h),
					new THREE.MeshStandardMaterial({ color: '#1e1b4b', roughness: 0.6 })
				);
				deck.position.set(cx, 0.6, cz);
				venueGroup.add(deck);

				const screen = new THREE.Mesh(
					new THREE.BoxGeometry(obs.w * 0.9, 4.4, 0.5),
					new THREE.MeshStandardMaterial({
						color: '#312e81',
						emissive: '#6366f1',
						emissiveIntensity: 0.55
					})
				);
				screen.position.set(cx, 3.4, cz - obs.h / 2 + 0.6);
				venueGroup.add(screen);
			} else {
				const bar = new THREE.Mesh(
					new THREE.BoxGeometry(obs.w, 1.15, obs.h),
					new THREE.MeshStandardMaterial({
						color: '#64748b',
						metalness: 0.6,
						roughness: 0.35
					})
				);
				bar.position.set(cx, 0.58, cz);
				venueGroup.add(bar);
			}
		}

		// Exit portals
		const closedSet = new Set(layout.scenario.closedExitIds);
		for (const ex of layout.exits) {
			const closed = closedSet.has(ex.id);
			const color = closed ? '#ef4444' : ex.isEmergency ? '#22d3ee' : '#10b981';
			const cx = ex.x - halfW;
			const cz = ex.y - halfH;
			const vertical = ex.edge === 'east' || ex.edge === 'west';
			const bar = new THREE.Mesh(
				new THREE.BoxGeometry(vertical ? 0.65 : ex.widthM, 3.6, vertical ? ex.widthM : 0.65),
				new THREE.MeshStandardMaterial({
					color,
					emissive: color,
					emissiveIntensity: closed ? 0.45 : 0.95,
					transparent: true,
					opacity: closed ? 0.65 : 0.42
				})
			);
			bar.position.set(cx, 1.8, cz);
			venueGroup.add(bar);
		}
	}

	function updateHeatmapTexture() {
		if (!heatTex || !heatMesh) return;
		const gw = Math.round(layout.widthM);
		const gh = Math.round(layout.heightM);
		heatTex.image = createHeatmapCanvas(heatmap, gw, gh);
		heatTex.needsUpdate = true;
		heatMesh.visible = showHeatmap;
	}

	function updateCrowdInstances(timeSec: number) {
		if (!crowdMesh) return;
		const r = latestReplay;
		if (!r || r.numAgents === 0 || r.numFrames === 0) {
			crowdMesh.count = 0;
			return;
		}
		const count = Math.min(r.numAgents, MAX_INSTANCES);
		crowdMesh.count = count;

		const totalDur = Math.max(r.dtSec, (r.numFrames - 1) * r.dtSec);
		const tClamped = Math.min(timeSec, totalDur);
		const fFloat = tClamped / r.dtSec;
		const f0 = Math.min(r.numFrames - 1, Math.floor(fFloat));
		const f1 = Math.min(r.numFrames - 1, f0 + 1);
		const alpha = fFloat - f0;

		const stride = r.numAgents * 3;
		const base0 = f0 * stride;
		const base1 = f1 * stride;
		const halfW = r.widthM / 2;
		const halfH = r.heightM / 2;
		const frames = r.frames;

		for (let i = 0; i < count; i++) {
			const i3 = i * 3;
			const x0 = frames[base0 + i3];
			const y0 = frames[base0 + i3 + 1];
			const c0 = frames[base0 + i3 + 2];
			if (x0 < -100) {
				dummy.position.set(0, -10, 0);
				dummy.scale.set(0, 0, 0);
				dummy.updateMatrix();
				crowdMesh.setMatrixAt(i, dummy.matrix);
				continue;
			}
			const x1 = frames[base1 + i3];
			const y1 = frames[base1 + i3 + 1];
			const c1 = frames[base1 + i3 + 2];
			const x = x1 < -100 ? x0 : x0 + (x1 - x0) * alpha;
			const y = x1 < -100 ? y0 : y0 + (y1 - y0) * alpha;
			const c = x1 < -100 ? c0 : c0 + (c1 - c0) * alpha;

			dummy.position.set(x - halfW, 0, y - halfH);
			dummy.scale.set(1, 1, 1);
			dummy.updateMatrix();
			crowdMesh.setMatrixAt(i, dummy.matrix);

			if (c < 0.5) colorTmp.copy(colGreen).lerp(colAmber, c * 2);
			else colorTmp.copy(colAmber).lerp(colRed, (c - 0.5) * 2);
			crowdMesh.setColorAt(i, colorTmp);
		}
		crowdMesh.instanceMatrix.needsUpdate = true;
		if (crowdMesh.instanceColor) crowdMesh.instanceColor.needsUpdate = true;
	}

	onMount(() => {
		if (!hostEl) return;

		scene = new THREE.Scene();
		scene.background = new THREE.Color('#09101f');
		scene.fog = new THREE.FogExp2('#09101f', 0.0068);

		const w = hostEl.clientWidth || 800;
		const h = hostEl.clientHeight || 500;
		camera = new THREE.PerspectiveCamera(45, w / h, 0.5, 400);
		camera.position.set(0, 56, 62);

		renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
		renderer.setSize(w, h);
		renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
		hostEl.appendChild(renderer.domElement);

		controls = new OrbitControls(camera, renderer.domElement);
		controls.enableDamping = true;
		controls.dampingFactor = 0.08;
		controls.maxPolarAngle = Math.PI * 0.48;
		controls.minDistance = 14;
		controls.maxDistance = 160;
		controls.target.set(0, 0, 2);
		controls.addEventListener('change', () => {
			if (applyingSync || !onCameraMove || !camera || !controls) return;
			onCameraMove({
				pos: [camera.position.x, camera.position.y, camera.position.z],
				target: [controls.target.x, controls.target.y, controls.target.z]
			});
		});

		// Cool moonlight + ambient fill
		scene.add(new THREE.AmbientLight('#8fb3e8', 0.85));
		const moon = new THREE.DirectionalLight('#dbeafe', 0.9);
		moon.position.set(-30, 55, 25);
		scene.add(moon);

		venueGroup = new THREE.Group();
		scene.add(venueGroup);

		// Instanced crowd agents (low-poly capsule raised so base sits on y=0)
		const agentGeo = new THREE.CapsuleGeometry(0.28, 0.85, 4, 8);
		agentGeo.translate(0, 0.72, 0);
		const agentMat = new THREE.MeshStandardMaterial({
			color: '#ffffff',
			roughness: 0.45,
			emissive: '#1e293b',
			emissiveIntensity: 0.25
		});
		crowdMesh = new THREE.InstancedMesh(agentGeo, agentMat, MAX_INSTANCES);
		crowdMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
		crowdMesh.count = 0;
		// Seed initial instance color buffer
		crowdMesh.setColorAt(0, colGreen);
		scene.add(crowdMesh);

		// Falling snow / icy rain particles
		const snowCount = 1200;
		const snowPos = new Float32Array(snowCount * 3);
		for (let i = 0; i < snowCount; i++) {
			snowPos[i * 3] = (Math.random() - 0.5) * 140;
			snowPos[i * 3 + 1] = Math.random() * 55;
			snowPos[i * 3 + 2] = (Math.random() - 0.5) * 110;
		}
		const snowGeo = new THREE.BufferGeometry();
		snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
		const snowMat = new THREE.PointsMaterial({
			color: '#e0f2fe',
			size: 0.38,
			transparent: true,
			opacity: 0.65,
			depthWrite: false
		});
		snowPoints = new THREE.Points(snowGeo, snowMat);
		scene.add(snowPoints);

		rebuildSceneGeometry();

		const ro = new ResizeObserver((entries) => {
			if (!renderer || !camera) return;
			for (const entry of entries) {
				const cw = Math.max(100, entry.contentRect.width);
				const ch = Math.max(100, entry.contentRect.height);
				camera.aspect = cw / ch;
				camera.updateProjectionMatrix();
				renderer.setSize(cw, ch);
			}
		});
		ro.observe(hostEl);

		const clock = new THREE.Clock();
		const animate = () => {
			rafId = requestAnimationFrame(animate);
			const dt = Math.min(0.05, clock.getDelta());
			const elapsed = clock.elapsedTime;

			controls?.update();
			updateCrowdInstances(latestPlayhead);

			// Pulse heater lights subtly
			for (let i = 0; i < heaterLights.length; i++) {
				heaterLights[i].intensity = 24 + Math.sin(elapsed * 3.5 + i) * 4;
			}

			// Animate falling snow / icy rain
			if (snowPoints) {
				const attr = snowPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
				const fallRate = latestWeather === 'dry_cold' ? 1.8 : latestWeather === 'snow' ? 4.5 : 13.0;
				const drift = latestWeather === 'icy_rain' ? -4.2 : -1.0;
				snowPoints.visible = latestWeather !== 'dry_cold';
				for (let i = 0; i < attr.count; i++) {
					let x = attr.getX(i) + drift * dt;
					let y = attr.getY(i) - fallRate * dt;
					if (y < 0) y = 55;
					if (x < -70) x = 70;
					attr.setXY(i, x, y);
				}
				attr.needsUpdate = true;
			}

			if (renderer && scene && camera) {
				renderer.render(scene, camera);
			}
		};
		animate();

		return () => {
			cancelAnimationFrame(rafId);
			ro.disconnect();
			controls?.dispose();
			heatTex?.dispose();
			agentGeo.dispose();
			agentMat.dispose();
			snowGeo.dispose();
			snowMat.dispose();
			renderer?.dispose();
			renderer?.domElement.remove();
		};
	});

	$effect(() => {
		void layout;
		rebuildSceneGeometry();
	});

	$effect(() => {
		void heatmap;
		void showHeatmap;
		updateHeatmapTexture();
	});

	$effect(() => {
		if (!cameraSyncState || !camera || !controls) return;
		const [px, py, pz] = cameraSyncState.pos;
		const [tx, ty, tz] = cameraSyncState.target;
		const diff =
			Math.abs(camera.position.x - px) +
			Math.abs(camera.position.y - py) +
			Math.abs(camera.position.z - pz) +
			Math.abs(controls.target.x - tx) +
			Math.abs(controls.target.y - ty) +
			Math.abs(controls.target.z - tz);
		if (diff < 0.05) return;
		applyingSync = true;
		camera.position.set(px, py, pz);
		controls.target.set(tx, ty, tz);
		controls.update();
		applyingSync = false;
	});
</script>

<div class="viewer-host" bind:this={hostEl}>
	{#if label}
		<div class="corner-label">{label}</div>
	{/if}
</div>

<style>
	.viewer-host {
		position: relative;
		width: 100%;
		height: 100%;
		overflow: hidden;
		background: #09101f;
	}

	.corner-label {
		position: absolute;
		top: 10px;
		left: 10px;
		padding: 4px 10px;
		border-radius: 7px;
		font-size: 11px;
		font-weight: 700;
		letter-spacing: 0.02em;
		background: rgba(8, 13, 24, 0.85);
		border: 1px solid var(--border-strong);
		z-index: 5;
		pointer-events: none;
	}
</style>