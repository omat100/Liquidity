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
	let spotBeams: THREE.Mesh[] = [];
	let waterReflections: THREE.Mesh[] = [];
	let fireworkSystem: {
		points: THREE.Points;
		vel: Float32Array;
		baseX: number;
		baseY: number;
		baseZ: number;
		age: number;
		cycle: number;
		color: THREE.Color;
	}[] = [];
	let disposableTextures: THREE.Texture[] = [];
	let applyingSync = false;
	let rafId = 0;

	const MAX_INSTANCES = 2000;
	const dummy = new THREE.Object3D();
	const colorTmp = new THREE.Color();
	const colGreen = new THREE.Color('#22c55e');
	const colAmber = new THREE.Color('#f59e0b');
	const colRed = new THREE.Color('#ef4444');

	let latestPlayhead = 0;
	let latestReplay: ReplayData | null = null;
	let latestWeather: VenueLayout['scenario']['weather'] = 'icy_rain';

	$effect(() => {
		latestPlayhead = playheadSec;
		latestReplay = replay;
		latestWeather = layout.scenario.weather;
	});

	function trackTex(tex: THREE.CanvasTexture): THREE.CanvasTexture {
		tex.colorSpace = THREE.SRGBColorSpace;
		disposableTextures.push(tex);
		return tex;
	}

	function createPlazaTexture(w: number, h: number, waterfront: boolean): THREE.CanvasTexture {
		const cw = 512;
		const ch = Math.max(256, Math.round((512 * h) / w));
		const c = document.createElement('canvas');
		c.width = cw;
		c.height = ch;
		const ctx = c.getContext('2d')!;

		ctx.fillStyle = '#182235';
		ctx.fillRect(0, 0, cw, ch);

		ctx.strokeStyle = 'rgba(15, 23, 42, 0.55)';
		ctx.lineWidth = 1;
		const step = 16;
		for (let y = 0; y < ch; y += step) {
			const off = (y / step) % 2 === 0 ? 0 : step / 2;
			for (let x = -step; x < cw + step; x += step) {
				const shade = 24 + ((x * 13 + y * 7) % 14);
				ctx.fillStyle = `rgb(${shade}, ${shade + 11}, ${shade + 29})`;
				ctx.fillRect(x + off + 1, y + 1, step - 2, step - 2);
			}
		}

		for (let i = 0; i < 42; i++) {
			const px = (i * 97) % cw;
			const py = (i * 53) % ch;
			const rad = 20 + ((i * 19) % 45);
			const grad = ctx.createRadialGradient(px, py, 2, px, py, rad);
			grad.addColorStop(0, 'rgba(226, 232, 240, 0.08)');
			grad.addColorStop(1, 'rgba(226, 232, 240, 0)');
			ctx.fillStyle = grad;
			ctx.beginPath();
			ctx.arc(px, py, rad, 0, Math.PI * 2);
			ctx.fill();
		}

		if (waterfront) {
			const pierH = Math.round(ch * (10 / h));
			ctx.fillStyle = '#3b2618';
			ctx.fillRect(0, 0, cw, pierH);
			for (let x = 0; x < cw; x += 8) {
				ctx.fillStyle = (x / 8) % 2 === 0 ? '#4a2f1d' : '#3d2617';
				ctx.fillRect(x, 0, 7, pierH);
			}
			ctx.fillStyle = '#1e293b';
			ctx.fillRect(0, pierH - 3, cw, 3);

			const avGrad = ctx.createLinearGradient(cw * 0.36, 0, cw * 0.64, 0);
			avGrad.addColorStop(0, 'rgba(251, 191, 36, 0)');
			avGrad.addColorStop(0.5, 'rgba(251, 191, 36, 0.09)');
			avGrad.addColorStop(1, 'rgba(251, 191, 36, 0)');
			ctx.fillStyle = avGrad;
			ctx.fillRect(cw * 0.32, pierH, cw * 0.36, ch - pierH);
		}

		return trackTex(new THREE.CanvasTexture(c));
	}

	function createAwningTexture(stripeA: string, stripeB: string): THREE.CanvasTexture {
		const c = document.createElement('canvas');
		c.width = 128;
		c.height = 64;
		const ctx = c.getContext('2d')!;
		for (let i = 0; i < 8; i++) {
			ctx.fillStyle = i % 2 === 0 ? stripeA : stripeB;
			ctx.fillRect(i * 16, 0, 16, 64);
		}
		const sg = ctx.createLinearGradient(0, 0, 0, 18);
		sg.addColorStop(0, 'rgba(241, 245, 249, 0.72)');
		sg.addColorStop(1, 'rgba(241, 245, 249, 0)');
		ctx.fillStyle = sg;
		ctx.fillRect(0, 0, 128, 20);
		return trackTex(new THREE.CanvasTexture(c));
	}

	function createSignTexture(text: string, bg: string, fg: string): THREE.CanvasTexture {
		const c = document.createElement('canvas');
		c.width = 256;
		c.height = 64;
		const ctx = c.getContext('2d')!;
		ctx.fillStyle = bg;
		ctx.beginPath();
		ctx.roundRect(4, 4, 248, 56, 12);
		ctx.fill();
		ctx.strokeStyle = fg;
		ctx.lineWidth = 3;
		ctx.stroke();
		ctx.fillStyle = fg;
		ctx.font = '700 24px Inter, sans-serif';
		ctx.textAlign = 'center';
		ctx.textBaseline = 'middle';
		ctx.fillText(text, 128, 33);
		return trackTex(new THREE.CanvasTexture(c));
	}

	function createStageBannerTexture(): THREE.CanvasTexture {
		const c = document.createElement('canvas');
		c.width = 512;
		c.height = 128;
		const ctx = c.getContext('2d')!;
		const g = ctx.createLinearGradient(0, 0, 512, 128);
		g.addColorStop(0, '#0f172a');
		g.addColorStop(0.5, '#312e81');
		g.addColorStop(1, '#0f172a');
		ctx.fillStyle = g;
		ctx.fillRect(0, 0, 512, 128);

		ctx.strokeStyle = '#fbbf24';
		ctx.lineWidth = 4;
		ctx.strokeRect(6, 6, 500, 116);

		ctx.fillStyle = '#fde68a';
		ctx.font = '700 34px Inter, sans-serif';
		ctx.textAlign = 'center';
		ctx.textBaseline = 'middle';
		ctx.fillText('00:01  ·  NEW YEAR 2027', 256, 50);

		ctx.fillStyle = '#7dd3fc';
		ctx.font = '600 18px JetBrains Mono, monospace';
		ctx.fillText('WATERFRONT NIGHT MARKET', 256, 92);
		return trackTex(new THREE.CanvasTexture(c));
	}

	function createIceTexture(): THREE.CanvasTexture {
		const c = document.createElement('canvas');
		c.width = 256;
		c.height = 256;
		const ctx = c.getContext('2d')!;
		ctx.fillStyle = 'rgba(56, 189, 248, 0.25)';
		ctx.fillRect(0, 0, 256, 256);
		ctx.strokeStyle = 'rgba(224, 242, 254, 0.38)';
		ctx.lineWidth = 1.5;
		for (let i = 0; i < 18; i++) {
			const sx = (i * 47) % 256;
			const sy = (i * 83) % 256;
			ctx.beginPath();
			ctx.moveTo(sx, sy);
			ctx.lineTo(sx + (i % 2 === 0 ? 1 : -1) * 42, sy + 28);
			ctx.lineTo(sx + (i % 2 === 0 ? 1 : -1) * 20, sy + 64);
			ctx.stroke();
		}
		ctx.strokeStyle = 'rgba(56, 189, 248, 0.7)';
		ctx.lineWidth = 5;
		ctx.strokeRect(2, 2, 252, 252);
		return trackTex(new THREE.CanvasTexture(c));
	}

	function createHeatmapCanvas(data: Float32Array, w: number, h: number): HTMLCanvasElement {
		const c = document.createElement('canvas');
		c.width = w;
		c.height = h;
		const ctx = c.getContext('2d')!;
		const img = ctx.createImageData(w, h);
		for (let i = 0; i < w * h; i++) {
			const v = data[i] ?? 0;
			let r = 0,
				g = 0,
				b = 0,
				a = 0;
			if (v >= 0.8 && v < 1.8) {
				const t = v - 0.8;
				r = 16;
				g = 185;
				b = 129;
				a = Math.round(35 + t * 80);
			} else if (v >= 1.8 && v < 3.0) {
				const t = (v - 1.8) / 1.2;
				r = Math.round(16 + t * 229);
				g = Math.round(185 - t * 27);
				b = Math.round(129 - t * 118);
				a = Math.round(115 + t * 50);
			} else if (v >= 3.0 && v < 4.2) {
				const t = (v - 3.0) / 1.2;
				r = Math.round(245 - t * 6);
				g = Math.round(158 - t * 90);
				b = Math.round(11 + t * 57);
				a = Math.round(165 + t * 55);
			} else if (v >= 4.2) {
				r = 220;
				g = 38;
				b = 38;
				a = 225;
			}
			img.data[i * 4] = r;
			img.data[i * 4 + 1] = g;
			img.data[i * 4 + 2] = b;
			img.data[i * 4 + 3] = a;
		}
		ctx.putImageData(img, 0, 0);
		return c;
	}

	function createGableRoofGeo(width: number, height: number, length: number): THREE.ExtrudeGeometry {
		const shape = new THREE.Shape();
		shape.moveTo(-width / 2, 0);
		shape.lineTo(0, height);
		shape.lineTo(width / 2, 0);
		shape.closePath();
		const geo = new THREE.ExtrudeGeometry(shape, { depth: length, bevelEnabled: false });
		geo.translate(0, 0, -length / 2);
		return geo;
	}

	function addPineTree(group: THREE.Group, x: number, z: number, scale = 1) {
		const tree = new THREE.Group();
		tree.position.set(x, 0, z);
		const trunk = new THREE.Mesh(
			new THREE.CylinderGeometry(0.24 * scale, 0.34 * scale, 1.4 * scale, 6),
			new THREE.MeshStandardMaterial({ color: '#452c1b', roughness: 0.9 })
		);
		trunk.position.y = 0.7 * scale;
		tree.add(trunk);

		const foliageMat = new THREE.MeshStandardMaterial({ color: '#144532', roughness: 0.88 });
		const snowMat = new THREE.MeshStandardMaterial({ color: '#dbeafe', roughness: 0.92 });
		[
			[2.1, 2.6, 2.2],
			[1.65, 2.2, 3.6],
			[1.15, 1.9, 4.9]
		].forEach(([r, h, y]) => {
			const cone = new THREE.Mesh(new THREE.ConeGeometry(r * scale, h * scale, 7), foliageMat);
			cone.position.y = y * scale;
			tree.add(cone);
			const cap = new THREE.Mesh(
				new THREE.ConeGeometry(r * 0.62 * scale, h * 0.38 * scale, 7),
				snowMat
			);
			cap.position.y = (y + h * 0.33) * scale;
			tree.add(cap);
		});
		group.add(tree);
	}

	function addLampPost(group: THREE.Group, x: number, z: number) {
		const post = new THREE.Mesh(
			new THREE.CylinderGeometry(0.08, 0.12, 4.4, 6),
			new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.7, roughness: 0.3 })
		);
		post.position.set(x, 2.2, z);
		group.add(post);

		const bulb = new THREE.Mesh(
			new THREE.SphereGeometry(0.28, 10, 10),
			new THREE.MeshBasicMaterial({ color: '#fef08a' })
		);
		bulb.position.set(x, 4.55, z);
		group.add(bulb);

		const halo = new THREE.Mesh(
			new THREE.CircleGeometry(1.7, 16),
			new THREE.MeshBasicMaterial({
				color: '#fbbf24',
				transparent: true,
				opacity: 0.14,
				depthWrite: false
			})
		);
		halo.rotation.x = -Math.PI / 2;
		halo.position.set(x, 0.05, z);
		group.add(halo);
	}

	function addFireworkBurst(
		group: THREE.Group,
		bx: number,
		by: number,
		bz: number,
		hex: string,
		cycle: number
	) {
		const count = 90;
		const pos = new Float32Array(count * 3);
		const vel = new Float32Array(count * 3);
		for (let i = 0; i < count; i++) {
			const theta = Math.random() * Math.PI * 2;
			const phi = Math.acos(2 * Math.random() - 1);
			const spd = 4 + Math.random() * 6;
			vel[i * 3] = Math.sin(phi) * Math.cos(theta) * spd;
			vel[i * 3 + 1] = Math.cos(phi) * spd;
			vel[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * spd;
			pos[i * 3] = bx;
			pos[i * 3 + 1] = by;
			pos[i * 3 + 2] = bz;
		}
		const geo = new THREE.BufferGeometry();
		geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
		const color = new THREE.Color(hex);
		const mat = new THREE.PointsMaterial({
			color,
			size: 0.72,
			transparent: true,
			opacity: 0.85,
			blending: THREE.AdditiveBlending,
			depthWrite: false
		});
		const points = new THREE.Points(geo, mat);
		group.add(points);
		fireworkSystem.push({
			points,
			vel,
			baseX: bx,
			baseY: by,
			baseZ: bz,
			age: Math.random() * cycle,
			cycle,
			color
		});
	}

	function disposeVenueGroup() {
		if (!venueGroup) return;
		while (venueGroup.children.length > 0) {
			const child = venueGroup.children.pop()!;
			child.traverse((obj) => {
				if ((obj as THREE.Mesh).geometry) (obj as THREE.Mesh).geometry.dispose();
				const mat = (obj as THREE.Mesh).material;
				if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
				else if (mat) mat.dispose();
			});
		}
		for (const tex of disposableTextures) tex.dispose();
		disposableTextures = [];
		heaterLights = [];
		spotBeams = [];
		waterReflections = [];
		fireworkSystem = [];
	}

	function rebuildSceneGeometry() {
		if (!scene || !venueGroup) return;
		disposeVenueGroup();

		const isWaterfront = layout.id === 'nye-waterfront';
		const halfW = layout.widthM / 2;
		const halfH = layout.heightM / 2;

		const plazaTex = createPlazaTexture(layout.widthM, layout.heightM, isWaterfront);
		const groundGeo = new THREE.PlaneGeometry(layout.widthM, layout.heightM);
		groundGeo.rotateX(-Math.PI / 2);
		const ground = new THREE.Mesh(
			groundGeo,
			new THREE.MeshStandardMaterial({
				map: plazaTex,
				roughness: 0.88,
				metalness: 0.08
			})
		);
		ground.receiveShadow = true;
		venueGroup.add(ground);

		const outerGeo = new THREE.PlaneGeometry(
			layout.widthM + 80,
			isWaterfront ? layout.heightM + 50 : layout.heightM + 60
		);
		outerGeo.rotateX(-Math.PI / 2);
		const outer = new THREE.Mesh(
			outerGeo,
			new THREE.MeshStandardMaterial({ color: '#0e172a', roughness: 0.96 })
		);
		outer.position.set(0, -0.06, isWaterfront ? 25 : 0);
		venueGroup.add(outer);

		if (isWaterfront) {
			const waterGeo = new THREE.PlaneGeometry(layout.widthM + 200, 130);
			waterGeo.rotateX(-Math.PI / 2);
			const water = new THREE.Mesh(
				waterGeo,
				new THREE.MeshStandardMaterial({
					color: '#05152b',
					roughness: 0.16,
					metalness: 0.78,
					emissive: '#071c36',
					emissiveIntensity: 0.45
				})
			);
			water.position.set(0, -0.7, -halfH - 65);
			venueGroup.add(water);

			const quayWall = new THREE.Mesh(
				new THREE.BoxGeometry(layout.widthM + 40, 1.0, 0.8),
				new THREE.MeshStandardMaterial({ color: '#2b2019', roughness: 0.9 })
			);
			quayWall.position.set(0, -0.35, -halfH - 0.35);
			venueGroup.add(quayWall);

			for (let x = -halfW + 4; x <= halfW - 4; x += 8) {
				const post = new THREE.Mesh(
					new THREE.CylinderGeometry(0.18, 0.22, 1.25, 8),
					new THREE.MeshStandardMaterial({ color: '#1f2937', metalness: 0.5, roughness: 0.5 })
				);
				post.position.set(x, 0.62, -halfH + 0.15);
				venueGroup.add(post);

				const cap = new THREE.Mesh(
					new THREE.SphereGeometry(0.14, 8, 8),
					new THREE.MeshBasicMaterial({ color: '#fde68a' })
				);
				cap.position.set(x, 1.32, -halfH + 0.15);
				venueGroup.add(cap);

				if (Math.abs(x) % 16 === 4) {
					const ref = new THREE.Mesh(
						new THREE.PlaneGeometry(1.4, 9),
						new THREE.MeshBasicMaterial({
							color: '#fbbf24',
							transparent: true,
							opacity: 0.16,
							depthWrite: false
						})
					);
					ref.rotation.x = -Math.PI / 2;
					ref.position.set(x, -0.64, -halfH - 6.5);
					venueGroup.add(ref);
					waterReflections.push(ref);
				}
			}

			[-halfW - 5.5, -halfW - 10, halfW + 5.5, halfW + 10].forEach((tx, idx) => {
				[-12, 0, 12, 22].forEach((tz, j) => {
					if ((idx + j) % 2 === 0) addPineTree(venueGroup!, tx, tz, 0.9 + (j % 3) * 0.15);
				});
			});
			[-26, -12, 12, 26].forEach((lx) => addPineTree(venueGroup!, lx, halfH + 6.5, 1.05));
			[-12, 12].forEach((lx) => addLampPost(venueGroup!, lx, halfH + 2.2));
			addLampPost(venueGroup!, -halfW - 2.2, -14);
			addLampPost(venueGroup!, halfW + 2.2, -14);

			addFireworkBurst(venueGroup, -18, 22, -halfH - 36, '#fbbf24', 5.2);
			addFireworkBurst(venueGroup, 16, 26, -halfH - 42, '#38bdf8', 6.4);
			addFireworkBurst(venueGroup, 2, 28, -halfH - 50, '#fb7185', 7.3);
		}

		const fenceMat = new THREE.MeshStandardMaterial({
			color: isWaterfront ? '#475569' : '#334155',
			roughness: 0.55,
			metalness: 0.4
		});
		const borderEdges: [number, number, number, number, number, number][] = [
			[layout.widthM, 0.65, 0.35, 0, 0.33, -halfH],
			[layout.widthM, 0.65, 0.35, 0, 0.33, halfH],
			[0.35, 0.65, layout.heightM, -halfW, 0.33, 0],
			[0.35, 0.65, layout.heightM, halfW, 0.33, 0]
		];
		for (const [w, h, d, x, y, z] of borderEdges) {
			const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), fenceMat);
			m.position.set(x, y, z);
			venueGroup.add(m);
		}

		const iceTex = createIceTexture();
		for (const hz of layout.hazardZones) {
			const geo = new THREE.PlaneGeometry(hz.w, hz.h);
			geo.rotateX(-Math.PI / 2);
			const mat = new THREE.MeshStandardMaterial({
				map: iceTex,
				color: '#7dd3fc',
				transparent: true,
				opacity: 0.52,
				roughness: 0.1,
				metalness: 0.65,
				emissive: '#0284c7',
				emissiveIntensity: 0.25
			});
			const mesh = new THREE.Mesh(geo, mat);
			mesh.position.set(hz.x + hz.w / 2 - halfW, 0.03, hz.y + hz.h / 2 - halfH);
			venueGroup.add(mesh);
		}

		heatTex?.dispose();
		const gw = Math.round(layout.widthM);
		const gh = Math.round(layout.heightM);
		heatTex = new THREE.CanvasTexture(createHeatmapCanvas(heatmap, gw, gh));
		heatTex.minFilter = THREE.LinearFilter;
		heatTex.magFilter = THREE.LinearFilter;
		const hGeo = new THREE.PlaneGeometry(layout.widthM, layout.heightM);
		hGeo.rotateX(-Math.PI / 2);
		heatMesh = new THREE.Mesh(
			hGeo,
			new THREE.MeshBasicMaterial({
				map: heatTex,
				transparent: true,
				opacity: 0.68,
				depthWrite: false
			})
		);
		heatMesh.position.y = 0.09;
		heatMesh.visible = showHeatmap;
		venueGroup.add(heatMesh);

		const awningRed = createAwningTexture('#991b1b', '#fef3c7');
		const awningGreen = createAwningTexture('#14532d', '#fef3c7');
		const stageBanner = createStageBannerTexture();
		const bulbPositions: THREE.Vector3[] = [];
		let pointLightCount = 0;

		layout.obstacles.forEach((obs, idx) => {
			const cx = obs.x + obs.w / 2 - halfW;
			const cz = obs.y + obs.h / 2 - halfH;

			if (obs.type === 'stall') {
				const longX = obs.w >= obs.h;
				const body = new THREE.Mesh(
					new THREE.BoxGeometry(obs.w - 0.15, 2.3, obs.h - 0.15),
					new THREE.MeshStandardMaterial({ color: '#51311c', roughness: 0.85 })
				);
				body.position.set(cx, 1.15, cz);
				venueGroup!.add(body);

				const windowMat = new THREE.MeshStandardMaterial({
					color: '#fef3c7',
					emissive: '#f59e0b',
					emissiveIntensity: 1.45,
					roughness: 0.25
				});
				const win = new THREE.Mesh(
					new THREE.BoxGeometry(obs.w - 1.1, 0.9, 0.16),
					windowMat
				);
				win.position.set(cx, 1.55, cz + obs.h / 2 - 0.03);
				venueGroup!.add(win);

				const roofGeo = longX
					? createGableRoofGeo(obs.h + 0.9, 1.35, obs.w + 0.7)
					: createGableRoofGeo(obs.w + 0.9, 1.35, obs.h + 0.7);
				if (longX) roofGeo.rotateY(Math.PI / 2);
				const roof = new THREE.Mesh(
					roofGeo,
					new THREE.MeshStandardMaterial({
						map: idx % 2 === 0 ? awningRed : awningGreen,
						roughness: 0.72
					})
				);
				roof.position.set(cx, 2.3, cz);
				venueGroup!.add(roof);

				const eave = new THREE.Mesh(
					new THREE.BoxGeometry(obs.w + 0.4, 0.12, 0.14),
					new THREE.MeshBasicMaterial({ color: '#fde68a' })
				);
				eave.position.set(cx, 2.28, cz + obs.h / 2 + 0.25);
				venueGroup!.add(eave);

				bulbPositions.push(new THREE.Vector3(cx - obs.w / 2, 2.4, cz + obs.h / 2 + 0.2));
				bulbPositions.push(new THREE.Vector3(cx + obs.w / 2, 2.4, cz + obs.h / 2 + 0.2));
			} else if (obs.type === 'heater_tent') {
				const poleMat = new THREE.MeshStandardMaterial({
					color: '#292524',
					metalness: 0.5,
					roughness: 0.45
				});
				const rx = obs.w / 2 - 0.3;
				const rz = obs.h / 2 - 0.3;
				[
					[-rx, -rz],
					[rx, -rz],
					[-rx, rz],
					[rx, rz]
				].forEach(([px, pz]) => {
					const p = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 2.6, 6), poleMat);
					p.position.set(cx + px, 1.3, cz + pz);
					venueGroup!.add(p);
				});

				const brazier = new THREE.Mesh(
					new THREE.CylinderGeometry(0.55, 0.75, 1.4, 8),
					new THREE.MeshStandardMaterial({
						color: '#ffedd5',
						emissive: '#f97316',
						emissiveIntensity: 2.2
					})
				);
				brazier.position.set(cx, 0.7, cz);
				venueGroup!.add(brazier);

				const canopy = new THREE.Mesh(
					new THREE.ConeGeometry(Math.max(obs.w, obs.h) * 0.62, 2.1, 8),
					new THREE.MeshStandardMaterial({
						color: '#b45309',
						emissive: '#ea580c',
						emissiveIntensity: 0.42,
						roughness: 0.7
					})
				);
				canopy.position.set(cx, 3.6, cz);
				venueGroup!.add(canopy);

				const haloGeo = new THREE.CircleGeometry(Math.max(obs.w, obs.h) * 0.92, 24);
				haloGeo.rotateX(-Math.PI / 2);
				const halo = new THREE.Mesh(
					haloGeo,
					new THREE.MeshBasicMaterial({
						color: '#fb923c',
						transparent: true,
						opacity: 0.2,
						depthWrite: false
					})
				);
				halo.position.set(cx, 0.1, cz);
				venueGroup!.add(halo);

				if (pointLightCount < 3) {
					const pl = new THREE.PointLight('#fb923c', 32, 24, 1.5);
					pl.position.set(cx, 3.0, cz);
					venueGroup!.add(pl);
					heaterLights.push(pl);
					pointLightCount++;
				}
			} else if (obs.type === 'stage') {
				const deck = new THREE.Mesh(
					new THREE.BoxGeometry(obs.w, 1.25, obs.h),
					new THREE.MeshStandardMaterial({ color: '#1e1b4b', roughness: 0.55 })
				);
				deck.position.set(cx, 0.62, cz);
				venueGroup!.add(deck);

				const screen = new THREE.Mesh(
					new THREE.BoxGeometry(obs.w * 0.9, 4.6, 0.45),
					new THREE.MeshStandardMaterial({
						map: stageBanner,
						emissive: '#3730a3',
						emissiveIntensity: 0.35
					})
				);
				screen.position.set(cx, 3.55, cz - obs.h / 2 + 0.5);
				venueGroup!.add(screen);

				const trussMat = new THREE.MeshStandardMaterial({
					color: '#64748b',
					metalness: 0.8,
					roughness: 0.3
				});
				[-obs.w / 2 + 0.4, obs.w / 2 - 0.4].forEach((tx) => {
					const tower = new THREE.Mesh(new THREE.BoxGeometry(0.45, 6.2, 0.45), trussMat);
					tower.position.set(cx + tx, 3.1, cz + obs.h / 2 - 0.5);
					venueGroup!.add(tower);
				});
				const rig = new THREE.Mesh(new THREE.BoxGeometry(obs.w, 0.35, 0.35), trussMat);
				rig.position.set(cx, 6.1, cz + obs.h / 2 - 0.5);
				venueGroup!.add(rig);

				[-5, 5].forEach((ox) => {
					const coneGeo = new THREE.ConeGeometry(4.2, 18, 16, 1, true);
					coneGeo.translate(0, -9, 0);
					const beam = new THREE.Mesh(
						coneGeo,
						new THREE.MeshBasicMaterial({
							color: ox < 0 ? '#38bdf8' : '#fbbf24',
							transparent: true,
							opacity: 0.08,
							side: THREE.DoubleSide,
							blending: THREE.AdditiveBlending,
							depthWrite: false
						})
					);
					beam.position.set(cx + ox, 6.0, cz + obs.h / 2 - 0.4);
					beam.rotation.x = 0.55;
					venueGroup!.add(beam);
					spotBeams.push(beam);
				});
			} else {
				const bar = new THREE.Mesh(
					new THREE.BoxGeometry(obs.w, 1.15, obs.h),
					new THREE.MeshStandardMaterial({ color: '#475569', metalness: 0.65, roughness: 0.35 })
				);
				bar.position.set(cx, 0.58, cz);
				venueGroup!.add(bar);

				const stripe = new THREE.Mesh(
					new THREE.BoxGeometry(obs.w + 0.05, 0.14, obs.h + 0.05),
					new THREE.MeshBasicMaterial({ color: '#f59e0b' })
				);
				stripe.position.set(cx, 1.05, cz);
				venueGroup!.add(stripe);
			}
		});

		const bulbCoords: THREE.Vector3[] = [];
		const addString = (a: THREE.Vector3, b: THREE.Vector3, sag: number, count: number) => {
			const mid = a.clone().lerp(b, 0.5);
			mid.y -= sag;
			const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
			const pts = curve.getPoints(count);
			const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
			venueGroup!.add(new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: '#1f2937' })));
			pts.forEach((p, k) => {
				if (k > 0 && k < pts.length - 1) bulbCoords.push(p);
			});
		};

		if (isWaterfront) {
			['st1', 'st2', 'st3'].forEach((lid, i) => {
				const l = layout.obstacles.find((o) => o.id === lid);
				const r = layout.obstacles.find((o) => o.id === ['st4', 'st5', 'st6'][i]);
				if (l && r) {
					addString(
						new THREE.Vector3(l.x + l.w - halfW, 3.6, l.y + l.h / 2 - halfH),
						new THREE.Vector3(r.x - halfW, 3.6, r.y + r.h / 2 - halfH),
						1.25,
						12
					);
				}
			});
			const stN1 = layout.obstacles.find((o) => o.id === 'st_n1');
			const stN2 = layout.obstacles.find((o) => o.id === 'st_n2');
			const stg = layout.obstacles.find((o) => o.id === 'stg1');
			if (stN1 && stg) {
				addString(
					new THREE.Vector3(stN1.x + stN1.w - halfW, 3.8, stN1.y + stN1.h / 2 - halfH),
					new THREE.Vector3(stg.x - halfW, 5.2, stg.y + stg.h - halfH),
					1.0,
					10
				);
			}
			if (stN2 && stg) {
				addString(
					new THREE.Vector3(stg.x + stg.w - halfW, 5.2, stg.y + stg.h - halfH),
					new THREE.Vector3(stN2.x - halfW, 3.8, stN2.y + stN2.h / 2 - halfH),
					1.0,
					10
				);
			}
		}

		const allBulbs = [...bulbCoords, ...bulbPositions];
		if (allBulbs.length > 0) {
			const bulbMesh = new THREE.InstancedMesh(
				new THREE.SphereGeometry(0.16, 6, 6),
				new THREE.MeshBasicMaterial({ color: '#fef08a' }),
				allBulbs.length
			);
			allBulbs.forEach((p, i) => {
				dummy.position.copy(p);
				dummy.scale.set(1, 1, 1);
				dummy.updateMatrix();
				bulbMesh.setMatrixAt(i, dummy.matrix);
			});
			bulbMesh.instanceMatrix.needsUpdate = true;
			venueGroup.add(bulbMesh);
		}

		const closedSet = new Set(layout.scenario.closedExitIds);
		for (const ex of layout.exits) {
			const closed = closedSet.has(ex.id);
			const color = closed ? '#ef4444' : ex.isEmergency ? '#22d3ee' : '#10b981';
			const cx = ex.x - halfW;
			const cz = ex.y - halfH;
			const vertical = ex.edge === 'east' || ex.edge === 'west';

			const arch = new THREE.Group();
			arch.position.set(cx, 0, cz);
			if (vertical) arch.rotation.y = Math.PI / 2;

			const postMat = new THREE.MeshStandardMaterial({
				color: '#1e293b',
				metalness: 0.65,
				roughness: 0.35
			});
			[-ex.widthM / 2, ex.widthM / 2].forEach((px) => {
				const post = new THREE.Mesh(new THREE.BoxGeometry(0.45, 4.4, 0.45), postMat);
				post.position.set(px, 2.2, 0);
				arch.add(post);
			});

			const curtain = new THREE.Mesh(
				new THREE.BoxGeometry(ex.widthM - 0.3, 3.6, 0.25),
				new THREE.MeshStandardMaterial({
					color,
					emissive: color,
					emissiveIntensity: closed ? 0.5 : 0.85,
					transparent: true,
					opacity: closed ? 0.55 : 0.24
				})
			);
			curtain.position.y = 1.8;
			arch.add(curtain);

			const signText = closed
				? `${ex.id.toUpperCase()} CLOSED`
				: ex.isEmergency
					? `${ex.id.toUpperCase()} EMERG ★`
					: `${ex.id.toUpperCase()} MAIN EXIT`;
			const signTex = createSignTexture(signText, closed ? '#450a0a' : '#0f172a', color);
			const signMesh = new THREE.Mesh(
				new THREE.BoxGeometry(Math.max(4.6, ex.widthM), 1.05, 0.28),
				new THREE.MeshBasicMaterial({ map: signTex })
			);
			signMesh.position.y = 4.55;
			arch.add(signMesh);

			venueGroup.add(arch);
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
		scene.background = new THREE.Color('#060c19');
		scene.fog = new THREE.FogExp2('#060c19', 0.0052);

		const w = hostEl.clientWidth || 800;
		const h = hostEl.clientHeight || 500;
		camera = new THREE.PerspectiveCamera(44, w / h, 0.5, 450);
		camera.position.set(-4, 52, 66);

		renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
		renderer.setSize(w, h);
		renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
		hostEl.appendChild(renderer.domElement);

		controls = new OrbitControls(camera, renderer.domElement);
		controls.enableDamping = true;
		controls.dampingFactor = 0.08;
		controls.maxPolarAngle = Math.PI * 0.47;
		controls.minDistance = 16;
		controls.maxDistance = 165;
		controls.target.set(0, 0, -2);
		controls.addEventListener('change', () => {
			if (applyingSync || !onCameraMove || !camera || !controls) return;
			onCameraMove({
				pos: [camera.position.x, camera.position.y, camera.position.z],
				target: [controls.target.x, controls.target.y, controls.target.z]
			});
		});

		scene.add(new THREE.AmbientLight('#8fb3e8', 0.8));
		const moon = new THREE.DirectionalLight('#dbeafe', 0.85);
		moon.position.set(-32, 60, 28);
		scene.add(moon);

		venueGroup = new THREE.Group();
		scene.add(venueGroup);

		const agentGeo = new THREE.CapsuleGeometry(0.28, 0.85, 4, 8);
		agentGeo.translate(0, 0.72, 0);
		const agentMat = new THREE.MeshStandardMaterial({
			color: '#ffffff',
			roughness: 0.45,
			emissive: '#1e293b',
			emissiveIntensity: 0.2
		});
		crowdMesh = new THREE.InstancedMesh(agentGeo, agentMat, MAX_INSTANCES);
		crowdMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
		crowdMesh.count = 0;
		crowdMesh.setColorAt(0, colGreen);
		scene.add(crowdMesh);

		const snowCount = 1200;
		const snowPos = new Float32Array(snowCount * 3);
		for (let i = 0; i < snowCount; i++) {
			snowPos[i * 3] = (Math.random() - 0.5) * 140;
			snowPos[i * 3 + 1] = Math.random() * 55;
			snowPos[i * 3 + 2] = (Math.random() - 0.5) * 120;
		}
		const snowGeo = new THREE.BufferGeometry();
		snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
		const snowMat = new THREE.PointsMaterial({
			color: '#e0f2fe',
			size: 0.36,
			transparent: true,
			opacity: 0.62,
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

		const startTime = performance.now();
		let lastTime = startTime;

		const animate = () => {
			rafId = requestAnimationFrame(animate);
			const now = performance.now();
			const dt = Math.min(0.05, (now - lastTime) / 1000);
			const elapsed = (now - startTime) / 1000;
			lastTime = now;

			controls?.update();
			updateCrowdInstances(latestPlayhead);

			for (let i = 0; i < heaterLights.length; i++) {
				heaterLights[i].intensity = 30 + Math.sin(elapsed * 3.8 + i) * 5;
			}

			for (let i = 0; i < spotBeams.length; i++) {
				spotBeams[i].rotation.z = Math.sin(elapsed * 0.7 + i * 2.1) * 0.35;
			}

			for (let i = 0; i < waterReflections.length; i++) {
				const mat = waterReflections[i].material as THREE.MeshBasicMaterial;
				mat.opacity = 0.11 + Math.sin(elapsed * 2.1 + i * 1.4) * 0.05;
			}

			for (const fw of fireworkSystem) {
				fw.age = (fw.age + dt) % fw.cycle;
				const t = fw.age;
				const attr = fw.points.geometry.getAttribute('position') as THREE.BufferAttribute;
				const mat = fw.points.material as THREE.PointsMaterial;
				mat.opacity = Math.max(0, 1 - t / (fw.cycle * 0.65));
				for (let i = 0; i < attr.count; i++) {
					attr.setXYZ(
						i,
						fw.baseX + fw.vel[i * 3] * t,
						fw.baseY + fw.vel[i * 3 + 1] * t - 2.2 * t * t,
						fw.baseZ + fw.vel[i * 3 + 2] * t
					);
				}
				attr.needsUpdate = true;
			}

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
			disposeVenueGroup();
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
		background: #060c19;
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