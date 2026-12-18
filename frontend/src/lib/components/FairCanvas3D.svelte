<script lang="ts">
	import { onMount } from 'svelte';
	import * as THREE from 'three';
	import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
	import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
	import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
	import { fairStore } from '#lib/stores/fairStore.svelte.js';
	import { loadModels, getVisitorPoses, getGameSnowCanvas, MECHANIC_COAT } from './game/gameModels.js';
	import {
		ASSETS,
		DECORATION_LAMP_DEFS,
		DECORATION_TREE_DEFS,
		RIDE_DEFS,
		getStallAssetDef
	} from '#lib/data/assetMapping.js';
	import type {
		BackendAgentFrame,
		BuildingType,
		OpenAreaZone,
		PaletteDragPayload,
		PathZone,
		PlacedBuilding,
		SizeDefaults,
		SizeDimensions
	} from '#lib/types/fair.js';
	import {
		canPlaceBuilding,
		canPlacePathZone,
		clampBuildingCenter,
		formatDimensions,
		getBuildingFootprint,
		isUltraLargeDisallowed,
		snapToGrid
	} from '#lib/utils/units.js';

	let hostEl: HTMLDivElement | undefined = $state();
	let cameraMode = $state<'perspective' | 'top'>('perspective');

	let renderer: THREE.WebGLRenderer | null = null;
	let scene: THREE.Scene | null = null;
	let camera: THREE.PerspectiveCamera | null = null;
	let controls: OrbitControls | null = null;

	let worldGroup: THREE.Group | null = null;
	let buildingGroup: THREE.Group | null = null;
	let zoneGroup: THREE.Group | null = null;
	let previewGroup: THREE.Group | null = null;
	let crowdMesh: THREE.InstancedMesh | null = null;
	let restrictionGroup: THREE.Group | null = null;
	function updateRestrictions() {
		if (!restrictionGroup) return;
		disposeGroupChildren(restrictionGroup);
		if (fairStore.mode !== 'simulate') return;
		const areas = fairStore.areaPreview ?? fairStore.areaSettings[fairStore.activeLayoutId] ?? [];
		const { widthM, lengthM } = fairStore.activeLayout;
		for (const a of areas) {
			if (a.kind === 'free' || a.widthM <= 0 || a.lengthM <= 0) continue;
			const mesh = new THREE.Mesh(
				new THREE.PlaneGeometry(a.widthM, a.lengthM).rotateX(-Math.PI / 2),
				new THREE.MeshBasicMaterial({ color: a.kind === 'staffOnly' ? '#f2b632' : '#ef5350', transparent: true, opacity: .28, depthWrite: false, side: THREE.DoubleSide })
			);
			mesh.position.set(a.x + a.widthM / 2 - widthM / 2, .18, a.z + a.lengthM / 2 - lengthM / 2);
			mesh.renderOrder = 5;
			restrictionGroup.add(mesh);
		}
	}
	let humans: Array<{ body: THREE.InstancedMesh; coat: THREE.InstancedMesh }> = [];
	let heat: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> | null = null;
	let heatCanvas: HTMLCanvasElement | null = null;
	let heatTexture: THREE.CanvasTexture | null = null;
	let heatKey: BackendAgentFrame[] | null = null;
	let heatDimensions = '';
	function updateHeat() {
		if (!scene) return;
		if (fairStore.mode !== 'simulate' || !fairStore.showHeatmap) { if (heat) heat.visible = false; return; }
		const { widthM: w, lengthM: l } = fairStore.activeLayout;
		const key = w + ':' + l;
		if (!heat || heatDimensions !== key) {
			if (heat) { scene.remove(heat); heat.geometry.dispose(); heat.material.dispose(); heatTexture?.dispose(); }
			heatCanvas = document.createElement('canvas'); heatCanvas.width = heatCanvas.height = 128;
			heatTexture = new THREE.CanvasTexture(heatCanvas);
			heatTexture.colorSpace = THREE.SRGBColorSpace;
			heat = new THREE.Mesh(new THREE.PlaneGeometry(w,l).rotateX(-Math.PI/2),
				new THREE.MeshBasicMaterial({ map: heatTexture, transparent: true, depthWrite: false, opacity: .8 }));
			heat.position.y = .14; scene.add(heat); heatDimensions = key; heatKey = null;
		}
		if (!heat.visible) heatKey = null;
		heat.visible = true;
		if (heatKey === currentAgents) return;
		heatKey = currentAgents;
		const n = 128, density = new Float32Array(n*n), sigma = .8;
		for (const a of currentAgents) {
			const cx = a.x/w*n, cz = a.z/l*n;
			for (let y = Math.max(0, Math.floor(cz-3*sigma/l*n)); y < Math.min(n,cz+3*sigma/l*n); y++)
				for (let x = Math.max(0, Math.floor(cx-3*sigma/w*n)); x < Math.min(n,cx+3*sigma/w*n); x++) {
					const d = ((x+.5-cx)*w/n)**2 + ((y+.5-cz)*l/n)**2;
					density[y*n+x] += Math.exp(-d/(2*sigma*sigma))/(2*Math.PI*sigma*sigma);
				}
		}
		const ctx = heatCanvas!.getContext('2d')!, image = ctx.createImageData(n,n);
		for (let i=0; i<density.length; i++) {
			const d = Math.min(1,density[i]/4);
			if (d < .01) continue;
			image.data.set([Math.round(34+221*Math.min(1,d*2)), Math.round(197*(1-d)), Math.round(94*(1-d)), Math.round(90+140*d)], i*4);
		}
		ctx.putImageData(image,0,0); heatTexture!.needsUpdate = true;
	}
	const humanMaterial = new THREE.MeshLambertMaterial({ vertexColors: true });
	const coats = ['#3975a8','#d35b48','#687d48','#8b5b9c','#db9941','#367e80'].map(c => new THREE.Color(c));
	const staffCoat = new THREE.Color(MECHANIC_COAT);
	const humanMatrix = new THREE.Matrix4(), humanRotation = new THREE.Quaternion();
	const humanUp = new THREE.Vector3(0,1,0), humanScale = new THREE.Vector3(1,1,1);
	async function installHumans(target: THREE.Scene) {
		await loadModels([ASSETS.humans.shopkeeper.url!]);
		if (scene !== target) return;
		const poses = getVisitorPoses();
		if (!poses) return;
		const make = (geometry: THREE.BufferGeometry) => {
			const mesh = new THREE.InstancedMesh(geometry, humanMaterial, MAX_AGENTS);
			mesh.frustumCulled = false; mesh.count = 0; target.add(mesh); return mesh;
		};
		humans = [...poses.walk, poses.idle].map(p => ({ body: make(p.body), coat: make(p.coat) }));
		for (const p of humans) p.coat.setColorAt(0, new THREE.Color());
	}
	let currentAgents: BackendAgentFrame[] = [];
	let previousAgents = new Map<string, BackendAgentFrame>();
	let frameTime = 0;
	let frameGapMs = 33;
	let snowPoints: THREE.Points | null = null;

	let buildingMeshes: THREE.Object3D[] = [];
	let disposableTextures: THREE.Texture[] = [];
	let heaterLights: THREE.PointLight[] = [];
	let spotBeams: THREE.Mesh[] = [];
	let rafId = 0;

	const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
	const raycaster = new THREE.Raycaster();
	const pointerNdc = new THREE.Vector2();
	const hitPoint = new THREE.Vector3();

	const MAX_AGENTS = 2000;
	const dummy = new THREE.Object3D();

	// Interaction state
	let draggingBuildingId: string | null = null;
	let dragOffsetX = 0;
	let dragOffsetZ = 0;
	let pointerDownScreen: { x: number; y: number } | null = null;
	let drawingZoneStart: { x: number; z: number } | null = null;
	let drawingZoneCurrent: { x: number; z: number } | null = null;
	let dropGhostState: {
		payload: PaletteDragPayload;
		x: number;
		z: number;
		valid: boolean;
	} | null = null;

	// --- GLB asset loading (mapped via assetMapping.ts / mapping.txt) ---
	const gltfLoader = new GLTFLoader();
	const gltfCache = new Map<string, Promise<import('three/examples/jsm/loaders/GLTFLoader.js').GLTF>>();
	const modelTemplateCache = new Map<string, THREE.Object3D>();
	const mixers: THREE.AnimationMixer[] = [];
	let sharedLocomotionClips: THREE.AnimationClip[] = [];
	let mannequinTemplate: THREE.Object3D | null = null; // reference only, never added to scene
	let assetLoadToken = 0;

	function loadGltf(url: string) {
		if (!gltfCache.has(url)) {
			gltfCache.set(
				url,
				new Promise((resolve, reject) => {
					gltfLoader.load(url, resolve, undefined, reject);
				})
			);
		}
		return gltfCache.get(url)!;
	}

	function cloneModel(source: THREE.Object3D): THREE.Object3D {
		// Skeleton-aware clone for skinned characters (per mapping rule).
		const cloned = SkeletonUtils.clone(source) as THREE.Object3D;
		cloned.traverse((obj) => {
			const mesh = obj as THREE.Mesh;
			if (mesh.isMesh) {
				mesh.castShadow = false;
				mesh.receiveShadow = false;
				if (Array.isArray(mesh.material)) mesh.material = mesh.material.map((m) => m.clone());
				else if (mesh.material) mesh.material = mesh.material.clone();
			}
		});
		return cloned;
	}

	function measureBounds(obj: THREE.Object3D) {
		const box = new THREE.Box3().setFromObject(obj);
		const size = new THREE.Vector3();
		const center = new THREE.Vector3();
		box.getSize(size);
		box.getCenter(center);
		return { box, size, center };
	}

	/** Normalize a model so its base sits on y=0 and it fits target footprint/height. */
	function fitModelToFootprint(
		source: THREE.Object3D,
		targetWidth: number,
		targetDepth: number,
		targetHeight?: number,
		opts?: { uniformXZ?: boolean }
	): THREE.Object3D {
		const root = cloneModel(source);
		// Reset transforms before measuring
		root.position.set(0, 0, 0);
		root.rotation.set(0, 0, 0);
		root.scale.set(1, 1, 1);
		root.updateMatrixWorld(true);

		const { size } = measureBounds(root);
		const sx = size.x > 0.001 ? targetWidth / size.x : 1;
		const sz = size.z > 0.001 ? targetDepth / size.z : 1;
		// Default uniform XZ to preserve proportions; path/ground pieces can opt out.
		const uniformXZ = opts?.uniformXZ ?? true;
		const scaleX = uniformXZ ? Math.min(sx, sz) : sx;
		const scaleZ = uniformXZ ? Math.min(sx, sz) : sz;
		const sy = targetHeight && size.y > 0.001 ? targetHeight / size.y : Math.min(sx, sz);
		root.scale.set(scaleX, sy, scaleZ);
		root.updateMatrixWorld(true);

		// Recenter X/Z and sit base on y=0
		const { box: box2, center: c2 } = measureBounds(root);
		root.position.set(-c2.x, -box2.min.y, -c2.z);
		root.updateMatrixWorld(true);
		return root;
	}

	function disposeMixers() {
		for (const m of mixers) {
			m.stopAllAction();
			m.uncacheRoot(m.getRoot());
		}
		mixers.length = 0;
	}

	async function ensureModelTemplate(url: string): Promise<THREE.Object3D | null> {
		if (modelTemplateCache.has(url)) return modelTemplateCache.get(url)!;
		try {
			const gltf = await loadGltf(url);
			// Keep the original scene as template (do not mutate it directly when cloning)
			modelTemplateCache.set(url, gltf.scene);
			return gltf.scene;
		} catch (err) {
			console.warn('[assetMapping] Failed to load GLB:', url, err);
			return null;
		}
	}

	/** Prepare shared locomotion clips and mannequin reference (not added to scene). */
	async function ensureAnimationLibrary() {
		if (sharedLocomotionClips.length > 0 && mannequinTemplate) return;
		try {
			const [manGltf, animGltf] = await Promise.all([
				loadGltf(ASSETS.humans.mannequin.url!),
				loadGltf(ASSETS.animations.locomotion.url!)
			]);
			mannequinTemplate = manGltf.scene;
			// Prefer clips from the animation file; fall back to mannequin clips if present.
			sharedLocomotionClips =
				animGltf.animations.length > 0 ? animGltf.animations : manGltf.animations;
		} catch (err) {
			console.warn('[assetMapping] Failed to load animation library:', err);
			sharedLocomotionClips = [];
			mannequinTemplate = null;
		}
	}

	function attachLocomotion(targetRoot: THREE.Object3D, clipNameHint?: string) {
		if (sharedLocomotionClips.length === 0) return;
		// Try to bind clips; if skeleton is incompatible, this may throw or look wrong.
		// We guard with try/catch and fall back to static pose per mapping rules.
		try {
			const mixer = new THREE.AnimationMixer(targetRoot);
			// Pick a locomotion-like clip (walk/run/idle) if names exist, else first.
			const preferred =
				sharedLocomotionClips.find((c) => /walk|run|locomot/i.test(c.name)) ??
				sharedLocomotionClips.find((c) => /idle/i.test(c.name)) ??
				sharedLocomotionClips[0];
			const action = mixer.clipAction(preferred);
			action.play();
			mixers.push(mixer);
		} catch (err) {
			console.warn('[assetMapping] Could not attach locomotion (rig mismatch) - static fallback.', err);
		}
	}

	function trackTex(tex: THREE.CanvasTexture): THREE.CanvasTexture {
		tex.colorSpace = THREE.SRGBColorSpace;
		disposableTextures.push(tex);
		return tex;
	}

	function disposeGroupChildren(group: THREE.Group | null) {
		if (!group) return;
		while (group.children.length > 0) {
			const child = group.children.pop()!;
			child.traverse((obj) => {
				const mesh = obj as THREE.Mesh;
				if (mesh.geometry) mesh.geometry.dispose();
				const mat = mesh.material;
				if (mat && !Array.isArray(mat) && mat instanceof THREE.MeshLambertMaterial && mat.map?.userData.ownedPaving) mat.map.dispose();
				if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
				else if (mat) mat.dispose();
			});
		}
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

	function createStageBannerTexture(label: string): THREE.CanvasTexture {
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
		ctx.font = '700 30px Inter, sans-serif';
		ctx.textAlign = 'center';
		ctx.textBaseline = 'middle';
		ctx.fillText(label.toUpperCase().slice(0, 22), 256, 50);

		ctx.fillStyle = '#7dd3fc';
		ctx.font = '600 17px JetBrains Mono, monospace';
		ctx.fillText('WINTER FAIR STAGE', 256, 92);
		return trackTex(new THREE.CanvasTexture(c));
	}

	function createPathArrowTexture(repeatX: number): THREE.CanvasTexture {
		const c = document.createElement('canvas');
		c.width = 128;
		c.height = 64;
		const ctx = c.getContext('2d')!;

		ctx.fillStyle = 'rgba(245, 158, 11, 0.34)';
		ctx.fillRect(0, 0, 128, 64);

		// Walkway edge stripes
		ctx.fillStyle = 'rgba(251, 191, 36, 0.85)';
		ctx.fillRect(0, 0, 128, 5);
		ctx.fillRect(0, 59, 128, 5);

		// Center dashed guide + bidirectional forward/backward arrows
		ctx.strokeStyle = '#fef3c7';
		ctx.lineWidth = 3;
		ctx.lineCap = 'round';
		ctx.lineJoin = 'round';

		// Horizontal shaft
		ctx.beginPath();
		ctx.moveTo(22, 32);
		ctx.lineTo(106, 32);
		ctx.stroke();

		// Left arrowhead (backward)
		ctx.beginPath();
		ctx.moveTo(35, 21);
		ctx.lineTo(20, 32);
		ctx.lineTo(35, 43);
		ctx.stroke();

		// Right arrowhead (forward)
		ctx.beginPath();
		ctx.moveTo(93, 21);
		ctx.lineTo(108, 32);
		ctx.lineTo(93, 43);
		ctx.stroke();

		const tex = trackTex(new THREE.CanvasTexture(c));
		tex.wrapS = THREE.RepeatWrapping;
		tex.wrapT = THREE.ClampToEdgeWrapping;
		tex.repeat.set(Math.max(1, repeatX), 1);
		return tex;
	}

	function createOpenAreaTexture(isAutoFilled: boolean): THREE.CanvasTexture {
		const c = document.createElement('canvas');
		c.width = 128;
		c.height = 128;
		const ctx = c.getContext('2d')!;

		ctx.fillStyle = isAutoFilled ? 'rgba(16, 185, 129, 0.14)' : 'rgba(16, 185, 129, 0.24)';
		ctx.fillRect(0, 0, 128, 128);

		// Subtle omni-directional 4-way movement indicator in tile center
		ctx.strokeStyle = isAutoFilled ? 'rgba(110, 231, 183, 0.36)' : 'rgba(167, 243, 208, 0.55)';
		ctx.lineWidth = 2;
		ctx.beginPath();
		ctx.moveTo(64, 34);
		ctx.lineTo(64, 94);
		ctx.moveTo(34, 64);
		ctx.lineTo(94, 64);
		// N, S, W, E arrowheads
		ctx.moveTo(57, 41);
		ctx.lineTo(64, 34);
		ctx.lineTo(71, 41);
		ctx.moveTo(57, 87);
		ctx.lineTo(64, 94);
		ctx.lineTo(71, 87);
		ctx.moveTo(41, 57);
		ctx.lineTo(34, 64);
		ctx.lineTo(41, 71);
		ctx.moveTo(87, 57);
		ctx.lineTo(94, 64);
		ctx.lineTo(87, 71);
		ctx.stroke();

		const tex = trackTex(new THREE.CanvasTexture(c));
		tex.wrapS = THREE.RepeatWrapping;
		tex.wrapT = THREE.RepeatWrapping;
		return tex;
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

	function createBuildingMesh(
		buildingType: BuildingType,
		fp: SizeDimensions,
		label: string,
		isSittingArea: boolean,
		idx: number
	): THREE.Group {
		const g = new THREE.Group();
		const w = fp.widthM;
		const d = fp.depthM;

		if (buildingType === 'Stall') {
			const body = new THREE.Mesh(
				new THREE.BoxGeometry(Math.max(0.6, w - 0.15), 2.2, Math.max(0.6, d - 0.15)),
				new THREE.MeshStandardMaterial({ color: '#5c3720', roughness: 0.85 })
			);
			body.position.y = 1.1;
			g.add(body);

			const win = new THREE.Mesh(
				new THREE.BoxGeometry(Math.max(0.5, w * 0.7), 0.85, 0.14),
				new THREE.MeshStandardMaterial({
					color: '#fef3c7',
					emissive: '#f59e0b',
					emissiveIntensity: 1.35,
					roughness: 0.25
				})
			);
			win.position.set(0, 1.45, d / 2 - 0.04);
			g.add(win);

			const longX = w >= d;
			const roofGeo = longX
				? createGableRoofGeo(d + 0.5, 1.15, w + 0.4)
				: createGableRoofGeo(w + 0.5, 1.15, d + 0.4);
			if (longX) roofGeo.rotateY(Math.PI / 2);
			const awningTex =
				idx % 2 === 0
					? createAwningTexture('#991b1b', '#fef3c7')
					: createAwningTexture('#14532d', '#fef3c7');
			const roof = new THREE.Mesh(
				roofGeo,
				new THREE.MeshStandardMaterial({ map: awningTex, roughness: 0.72 })
			);
			roof.position.y = 2.2;
			g.add(roof);
		} else if (buildingType === 'HeaterTent') {
			const poleMat = new THREE.MeshStandardMaterial({
				color: '#292524',
				metalness: 0.5,
				roughness: 0.45
			});
			const rx = Math.max(0.3, w / 2 - 0.28);
			const rz = Math.max(0.3, d / 2 - 0.28);
			[
				[-rx, -rz],
				[rx, -rz],
				[-rx, rz],
				[rx, rz]
			].forEach(([px, pz]) => {
				const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 2.5, 6), poleMat);
				pole.position.set(px, 1.25, pz);
				g.add(pole);
			});

			const brazier = new THREE.Mesh(
				new THREE.CylinderGeometry(0.45, 0.65, 1.25, 8),
				new THREE.MeshStandardMaterial({
					color: '#ffedd5',
					emissive: '#f97316',
					emissiveIntensity: 2.0
				})
			);
			brazier.position.y = 0.625;
			g.add(brazier);

			const canopy = new THREE.Mesh(
				new THREE.ConeGeometry(Math.max(w, d) * 0.58, 1.9, 8),
				new THREE.MeshStandardMaterial({
					color: isSittingArea ? '#0f766e' : '#b45309',
					emissive: isSittingArea ? '#0d9488' : '#ea580c',
					emissiveIntensity: 0.35,
					roughness: 0.7
				})
			);
			canopy.position.y = 3.45;
			g.add(canopy);

			const haloGeo = new THREE.CircleGeometry(Math.max(w, d) * 0.54, 24);
			haloGeo.rotateX(-Math.PI / 2);
			const halo = new THREE.Mesh(
				haloGeo,
				new THREE.MeshBasicMaterial({
					color: isSittingArea ? '#2dd4bf' : '#fb923c',
					transparent: true,
					opacity: 0.22,
					depthWrite: false
				})
			);
			halo.position.y = 0.06;
			g.add(halo);

			if (isSittingArea) {
				const benchMat = new THREE.MeshStandardMaterial({ color: '#92400e', roughness: 0.85 });
				const bx = Math.max(1.2, w * 0.28);
				const bz = Math.max(1.0, d * 0.26);
				[
					[0, -bz, Math.min(3.2, w * 0.35), 0.7],
					[0, bz, Math.min(3.2, w * 0.35), 0.7],
					[-bx, 0, 0.7, Math.min(2.8, d * 0.35)],
					[bx, 0, 0.7, Math.min(2.8, d * 0.35)]
				].forEach(([sx, sz, sw, sd]) => {
					const bench = new THREE.Mesh(new THREE.BoxGeometry(sw, 0.45, sd), benchMat);
					bench.position.set(sx, 0.225, sz);
					g.add(bench);
				});
			}

			if (heaterLights.length < 4) {
				const pl = new THREE.PointLight('#fb923c', 22, 20, 1.5);
				pl.position.set(0, 2.8, 0);
				g.add(pl);
				heaterLights.push(pl);
			}
		} else {
			// Stage
			const deck = new THREE.Mesh(
				new THREE.BoxGeometry(w, 1.2, d),
				new THREE.MeshStandardMaterial({ color: '#1e1b4b', roughness: 0.55 })
			);
			deck.position.y = 0.6;
			g.add(deck);

			const screen = new THREE.Mesh(
				new THREE.BoxGeometry(Math.max(1, w * 0.88), 4.1, 0.4),
				new THREE.MeshStandardMaterial({
					map: createStageBannerTexture(label),
					emissive: '#3730a3',
					emissiveIntensity: 0.32
				})
			);
			screen.position.set(0, 3.25, -d / 2 + 0.45);
			g.add(screen);

			const trussMat = new THREE.MeshStandardMaterial({
				color: '#64748b',
				metalness: 0.8,
				roughness: 0.3
			});
			[-w / 2 + 0.35, w / 2 - 0.35].forEach((tx) => {
				const tower = new THREE.Mesh(new THREE.BoxGeometry(0.4, 5.6, 0.4), trussMat);
				tower.position.set(tx, 2.8, d / 2 - 0.4);
				g.add(tower);
			});
			const rig = new THREE.Mesh(new THREE.BoxGeometry(w, 0.32, 0.32), trussMat);
			rig.position.set(0, 5.5, d / 2 - 0.4);
			g.add(rig);

			[-w * 0.25, w * 0.25].forEach((ox) => {
				const coneGeo = new THREE.ConeGeometry(2.8, 12, 14, 1, true);
				coneGeo.translate(0, -6, 0);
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
				beam.position.set(ox, 5.4, d / 2 - 0.35);
				beam.rotation.x = 0.55;
				g.add(beam);
				spotBeams.push(beam);
			});
		}

		return g;
	}

	function rebuildWorld() {
		if (!worldGroup) return;
		disposeGroupChildren(worldGroup);

		const layout = fairStore.activeLayout;
		const w = layout.widthM;
		const l = layout.lengthM;
		const halfW = w / 2;
		const halfL = l / 2;
		const token = ++assetLoadToken;

		// The same baked snow texture and repeat scale as Game mode.
		const outerGeo = new THREE.PlaneGeometry(w + 120, l + 120);
		outerGeo.rotateX(-Math.PI / 2);
		const outer = new THREE.Mesh(
			outerGeo,
			new THREE.MeshLambertMaterial()
		);
		outer.position.y = -0.08;
		const snowMap = new THREE.CanvasTexture(getGameSnowCanvas());
		snowMap.colorSpace = THREE.SRGBColorSpace;
		snowMap.anisotropy = 8;
		snowMap.wrapS = snowMap.wrapT = THREE.RepeatWrapping;
		snowMap.repeat.set((w + 120) / 30, (l + 120) / 30);
		outer.material.map = snowMap;
		worldGroup.add(outer);

		// Crisp metric grid lines inside layout bounds
		const pts: number[] = [];
		for (let x = 0; x <= w; x += 2) {
			pts.push(x - halfW, 0.01, -halfL, x - halfW, 0.01, halfL);
		}
		for (let z = 0; z <= l; z += 2) {
			pts.push(-halfW, 0.01, z - halfL, halfW, 0.01, z - halfL);
		}
		const gridGeo = new THREE.BufferGeometry();
		gridGeo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
		worldGroup.add(
			new THREE.LineSegments(
				gridGeo,
				new THREE.LineBasicMaterial({ color: '#334155', transparent: true, opacity: 0.42 })
			)
		);

		// Perimeter border frame
		const borderMat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.5 });
		const edges: Array<[number, number, number, number, number, number]> = [
			[w + 0.4, 0.45, 0.3, 0, 0.22, -halfL],
			[w + 0.4, 0.45, 0.3, 0, 0.22, halfL],
			[0.3, 0.45, l, -halfW, 0.22, 0],
			[0.3, 0.45, l, halfW, 0.22, 0]
		];
		for (const [bw, bh, bd, bx, by, bz] of edges) {
			const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), borderMat);
			m.position.set(bx, by, bz);
			worldGroup.add(m);
		}

		// Mapped decorations/rides/humans (scene dressing; not buildings/paths).
		void rebuildDecorations(token);
	}

	function hashString(s: string): number {
		let h = 0;
		for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
		return Math.abs(h);
	}

	function canPlaceDecoration(
		x: number,
		z: number,
		radius: number,
		layoutW: number,
		layoutL: number,
		buildings: PlacedBuilding[],
		sizeDefaults: SizeDefaults,
		extraBlocked: Array<{ x: number; z: number; r: number }>
	): boolean {
		// keep inside layout bounds with a small margin
		if (x < radius || z < radius || x > layoutW - radius || z > layoutL - radius) return false;
		for (const b of buildings) {
			const fp = getBuildingFootprint(b, sizeDefaults);
			const hw = fp.widthM / 2 + radius + 0.4;
			const hd = fp.depthM / 2 + radius + 0.4;
			if (Math.abs(x - b.x) < hw && Math.abs(z - b.z) < hd) return false;
		}
		// keep clear of path centerlines (simple distance check)
		for (const p of fairStore.activeLayout.paths) {
			const dx = p.x2 - p.x1;
			const dz = p.z2 - p.z1;
			const len2 = dx * dx + dz * dz || 1;
			const t = Math.max(0, Math.min(1, ((x - p.x1) * dx + (z - p.z1) * dz) / len2));
			const px = p.x1 + t * dx;
			const pz = p.z1 + t * dz;
			const dist = Math.hypot(x - px, z - pz);
			if (dist < (p.widthM / 2 + radius + 0.3)) return false;
		}
		for (const b of extraBlocked) {
			if (Math.hypot(x - b.x, z - b.z) < radius + b.r + 0.3) return false;
		}
		return true;
	}

	async function rebuildDecorations(token: number) {
		if (!worldGroup || !scene) return;
		// token is provided by caller; caller should bump assetLoadToken to invalidate prior runs.
		// Remove previous decoration group
		const prev = worldGroup.getObjectByName('decorations');
		if (prev) {
			worldGroup.remove(prev);
			prev.traverse((obj) => {
				const mesh = obj as THREE.Mesh;
				mesh.geometry?.dispose?.();
				const mat = mesh.material as any;
				if (Array.isArray(mat)) mat.forEach((m: any) => m.dispose?.());
				else mat?.dispose?.();
			});
		}
		disposeMixers();

		const layout = fairStore.activeLayout;
		const w = layout.widthM;
		const l = layout.lengthM;
		const halfW = w / 2;
		const halfL = l / 2;
		const sizeDefaults = fairStore.sizeDefaults;
		const decoGroup = new THREE.Group();
		decoGroup.name = 'decorations';
		worldGroup.add(decoGroup);

		const placed: Array<{ x: number; z: number; r: number }> = [];

		const addModel = async (
			def: { url: string | null; role: string; category: string },
			x: number,
			z: number,
			targetW: number,
			targetD: number,
			targetH?: number,
			yaw = 0,
			opts?: { tagBuildingId?: string; animate?: boolean; kind?: string }
		) => {
			if (!def.url) return null;
			const template = await ensureModelTemplate(def.url);
			if (!template || token !== assetLoadToken || !worldGroup) return null;
			const model = fitModelToFootprint(template, targetW, targetD, targetH);
			model.position.x += x - halfW;
			model.position.z += z - halfL;
			model.rotation.y = yaw;
			model.name = `${def.category}:${def.role}`;
			model.userData = { ...model.userData, assetRole: def.role, assetCategory: def.category };
			if (opts?.tagBuildingId) {
				// Don't tag as buildingId for picking unless intended; decorations shouldn't be selectable as buildings.
				model.userData.linkedBuildingId = opts.tagBuildingId;
			}
			decoGroup.add(model);
			if (opts?.animate) attachLocomotion(model);
			return model;
		};

		// Reserve a visible spot for the game-style Ferris wheel before placing trees.
		const wheelSpots: Array<{ x: number; z: number }> = [];
		for (let x = 4.5; x <= w - 4.5; x += 1.5)
			for (let z = 4.5; z <= l - 4.5; z += 1.5) wheelSpots.push({ x, z });
		wheelSpots.sort((a,b) =>
			Math.hypot(a.x-w*.5, a.z-l*.28) - Math.hypot(b.x-w*.5, b.z-l*.28));
		let wheelRadius = 4.5;
		let wheelSpot = wheelSpots.find(p => canPlaceDecoration(p.x, p.z, wheelRadius, w, l, layout.buildings, sizeDefaults, placed));
		if (!wheelSpot) {
			wheelRadius = 2.5;
			wheelSpot = wheelSpots.find(p => canPlaceDecoration(p.x, p.z, wheelRadius, w, l, layout.buildings, sizeDefaults, placed));
		}
		if (wheelSpot) {
			await addModel(RIDE_DEFS[0], wheelSpot.x, wheelSpot.z, wheelRadius*1.7, wheelRadius*1.7, wheelRadius*2, 0);
			placed.push({ ...wheelSpot, r: wheelRadius });
		}

		// --- Trees (decorations) around perimeter and corners ---
		const treeDefs = DECORATION_TREE_DEFS;
		const treeSlots: Array<{ x: number; z: number }> = [];
		const margin = 1.6;
		const step = 4.5;
		for (let x = margin; x <= w - margin; x += step) {
			treeSlots.push({ x, z: margin });
			treeSlots.push({ x, z: l - margin });
		}
		for (let z = margin + step; z <= l - margin - step; z += step) {
			treeSlots.push({ x: margin, z });
			treeSlots.push({ x: w - margin, z });
		}
		// A few interior clusters in empty corners
		treeSlots.push({ x: w * 0.15, z: l * 0.15 }, { x: w * 0.85, z: l * 0.15 }, { x: w * 0.15, z: l * 0.85 }, { x: w * 0.85, z: l * 0.85 });

		for (let i = 0; i < treeSlots.length; i++) {
			const slot = treeSlots[i];
			const def = treeDefs[hashString(`${layout.id}-tree-${i}`) % treeDefs.length];
			const r = def.role === 'WinterFir' ? 1.0 : 1.4;
			if (!canPlaceDecoration(slot.x, slot.z, r, w, l, layout.buildings, sizeDefaults, placed)) continue;
			const targetH = def.role === 'WinterFir' ? 3.2 : def.role === 'WinterOak' ? 4.2 : 4.8;
			const tw = def.role === 'WinterFir' ? 1.8 : 2.6;
			await addModel(def, slot.x, slot.z, tw, tw, targetH, (hashString(`r${i}`) % 628) / 100);
			placed.push({ x: slot.x, z: slot.z, r });
		}

		// --- Lamps (decorations) along paths and near entrances ---
		const lampDefs = DECORATION_LAMP_DEFS;
		let lampIdx = 0;
		for (const p of layout.paths) {
			const dx = p.x2 - p.x1;
			const dz = p.z2 - p.z1;
			const len = Math.hypot(dx, dz);
			if (len < 0.5) continue;
			const nx = -dz / len;
			const nz = dx / len;
			const spacing = 5;
			const count = Math.max(1, Math.floor(len / spacing));
			for (let k = 0; k <= count; k++) {
				const t = count === 0 ? 0.5 : k / count;
				const bx = p.x1 + dx * t;
				const bz = p.z1 + dz * t;
				const side = k % 2 === 0 ? 1 : -1;
				const offset = p.widthM / 2 + 0.9;
				const lx = bx + nx * offset * side;
				const lz = bz + nz * offset * side;
				const def = lampDefs[lampIdx % lampDefs.length];
				const r = 0.35;
				if (canPlaceDecoration(lx, lz, r, w, l, layout.buildings, sizeDefaults, placed)) {
					await addModel(def, lx, lz, 0.6, 0.6, 2.6, 0);
					placed.push({ x: lx, z: lz, r });
				}
				lampIdx++;
			}
		}
		// A couple of entrance lamps near bottom edge
		for (const [lx, lz] of [
			[w * 0.5 - 2, l - 1.2],
			[w * 0.5 + 2, l - 1.2]
		]) {
			const def = lampDefs[lampIdx++ % lampDefs.length];
			if (canPlaceDecoration(lx, lz, 0.35, w, l, layout.buildings, sizeDefaults, placed)) {
				await addModel(def, lx, lz, 0.6, 0.6, 2.8, 0);
				placed.push({ x: lx, z: lz, r: 0.35 });
			}
		}

		// --- Rides (mapped ride assets) - placed in open areas where they fit ---
		const rideTargets = [
			{ def: RIDE_DEFS[1], tw: 4.5, td: 4.5, th: 3.2, r: 2.6 }, // spinning cup (large)
			{ def: RIDE_DEFS[2], tw: 5.5, td: 3.5, th: 4.0, r: 3.0 } // swinging ship (large)
		];
		const rideCandidates: Array<{ x: number; z: number }> = [];
		// Prefer open areas
		for (const oa of layout.openAreas) {
			rideCandidates.push({ x: oa.x + oa.widthM * 0.3, z: oa.z + oa.lengthM * 0.3 });
			rideCandidates.push({ x: oa.x + oa.widthM * 0.7, z: oa.z + oa.lengthM * 0.7 });
		}
		// Fallback spots
		rideCandidates.push(
			{ x: w * 0.75, z: l * 0.35 },
			{ x: w * 0.25, z: l * 0.75 },
			{ x: w * 0.75, z: l * 0.75 },
			{ x: w * 0.5, z: l * 0.25 }
		);
		let rideCandidateIdx = 0;
		for (const ride of rideTargets) {
			let placedRide = false;
			for (let tries = 0; tries < rideCandidates.length && !placedRide; tries++) {
				const c = rideCandidates[(rideCandidateIdx + tries) % rideCandidates.length];
				if (!canPlaceDecoration(c.x, c.z, ride.r, w, l, layout.buildings, sizeDefaults, placed)) continue;
				await addModel(ride.def, c.x, c.z, ride.tw, ride.td, ride.th, 0, { animate: true, kind: 'ride' });
				placed.push({ x: c.x, z: c.z, r: ride.r });
				placedRide = true;
				rideCandidateIdx = (rideCandidateIdx + tries + 1) % rideCandidates.length;
			}
		}

		// --- Shopkeeper humans (mapped human asset) near stalls + shared locomotion ---
		await ensureAnimationLibrary();
		if (token !== assetLoadToken || !worldGroup) return;
		const shopTemplate = await ensureModelTemplate(ASSETS.humans.shopkeeper.url!);
		for (const b of layout.buildings) {
			if (b.buildingType !== 'Stall') continue;
			const fp = getBuildingFootprint(b, sizeDefaults);
			// Place shopkeeper behind/near stall front
			const sx = b.x + fp.widthM * 0.25;
			const sz = b.z + fp.depthM / 2 + 0.7;
			const r = 0.4;
			if (!canPlaceDecoration(sx, sz, r, w, l, layout.buildings.filter((x) => x.id !== b.id), sizeDefaults, placed)) {
				// try the other side
				const altZ = b.z - fp.depthM / 2 - 0.7;
				if (!canPlaceDecoration(sx, altZ, r, w, l, layout.buildings.filter((x) => x.id !== b.id), sizeDefaults, placed)) continue;
				if (!shopTemplate) continue;
				const model = fitModelToFootprint(shopTemplate, 0.8, 0.8, 1.8);
				model.position.x += sx - halfW;
				model.position.z += altZ - halfL;
				model.rotation.y = Math.PI;
				model.name = 'Human:Shopkeeper';
				decoGroup.add(model);
				attachLocomotion(model);
				placed.push({ x: sx, z: altZ, r });
				continue;
			}
			if (!shopTemplate) continue;
			const model = fitModelToFootprint(shopTemplate, 0.8, 0.8, 1.8);
			model.position.x += sx - halfW;
			model.position.z += sz - halfL;
			model.rotation.y = 0;
			model.name = 'Human:Shopkeeper';
			decoGroup.add(model);
			attachLocomotion(model);
			placed.push({ x: sx, z: sz, r });
		}
	}

	function rebuildBuildings() {
		if (!buildingGroup) return;
		disposeGroupChildren(buildingGroup);
		buildingMeshes = [];
		heaterLights = [];
		spotBeams = [];

		const layout = fairStore.activeLayout;
		const sizeDefaults = fairStore.sizeDefaults;
		const halfW = layout.widthM / 2;
		const halfL = layout.lengthM / 2;
		const token = ++assetLoadToken;

		layout.buildings.forEach((b: PlacedBuilding, idx: number) => {
			const fp = getBuildingFootprint(b, sizeDefaults);
			const group = new THREE.Group();
			group.position.set(b.x - halfW, 0, b.z - halfL);
			group.userData = { buildingId: b.id };

			const selected = b.id === fairStore.selectedBuildingId;
			const warn = isUltraLargeDisallowed(b);

			const addSelectionRing = () => {
				if (!(selected || warn)) return;
				const ringGeo = new THREE.EdgesGeometry(
					new THREE.BoxGeometry(fp.widthM + 0.35, 0.12, fp.depthM + 0.35)
				);
				const ring = new THREE.LineSegments(
					ringGeo,
					new THREE.LineBasicMaterial({ color: warn ? '#ef4444' : '#38bdf8' })
				);
				ring.position.y = 0.08;
				ring.name = 'selection-ring';
				group.add(ring);
			};

			const attachPickingData = (obj: THREE.Object3D) => {
				obj.userData = { ...obj.userData, buildingId: b.id };
				obj.traverse((child) => {
					child.userData = { ...child.userData, buildingId: b.id };
				});
			};

			// Missing BuildingType models (HeaterTent, Stage, Barricade, SittingArea) -> Three.js default primitives.
			// Stall has mapped GLB assets.
			if (b.buildingType === 'Stall') {
				const stallDef = getStallAssetDef(b.id, b.label);
				// Procedural fallback while GLB loads
				const fallback = createBuildingMesh('Stall', fp, b.label, false, idx);
				fallback.name = 'stall-fallback';
				attachPickingData(fallback);
				group.add(fallback);
				addSelectionRing();

				void (async () => {
					const template = stallDef.url ? await ensureModelTemplate(stallDef.url) : null;
					if (!buildingGroup || token !== assetLoadToken || !template) return;
					// Remove fallback
					const fb = group.getObjectByName('stall-fallback');
					if (fb) {
						group.remove(fb);
						fb.traverse((obj) => {
							const mesh = obj as THREE.Mesh;
							mesh.geometry?.dispose?.();
							const mat = mesh.material as any;
							if (Array.isArray(mat)) mat.forEach((m: any) => m.dispose?.());
							else mat?.dispose?.();
						});
					}
					const model = fitModelToFootprint(template, fp.widthM, fp.depthM);
					model.name = `asset:${stallDef.role}`;
					attachPickingData(model);
					group.add(model);
				})();
			} else {
				// Default Three.js primitive for missing-mapped building types (HeaterTent/Stage/others).
				const model = createBuildingMesh(
					b.buildingType,
					fp,
					b.label,
					Boolean(b.isSittingArea),
					idx
				);
				attachPickingData(model);
				group.add(model);
				addSelectionRing();
			}

			buildingGroup!.add(group);
			buildingMeshes.push(group);
		});

		// Refresh mapped decorations (trees/lamps/rides/shopkeepers) so they respect layout/building changes.
		void rebuildDecorations(token);
	}

	let pavingCanvas: HTMLCanvasElement | null = null;
	function cleanPaving(width: number, depth: number) {
		if (!pavingCanvas) {
			pavingCanvas = document.createElement('canvas');
			pavingCanvas.width = pavingCanvas.height = 1024;
			const ctx = pavingCanvas.getContext('2d')!;
			ctx.fillStyle = '#78858c';
			ctx.fillRect(0, 0, 1024, 1024);
			// Seamless staggered stone courses with fine, low-contrast joints.
			const colors = ['#a8b3b9', '#adb7bc', '#a4afb5', '#aab5ba'];
			for (let row = 0; row < 8; row++) {
				for (let col = -1; col <= 8; col++) {
					const x = col * 128 + (row % 2) * 64;
					const y = row * 128;
					ctx.fillStyle = colors[((col + 8) * 3 + row * 7) % colors.length];
					ctx.fillRect(x + 2, y + 2, 124, 124);
				}
			}
		}
		const texture = new THREE.CanvasTexture(pavingCanvas);
		texture.colorSpace = THREE.SRGBColorSpace;
		texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
		texture.repeat.set(width / 4, depth / 4);
		texture.anisotropy = Math.min(8, renderer?.capabilities.getMaxAnisotropy() ?? 1);
		texture.magFilter = THREE.LinearFilter;
		texture.minFilter = THREE.LinearMipMapLinearFilter;
		texture.userData.ownedPaving = true;
		return texture;
	}

	function addPathMesh(
		group: THREE.Group,
		p: PathZone,
		halfW: number,
		halfL: number,
		selected: boolean,
		invalid = false
	) {
		const dx = p.x2 - p.x1;
		const dz = p.z2 - p.z1;
		const len = Math.max(0.5, Math.hypot(dx, dz));
		const angle = Math.atan2(dz, dx);

		if (fairStore.mode === 'simulate') {
			const surface = new THREE.Mesh(
				new THREE.PlaneGeometry(len, p.widthM).rotateX(-Math.PI / 2),
				new THREE.MeshLambertMaterial({ map: cleanPaving(len, p.widthM), side: THREE.DoubleSide })
			);
			surface.position.set((p.x1+p.x2)/2-halfW, .07, (p.z1+p.z2)/2-halfL);
			surface.rotation.y = -angle;
			surface.userData = { zoneId: p.id };
			surface.receiveShadow = true;
			group.add(surface);
			return;
		}

		// Procedural fallback (keeps direction arrows/selection clear).
		const tex = createPathArrowTexture(Math.max(1, Math.round(len / 4)));
		const geo = new THREE.PlaneGeometry(len, p.widthM);
		geo.rotateX(-Math.PI / 2);
		const mesh = new THREE.Mesh(
			geo,
			new THREE.MeshBasicMaterial({
				map: tex,
				color: invalid ? '#ef4444' : '#ffffff',
				transparent: true,
				opacity: invalid ? 0.75 : 1,
				depthWrite: false,
				side: THREE.DoubleSide
			})
		);
		mesh.position.set((p.x1 + p.x2) / 2 - halfW, 0.045, (p.z1 + p.z2) / 2 - halfL);
		mesh.rotation.y = -angle;
		mesh.userData = { zoneId: p.id };
		group.add(mesh);

		// Mapped asset: path_straight.glb for straight pedestrian path segments.
		void (async () => {
			const template = await ensureModelTemplate(ASSETS.paths.straight.url!);
			if (!template || mesh.parent !== group) return; // disposed/rebuilt
			const model = fitModelToFootprint(template, len, p.widthM, 0.18, { uniformXZ: false });
			model.position.set((p.x1 + p.x2) / 2 - halfW, 0.03, (p.z1 + p.z2) / 2 - halfL);
			// Re-seat to ground after fit
			const { box } = measureBounds(model);
			model.position.y += 0.03 - box.min.y;
			model.rotation.y = -angle;
			model.userData = { zoneId: p.id, assetRole: 'Straight' };
			model.traverse((child) => {
				child.userData = { ...child.userData, zoneId: p.id };
			});
			// Hide procedural texture once model is present.
			mesh.visible = false;
			group.add(model);
		})();

		if (selected || invalid) {
			const edge = new THREE.LineSegments(
				new THREE.EdgesGeometry(new THREE.BoxGeometry(len, 0.08, p.widthM)),
				new THREE.LineBasicMaterial({ color: invalid ? '#ef4444' : '#38bdf8' })
			);
			edge.position.copy(mesh.position);
			edge.rotation.y = -angle;
			group.add(edge);
		}
	}

	function addOpenAreaMesh(
		group: THREE.Group,
		oa: OpenAreaZone,
		halfW: number,
		halfL: number,
		selected: boolean
	) {
		if (fairStore.mode === 'simulate') {
			const surface = new THREE.Mesh(
				new THREE.PlaneGeometry(oa.widthM, oa.lengthM).rotateX(-Math.PI / 2),
				new THREE.MeshLambertMaterial({ map: cleanPaving(oa.widthM, oa.lengthM), color: '#e3e9ec', side: THREE.DoubleSide })
			);
			surface.position.set(oa.x+oa.widthM/2-halfW, .035, oa.z+oa.lengthM/2-halfL);
			surface.userData = { zoneId: oa.id };
			surface.receiveShadow = true;
			group.add(surface);
			return;
		}
		const tex = createOpenAreaTexture(Boolean(oa.isAutoFilled));
		tex.repeat.set(Math.max(1, Math.round(oa.widthM / 6)), Math.max(1, Math.round(oa.lengthM / 6)));
		const geo = new THREE.PlaneGeometry(oa.widthM, oa.lengthM);
		geo.rotateX(-Math.PI / 2);
		const mesh = new THREE.Mesh(
			geo,
			new THREE.MeshBasicMaterial({
				map: tex,
				transparent: true,
				depthWrite: false,
				side: THREE.DoubleSide
			})
		);
		mesh.position.set(oa.x + oa.widthM / 2 - halfW, 0.03, oa.z + oa.lengthM / 2 - halfL);
		mesh.userData = { zoneId: oa.id };
		group.add(mesh);

		// Mapped asset: path_plaza.glb as a wider open pedestrian gathering/circulation area visual.
		void (async () => {
			const template = await ensureModelTemplate(ASSETS.paths.plaza.url!);
			if (!template || mesh.parent !== group) return;
			const model = fitModelToFootprint(template, oa.widthM, oa.lengthM, 0.2, { uniformXZ: false });
			model.position.set(oa.x + oa.widthM / 2 - halfW, 0.025, oa.z + oa.lengthM / 2 - halfL);
			const { box } = measureBounds(model);
			model.position.y += 0.025 - box.min.y;
			model.userData = { zoneId: oa.id, assetRole: 'Plaza' };
			model.traverse((child) => {
				child.userData = { ...child.userData, zoneId: oa.id };
			});
			mesh.visible = false;
			group.add(model);
		})();

		const edge = new THREE.LineSegments(
			new THREE.EdgesGeometry(new THREE.BoxGeometry(oa.widthM, 0.05, oa.lengthM)),
			new THREE.LineBasicMaterial({
				color: selected ? '#38bdf8' : oa.isAutoFilled ? '#059669' : '#34d399',
				transparent: true,
				opacity: oa.isAutoFilled ? 0.55 : 0.85
			})
		);
		edge.position.copy(mesh.position);
		group.add(edge);
	}

	function rebuildZones() {
		if (!zoneGroup) return;
		disposeGroupChildren(zoneGroup);
		const layout = fairStore.activeLayout;
		const halfW = layout.widthM / 2;
		const halfL = layout.lengthM / 2;

		for (const oa of layout.openAreas) {
			addOpenAreaMesh(zoneGroup, oa, halfW, halfL, oa.id === fairStore.selectedZoneId);
		}
		for (const p of layout.paths) {
			addPathMesh(zoneGroup, p, halfW, halfL, p.id === fairStore.selectedZoneId);
		}
	}

	function rebuildPreview() {
		if (!previewGroup) return;
		disposeGroupChildren(previewGroup);

		const layout = fairStore.activeLayout;
		const halfW = layout.widthM / 2;
		const halfL = layout.lengthM / 2;

		if (dropGhostState) {
			const fp = fairStore.sizeDefaults[dropGhostState.payload.size];
			const color = dropGhostState.valid ? '#22d3ee' : '#ef4444';
			const ghost = new THREE.Mesh(
				new THREE.BoxGeometry(fp.widthM, 2.6, fp.depthM),
				new THREE.MeshBasicMaterial({
					color,
					transparent: true,
					opacity: 0.45,
					depthWrite: false
				})
			);
			ghost.position.set(dropGhostState.x - halfW, 1.3, dropGhostState.z - halfL);
			previewGroup.add(ghost);

			const edge = new THREE.LineSegments(
				new THREE.EdgesGeometry(new THREE.BoxGeometry(fp.widthM, 2.6, fp.depthM)),
				new THREE.LineBasicMaterial({ color })
			);
			edge.position.copy(ghost.position);
			previewGroup.add(edge);
		}

		if (drawingZoneStart && drawingZoneCurrent) {
			if (fairStore.editTool === 'draw_path') {
				const sx = snapToGrid(drawingZoneStart.x);
				const sz = snapToGrid(drawingZoneStart.z);
				const ex = snapToGrid(drawingZoneCurrent.x);
				const ez = snapToGrid(drawingZoneCurrent.z);
				const previewPath = {
					id: 'preview-path',
					kind: 'Path' as const,
					x1: sx,
					z1: sz,
					x2: ex,
					z2: ez,
					widthM: 2.5
				};
				const invalid = !canPlacePathZone(
					previewPath,
					fairStore.activeLayout,
					fairStore.sizeDefaults
				);
				addPathMesh(previewGroup, previewPath, halfW, halfL, true, invalid);
			} else if (fairStore.editTool === 'draw_open_area') {
				const minX = snapToGrid(Math.min(drawingZoneStart.x, drawingZoneCurrent.x));
				const minZ = snapToGrid(Math.min(drawingZoneStart.z, drawingZoneCurrent.z));
				const maxX = snapToGrid(Math.max(drawingZoneStart.x, drawingZoneCurrent.x));
				const maxZ = snapToGrid(Math.max(drawingZoneStart.z, drawingZoneCurrent.z));
				if (maxX - minX >= 0.5 && maxZ - minZ >= 0.5) {
					addOpenAreaMesh(
						previewGroup,
						{
							id: 'preview-open',
							kind: 'OpenArea',
							x: minX,
							z: minZ,
							widthM: maxX - minX,
							lengthM: maxZ - minZ
						},
						halfW,
						halfL,
						true
					);
				}
			}
		}
	}

	function receiveAgentFrame() {
		const agents = fairStore.simState.agents;
		if (agents === currentAgents) return;
		const now = performance.now();
		previousAgents = new Map(currentAgents.map((agent) => [agent.id, agent]));
		currentAgents = agents;
		frameGapMs = Math.min(100, Math.max(1, now - frameTime));
		frameTime = now;
	}

	function updateAgentInstances() {
		if (!crowdMesh) return;
		for (const p of humans) p.body.count = p.coat.count = 0;
		const agents = currentAgents;
		if (fairStore.mode !== 'simulate' || agents.length === 0) {
			crowdMesh.count = 0;
			return;
		}
		const layout = fairStore.activeLayout;
		const halfW = layout.widthM / 2;
		const halfL = layout.lengthM / 2;
		const count = Math.min(agents.length, MAX_AGENTS);
		crowdMesh.count = humans.length ? 0 : count;
		const blend = Math.min(1, (performance.now() - frameTime) / frameGapMs);
		for (let i = 0; i < count; i++) {
			const agent = agents[i];
			const from = previousAgents.get(agent.id) ?? agent;
			dummy.position.set(
				from.x + (agent.x - from.x) * blend - halfW,
				0,
				from.z + (agent.z - from.z) * blend - halfL
			);
			dummy.scale.set(1, 1, 1);
			if (humans.length) {
				const dx = agent.x-from.x, dz = agent.z-from.z;
				const moving = Math.hypot(dx,dz) > 0.001;
				const walkCount = humans.length-1;
				const pose = humans[moving ? Math.floor(performance.now()/100 + i*1.37) % walkCount : walkCount];
				humanRotation.setFromAxisAngle(humanUp, moving ? Math.atan2(dx,dz) : Math.PI);
				humanMatrix.compose(dummy.position, humanRotation, humanScale);
				pose.body.setMatrixAt(pose.body.count++, humanMatrix);
				pose.coat.setMatrixAt(pose.coat.count, humanMatrix);
				pose.coat.setColorAt(pose.coat.count++, agent.id.startsWith('fair-staff-') ? staffCoat : coats[i % coats.length]);
			} else {
				dummy.updateMatrix();
				crowdMesh.setMatrixAt(i, dummy.matrix);
			}
		}
		crowdMesh.instanceMatrix.needsUpdate = true;
		for (const p of humans) {
			p.body.instanceMatrix.needsUpdate = p.coat.instanceMatrix.needsUpdate = true;
			if (p.coat.instanceColor) p.coat.instanceColor.needsUpdate = true;
		}
	}

	function setCameraView(preset: 'perspective' | 'top') {
		cameraMode = preset;
		if (!camera || !controls) return;
		const span = Math.max(fairStore.activeLayout.widthM, fairStore.activeLayout.lengthM);
		controls.target.set(0, 0, 0);
		if (preset === 'top') {
			camera.position.set(0, span * 1.15, 0.01);
		} else {
			camera.position.set(-span * 0.25, span * 0.78, span * 0.92);
		}
		controls.update();
	}

	function clientToLayoutFloor(clientX: number, clientY: number): { x: number; z: number } | null {
		if (!renderer || !camera) return null;
		const rect = renderer.domElement.getBoundingClientRect();
		pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
		pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
		raycaster.setFromCamera(pointerNdc, camera);
		if (!raycaster.ray.intersectPlane(floorPlane, hitPoint)) return null;
		return {
			x: hitPoint.x + fairStore.activeLayout.widthM / 2,
			z: hitPoint.z + fairStore.activeLayout.lengthM / 2
		};
	}

	function pickBuildingAt(clientX: number, clientY: number): string | null {
		if (!renderer || !camera) return null;
		const rect = renderer.domElement.getBoundingClientRect();
		pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
		pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
		raycaster.setFromCamera(pointerNdc, camera);
		const hits = raycaster.intersectObjects(buildingMeshes, true);
		if (hits.length === 0) return null;
		return (hits[0].object.userData?.buildingId as string | undefined) ?? null;
	}

	function pickZoneAt(clientX: number, clientY: number): string | null {
		if (!renderer || !camera || !zoneGroup) return null;
		const rect = renderer.domElement.getBoundingClientRect();
		pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
		pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
		raycaster.setFromCamera(pointerNdc, camera);
		const hits = raycaster.intersectObjects(zoneGroup.children, true);
		for (const hit of hits) {
			let obj: THREE.Object3D | null = hit.object;
			while (obj) {
				const zid = obj.userData?.zoneId as string | undefined;
				if (zid) return zid;
				obj = obj.parent;
			}
		}
		return null;
	}

	function handlePointerDown(e: PointerEvent) {
		if (e.button !== 0 || fairStore.mode !== 'edit') return;
		pointerDownScreen = { x: e.clientX, y: e.clientY };

		if (fairStore.editTool === 'draw_path' || fairStore.editTool === 'draw_open_area') {
			const pt = clientToLayoutFloor(e.clientX, e.clientY);
			if (!pt) return;
			drawingZoneStart = pt;
			drawingZoneCurrent = pt;
			if (controls) controls.enabled = false;
			rebuildPreview();
			return;
		}

		const pickedId = pickBuildingAt(e.clientX, e.clientY);
		if (pickedId) {
			fairStore.selectedBuildingId = pickedId;
			fairStore.selectedZoneId = null;
			if (fairStore.isOrganizingLayout) {
				const b = fairStore.activeLayout.buildings.find((item) => item.id === pickedId);
				const pt = clientToLayoutFloor(e.clientX, e.clientY);
				if (b && pt) {
					draggingBuildingId = pickedId;
					dragOffsetX = b.x - pt.x;
					dragOffsetZ = b.z - pt.z;
					if (controls) controls.enabled = false;
				}
			}
			return;
		}
	}

	function handlePointerMove(e: PointerEvent) {
		if (fairStore.mode !== 'edit') return;

		if (drawingZoneStart) {
			const pt = clientToLayoutFloor(e.clientX, e.clientY);
			if (pt) {
				drawingZoneCurrent = pt;
				rebuildPreview();
			}
			return;
		}

		if (draggingBuildingId) {
			const pt = clientToLayoutFloor(e.clientX, e.clientY);
			if (pt) {
				fairStore.moveBuilding(draggingBuildingId, pt.x + dragOffsetX, pt.z + dragOffsetZ);
			}
		}
	}

	function handlePointerUp(e: PointerEvent) {
		if (drawingZoneStart && drawingZoneCurrent) {
			if (fairStore.editTool === 'draw_path') {
				fairStore.addPathZone(
					drawingZoneStart.x,
					drawingZoneStart.z,
					drawingZoneCurrent.x,
					drawingZoneCurrent.z
				);
			} else if (fairStore.editTool === 'draw_open_area') {
				fairStore.addOpenAreaZone(
					drawingZoneStart.x,
					drawingZoneStart.z,
					drawingZoneCurrent.x,
					drawingZoneCurrent.z
				);
			}
			drawingZoneStart = null;
			drawingZoneCurrent = null;
			rebuildPreview();
		} else if (
			!draggingBuildingId &&
			pointerDownScreen &&
			fairStore.editTool === 'select' &&
			fairStore.mode === 'edit' &&
			Math.hypot(e.clientX - pointerDownScreen.x, e.clientY - pointerDownScreen.y) < 5
		) {
			const zid = pickZoneAt(e.clientX, e.clientY);
			fairStore.selectedBuildingId = null;
			fairStore.selectedZoneId = zid;
		}

		draggingBuildingId = null;
		pointerDownScreen = null;
		if (controls) controls.enabled = true;
	}

	function handleDragOver(e: DragEvent) {
		if (fairStore.mode !== 'edit') return;
		const payload = fairStore.activeDragItem;
		if (!payload) return;
		e.preventDefault();
		if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';

		const pt = clientToLayoutFloor(e.clientX, e.clientY);
		if (!pt) {
			dropGhostState = null;
			rebuildPreview();
			return;
		}

		const fp = fairStore.sizeDefaults[payload.size];
		const snapped = clampBuildingCenter(
			snapToGrid(pt.x),
			snapToGrid(pt.z),
			fp.widthM,
			fp.depthM,
			fairStore.activeLayout.widthM,
			fairStore.activeLayout.lengthM
		);
		const valid = canPlaceBuilding(
			{ x: snapped.x, z: snapped.z, widthM: fp.widthM, depthM: fp.depthM },
			fairStore.activeLayout,
			fairStore.sizeDefaults
		);

		dropGhostState = { payload, x: snapped.x, z: snapped.z, valid };
		rebuildPreview();
	}

	function handleDragLeave() {
		dropGhostState = null;
		rebuildPreview();
	}

	function handleDrop(e: DragEvent) {
		e.preventDefault();
		let payload = fairStore.activeDragItem;
		if (!payload && e.dataTransfer) {
			const raw = e.dataTransfer.getData('application/json');
			if (raw) {
				try {
					payload = JSON.parse(raw) as PaletteDragPayload;
				} catch {
					payload = null;
				}
			}
		}

		if (payload && fairStore.mode === 'edit') {
			const pt = clientToLayoutFloor(e.clientX, e.clientY);
			if (pt) {
				fairStore.addBuilding(payload, pt.x, pt.z);
			}
		}

		dropGhostState = null;
		fairStore.activeDragItem = null;
		rebuildPreview();
	}

	function handleKeyDown(e: KeyboardEvent) {
		if (fairStore.mode !== 'edit') return;
		const tag = (e.target as HTMLElement | null)?.tagName;
		if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
		if (e.key === 'Delete' || e.key === 'Backspace') {
			if (fairStore.selectedBuildingId) {
				fairStore.deleteBuilding(fairStore.selectedBuildingId);
			} else if (fairStore.selectedZoneId) {
				fairStore.deleteZone(fairStore.selectedZoneId);
			}
		}
	}

	onMount(() => {
		if (!hostEl) return;

		scene = new THREE.Scene();
		scene.background = new THREE.Color('#d5e6f2');
		scene.fog = new THREE.Fog('#d5e6f2', 120, 230);

		const w = hostEl.clientWidth || 800;
		const h = hostEl.clientHeight || 500;
		camera = new THREE.PerspectiveCamera(45, w / h, 0.5, 450);

		renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
		renderer.setSize(w, h);
		renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
		hostEl.appendChild(renderer.domElement);

		controls = new OrbitControls(camera, renderer.domElement);
		controls.enableDamping = true;
		controls.dampingFactor = 0.08;
		controls.screenSpacePanning = false;
		controls.maxPolarAngle = Math.PI * 0.47;
		controls.minDistance = 12;
		controls.maxDistance = 190;

		scene.add(new THREE.AmbientLight('#e6f2ff', 1.6));
		const moon = new THREE.DirectionalLight('#fff2d9', 2.2);
		moon.position.set(-28, 55, 24);
		scene.add(moon);

		worldGroup = new THREE.Group();
		restrictionGroup = new THREE.Group();
		zoneGroup = new THREE.Group();
		buildingGroup = new THREE.Group();
		previewGroup = new THREE.Group();
		scene.add(worldGroup, zoneGroup, buildingGroup, previewGroup, restrictionGroup);
		updateRestrictions();

		const agentGeo = new THREE.CapsuleGeometry(0.28, 0.82, 4, 8);
		agentGeo.translate(0, 0.7, 0);
		const agentMat = new THREE.MeshStandardMaterial({ color: '#38bdf8', roughness: 0.45 });
		crowdMesh = new THREE.InstancedMesh(agentGeo, agentMat, MAX_AGENTS);
		crowdMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
		crowdMesh.count = 0;
		scene.add(crowdMesh);
		void installHumans(scene);

		// Winter snow atmosphere
		const snowCount = 700;
		const snowPos = new Float32Array(snowCount * 3);
		for (let i = 0; i < snowCount; i++) {
			snowPos[i * 3] = (Math.random() - 0.5) * 120;
			snowPos[i * 3 + 1] = Math.random() * 48;
			snowPos[i * 3 + 2] = (Math.random() - 0.5) * 120;
		}
		const snowGeo = new THREE.BufferGeometry();
		snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
		const snowMat = new THREE.PointsMaterial({
			color: '#e0f2fe',
			size: 0.32,
			transparent: true,
			opacity: 0.5,
			depthWrite: false
		});
		snowPoints = new THREE.Points(snowGeo, snowMat);
		scene.add(snowPoints);

		setCameraView('perspective');
		rebuildWorld();
		rebuildBuildings();
		rebuildZones();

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

			if (controls && camera) {
				controls.update();
				if (controls.target.y < 0) {
					const dy = -controls.target.y;
					controls.target.y = 0;
					camera.position.y += dy;
				}
				if (camera.position.y < 0.8) {
					camera.position.y = 0.8;
				}
			}

			for (let i = 0; i < heaterLights.length; i++) {
				heaterLights[i].intensity = 20 + Math.sin(elapsed * 3.5 + i) * 4;
			}
			for (let i = 0; i < spotBeams.length; i++) {
				spotBeams[i].rotation.z = Math.sin(elapsed * 0.7 + i * 2.1) * 0.3;
			}
			for (const mixer of mixers) mixer.update(dt);
			if (snowPoints) {
				const attr = snowPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
				for (let i = 0; i < attr.count; i++) {
					let x = attr.getX(i) - 0.8 * dt;
					let y = attr.getY(i) - 3.2 * dt;
					if (y < 0) y = 48;
					if (x < -60) x = 60;
					attr.setXY(i, x, y);
				}
				attr.needsUpdate = true;
			}

			updateAgentInstances();
			updateHeat();

			if (renderer && scene && camera) {
				renderer.render(scene, camera);
			}
		};
		animate();

		return () => {
			cancelAnimationFrame(rafId);
			ro.disconnect();
			controls?.dispose();
			disposeGroupChildren(worldGroup);
			disposeGroupChildren(buildingGroup);
			disposeGroupChildren(zoneGroup);
			disposeGroupChildren(previewGroup);
			for (const t of disposableTextures) t.dispose();
			agentGeo.dispose();
			agentMat.dispose();
			snowGeo.dispose();
			snowMat.dispose();
			renderer?.dispose();
			renderer?.domElement.remove();
		};
	});

	$effect(() => {
		void fairStore.activeLayout.id;
		void fairStore.activeLayout.widthM;
		void fairStore.activeLayout.lengthM;
		rebuildWorld();
	});

	$effect(() => {
		void fairStore.activeLayout.buildings;
		void fairStore.sizeDefaults;
		void fairStore.selectedBuildingId;
		rebuildBuildings();
	});

	$effect(() => {
		void fairStore.activeLayout.paths;
		void fairStore.activeLayout.openAreas;
		void fairStore.selectedZoneId;
		rebuildZones();
	});

	$effect(() => {
		void fairStore.areaPreview;
		void fairStore.areaSettings;
		void fairStore.activeLayout.id;
		void fairStore.activeLayout.widthM;
		void fairStore.activeLayout.lengthM;
		void fairStore.mode;
		updateRestrictions();
	});

	$effect(() => {
		receiveAgentFrame();
	});
</script>

<svelte:window onkeydown={handleKeyDown} />

<div
	class="canvas-shell"
	class:drawing={fairStore.mode === 'edit' && fairStore.editTool !== 'select'}
	role="region"
	aria-label="3D Winter Fair Layout Canvas"
	bind:this={hostEl}
	onpointerdown={handlePointerDown}
	onpointermove={handlePointerMove}
	onpointerup={handlePointerUp}
	onpointercancel={handlePointerUp}
	ondragover={handleDragOver}
	ondragleave={handleDragLeave}
	ondrop={handleDrop}
>
	<div class="hud-top-left">
		<span class="pill pill-info">{fairStore.activeLayout.name}</span>
		<span class="pill mono">
			{formatDimensions(
				fairStore.activeLayout.widthM,
				fairStore.activeLayout.lengthM,
				fairStore.unit,
				1
			)}
		</span>
		{#if fairStore.mode === 'edit'}
			{#if fairStore.isOrganizingLayout}
				<span class="pill pill-amber">Organizing Layout · Drag assets to move</span>
			{:else}
				<span class="pill">Snap: 0.5 m</span>
			{/if}
		{:else}
			<span class="pill pill-safe">Simulate Mode (Read-Only Layout)</span>
		{/if}
	</div>

	<div class="hud-top-right">
		<button
			class="cam-btn"
			class:active={cameraMode === 'perspective'}
			onclick={() => setCameraView('perspective')}
		>
			3D View
		</button>
		<button
			class="cam-btn"
			class:active={cameraMode === 'top'}
			onclick={() => setCameraView('top')}
		>
			Top-Down
		</button>
	</div>

	<div class="zone-legend">
		<div class="leg-item">
			<span class="swatch swatch-path">↔</span>
			<span>Path <small>(1D: Forward &amp; Backward)</small></span>
		</div>
		<div class="leg-item">
			<span class="swatch swatch-open">✛</span>
			<span>Open Area <small>(2D: Any Direction)</small></span>
		</div>
		<div class="leg-item">
			<span class="swatch swatch-auto"></span>
			<span>Unassigned <small>(Auto-fills as Open Area on Simulate)</small></span>
		</div>
	</div>

	{#if fairStore.mode === 'edit'}
		<div class="hint">
			{#if fairStore.editTool === 'draw_path'}
				Press, hold, and drag on the floor to draw a Path (cannot overlap assets)
			{:else if fairStore.editTool === 'draw_open_area'}
				Press, hold, and drag on the floor to draw an Open Area
			{:else if fairStore.isOrganizingLayout}
				Click &amp; drag assets to reorganize · Delete key removes selected · Confirm or Cancel on right
			{:else}
				Use the right sidebar buttons to Add Stall, Edit Layout, Add Path/Area, or Edit Asset Setting
			{/if}
		</div>
	{/if}
</div>

<style>
	.canvas-shell {
		position: relative;
		width: 100%;
		height: 100%;
		overflow: hidden;
		background: #060c19;
	}

	.canvas-shell.drawing {
		cursor: crosshair;
	}

	.hud-top-left {
		position: absolute;
		top: 12px;
		left: 12px;
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		z-index: 6;
		pointer-events: none;
	}

	.hud-top-right {
		position: absolute;
		top: 12px;
		right: 12px;
		display: flex;
		gap: 6px;
		z-index: 6;
	}

	.cam-btn {
		padding: 5px 10px;
		border-radius: 7px;
		font-size: 11px;
		font-weight: 600;
		background: rgba(12, 19, 34, 0.88);
		border: 1px solid var(--border-strong);
		color: var(--text-secondary);
		backdrop-filter: blur(8px);
	}

	.cam-btn.active {
		color: #fff;
		border-color: var(--accent-cyan);
		background: rgba(56, 189, 248, 0.16);
	}

	.zone-legend {
		position: absolute;
		bottom: 14px;
		left: 14px;
		display: flex;
		flex-wrap: wrap;
		gap: 12px;
		padding: 7px 11px;
		border-radius: 9px;
		background: rgba(12, 19, 34, 0.9);
		border: 1px solid var(--border-strong);
		backdrop-filter: blur(8px);
		font-size: 11px;
		z-index: 6;
		pointer-events: none;
	}

	.leg-item {
		display: flex;
		align-items: center;
		gap: 6px;
		color: var(--text-primary);
	}

	.leg-item small {
		color: var(--text-secondary);
		font-size: 10px;
	}

	.swatch {
		width: 18px;
		height: 14px;
		border-radius: 3px;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		font-size: 10px;
		font-weight: 700;
	}

	.swatch-path {
		background: rgba(245, 158, 11, 0.35);
		border: 1px solid #fbbf24;
		color: #fef3c7;
	}

	.swatch-open {
		background: rgba(16, 185, 129, 0.28);
		border: 1px solid #34d399;
		color: #d1fae5;
	}

	.swatch-auto {
		background: rgba(20, 30, 51, 0.85);
		border: 1px dashed #059669;
	}

	.hint {
		position: absolute;
		bottom: 14px;
		right: 14px;
		padding: 5px 10px;
		border-radius: 7px;
		background: rgba(12, 19, 34, 0.82);
		border: 1px solid var(--border);
		font-size: 11px;
		color: var(--text-secondary);
		pointer-events: none;
		z-index: 6;
	}
</style>
