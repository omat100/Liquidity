<script lang="ts">
	import { onMount } from 'svelte';
	import * as THREE from 'three';
	import { MapControls } from 'three/examples/jsm/controls/MapControls.js';
	import { ASSETS } from '#lib/data/assetMapping.js';
	import { createFairGround, KERB_HEIGHT_M, kerbMaterial } from '../fairGround.js';
	import { GAME_ITEMS, getGameItem, getItemFootprint } from '#lib/data/gameCatalog.js';
	import { fenceTile, gameStore, GATE_TILE, gateSide, lineRect, PARK_SIZE_M, PARKING_SPOTS, TILE_M, VEHICLE_MODELS, type ParkItem } from '#lib/stores/gameStore.svelte.js';
	import {
		bakeImages,
		createGate,
		createItemModel,
		getModel,
		getPathShape,
		getVisitorPoses,
		loadModels,
		MECHANIC_COAT,
		ZONE_COLORS,
		type BakedImages,
		type ItemModel,
		type PathShape
	} from './gameModels.js';

	const HALF = PARK_SIZE_M / 2;
	const MAX_DRAWN = 140;
	const COATS = ['#e5484d', '#3e8fe0', '#f5a524', '#30a46c', '#8e4ec6', '#e93d82', '#12a594', '#f76b15', '#5b6ee1', '#c9d3e0'];

	let host: HTMLDivElement;
	let ready = $state(false);
	let coinPops = $state<Array<{ id: number; x: number; y: number; coins: number }>>([]);
	let popId = 0;

	let renderer: THREE.WebGLRenderer;
	let controls: MapControls;
	let images: BakedImages | null = null;
	const scene = new THREE.Scene();
	const camera = new THREE.PerspectiveCamera(32, 1, 1, 500);
	const itemsGroup = new THREE.Group();
	const plantsGroup = new THREE.Group();
	const tilesGroup = new THREE.Group();
	const fenceGroup = new THREE.Group();
	const zonesGroup = new THREE.Group();
	const fenceWood = new THREE.MeshLambertMaterial({ color: '#8a5f3c' });
	const fenceSnow = new THREE.MeshLambertMaterial({ color: '#ffffff' });
	const ghostGroup = new THREE.Group();
	const crowdGroup = new THREE.Group();
	const vehiclesGroup = new THREE.Group();
	scene.add(itemsGroup, plantsGroup, tilesGroup, zonesGroup, fenceGroup, ghostGroup, crowdGroup, vehiclesGroup);

	// World coordinates are centred on the park. These attractions sit beyond its fence.
	const exteriorAttractions = [
		{ key: 'igloo', x: -HALF - 11, z: 20 },
		{ key: 'igloo', x: -HALF - 11, z: -20 },
		{ key: 'igloo', x: -20, z: -HALF - 11 },
		{ key: 'igloo', x: 20, z: -HALF - 11 },
		{ key: 'igloo', x: HALF + 11, z: -20 },
		{ key: 'igloo', x: HALF + 11, z: 20 }
	];

	/** time only runs while the ride does */
	const built = new Map<string, { item: ParkItem; model: ItemModel; time: number }>();
	const broken = $derived(gameStore.items.filter((item) => gameStore.isBroken(item.id)));
	const signs: Record<string, HTMLElement | null> = $state({});
	let ring: THREE.Mesh;
	let tileCursor: THREE.Mesh;
	const ghostMaterial = new THREE.MeshLambertMaterial({ color: '#4ade80', transparent: true, opacity: 0.62, depthWrite: false });
	const plateMaterial = new THREE.MeshBasicMaterial({ color: '#4ade80', transparent: true, opacity: 0.45, depthWrite: false });

	let pointer = { x: 0, y: 0, inside: false };
	let downAt: { x: number; y: number } | null = null;
	let dragged = false;
	let painting = false;
	let lastTile: { x: number; z: number } | null = null;
	let ghostKey = '';

	const placingDef = $derived(gameStore.placing ? getGameItem(gameStore.placing.key)! : null);

	$effect(() => {
		const { items, placing } = gameStore;
		if (ready) rebuildItems(items, placing?.moveId ?? null);
	});
	$effect(() => {
		const { tiles } = gameStore;
		if (ready) {
			rebuildTiles(tiles);
			rebuildFence(tiles);
		}
	});
	$effect(() => {
		const { zones } = gameStore;
		if (ready) rebuildZones(zones);
	});
	$effect(() => {
		const { placing, items, tiles, coins } = gameStore;
		void items, tiles, coins;
		if (ready) updateGhost(placing);
	});
	$effect(() => {
		const selected = gameStore.selected;
		if (!ready) return;
		ring.visible = !!selected;
		if (!selected) return;
		const { widthM, depthM } = getItemFootprint(getGameItem(selected.key)!, selected.size);
		ring.position.set(selected.x - HALF, 0.05, selected.z - HALF);
		ring.scale.set(widthM + 0.8, 1, depthM + 0.8);
	});

	/** Frees what was made for one object. Shared model data stays loaded. */
	function emptyGroup(group: THREE.Group) {
		for (const child of group.children) if (child instanceof THREE.InstancedMesh) child.dispose();
		group.clear();
	}

	function rebuildItems(items: ParkItem[], movingId: string | null) {
		const wanted = new Map(items.map((item) => [item.id, item]));
		for (const [id, entry] of built) {
			const item = wanted.get(id);
			if (item && item.key === entry.item.key && item.size === entry.item.size) continue;
			itemsGroup.remove(entry.model.group);
			built.delete(id);
		}
		const plants = new Map<string, ParkItem[]>();
		for (const item of items) {
			const def = getGameItem(item.key)!;
			if (!def.buildingType) {
				if (item.id !== movingId) plants.set(item.key, [...(plants.get(item.key) ?? []), item]);
				continue;
			}
			let entry = built.get(item.id);
			if (!entry) {
				entry = { item, model: createItemModel(def, item.size), time: 0 };
				itemsGroup.add(entry.model.group);
				built.set(item.id, entry);
			}
			entry.item = item;
			entry.model.group.position.set(item.x - HALF, 0, item.z - HALF);
			entry.model.group.visible = item.id !== movingId;
		}

		emptyGroup(plantsGroup);
		const place = new THREE.Matrix4();
		const turn = new THREE.Matrix4();
		for (const [key, list] of plants) {
			const { group } = createItemModel(getGameItem(key)!, 'small');
			group.updateMatrixWorld(true);
			group.traverse((child) => {
				if (!(child instanceof THREE.Mesh)) return;
				const mesh = new THREE.InstancedMesh(child.geometry, child.material, list.length);
				list.forEach((item, i) => {
					place.makeTranslation(item.x - HALF, 0, item.z - HALF);
					turn.makeRotationY(item.x * 1.7 + item.z * 2.9);
					mesh.setMatrixAt(i, place.multiply(turn).multiply(child.matrixWorld));
				});
				mesh.castShadow = true;
				mesh.frustumCulled = false;
				plantsGroup.add(mesh);
			});
		}
		renderer.shadowMap.needsUpdate = true;
	}

	const tileMaterials = new Map<PathShape, THREE.Material>();
	const tilePlane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);

	// a zone is a tinted square with a border, red for No Entry and yellow for Staff Only
	const zoneFill = new THREE.PlaneGeometry(TILE_M, TILE_M).rotateX(-Math.PI / 2);
	const zoneEdge = new THREE.EdgesGeometry(new THREE.PlaneGeometry(TILE_M - 0.2, TILE_M - 0.2).rotateX(-Math.PI / 2));
	const zoneMaterials = Object.fromEntries(Object.entries(ZONE_COLORS).map(([kind, color]) => [kind, {
		fill: new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.3, depthWrite: false }),
		edge: new THREE.LineBasicMaterial({ color })
	}]));
	function rebuildZones(zones: typeof gameStore.zones) {
		zonesGroup.clear();
		for (const [tile, kind] of Object.entries(zones)) {
			const [cx, cz] = tile.split(',').map(Number);
			const { fill, edge } = zoneMaterials[kind];
			const square = new THREE.Mesh(zoneFill, fill);
			const border = new THREE.LineSegments(zoneEdge, edge);
			square.renderOrder = 3;
			for (const part of [square, border]) {
				part.position.set((cx + 0.5) * TILE_M - HALF, 0.09, (cz + 0.5) * TILE_M - HALF);
				zonesGroup.add(part);
			}
		}
	}

	function rebuildTiles(tiles: typeof gameStore.tiles) {
		emptyGroup(tilesGroup);
		const shapes = new Map<PathShape, THREE.Matrix4[]>();
		for (const [tile, kind] of Object.entries(tiles)) {
			const [cx, cz] = tile.split(',').map(Number);
			const has = (dx: number, dz: number) => !!tiles[`${cx + dx},${cz + dz}`];
			// a gate's path leads outside
			const out = kind === 'gate' ? gateSide(tile) : null;
			const [shape, turn] =
				kind === 'plaza'
					? (['plaza', 0] as const)
					: getPathShape(has(0, -1) || out === 'n', has(1, 0) || out === 'e', has(0, 1) || out === 's', has(-1, 0) || out === 'w');
			const matrix = new THREE.Matrix4()
				.makeTranslation((cx + 0.5) * TILE_M - HALF, 0.02, (cz + 0.5) * TILE_M - HALF)
				.multiply(new THREE.Matrix4().makeRotationY(turn))
				.multiply(new THREE.Matrix4().makeScale(TILE_M, 1, TILE_M));
			shapes.set(shape, [...(shapes.get(shape) ?? []), matrix]);
		}
		for (const [shape, matrices] of shapes) {
			const material = tileMaterials.get(shape);
			if (!material) continue;
			const mesh = new THREE.InstancedMesh(tilePlane, material, matrices.length);
			matrices.forEach((matrix, i) => mesh.setMatrixAt(i, matrix));
			mesh.receiveShadow = true;
			mesh.frustumCulled = false;
			tilesGroup.add(mesh);
		}
	}

	/** The fence and kerb around the park, open at every gate, and the gates other than the main one. */
	function rebuildFence(tiles: typeof gameStore.tiles) {
		fenceGroup.clear();
		// gaps along each side, in metres from the side's start
		const gaps: Record<string, Array<{ centre: number; main: boolean }>> = { n: [], s: [], e: [], w: [] };
		for (const [tile, kind] of Object.entries(tiles)) {
			const side = kind === 'gate' ? gateSide(tile) : null;
			if (!side) continue;
			const [cx, cz] = tile.split(',').map(Number);
			gaps[side].push({ centre: ((side === 'n' || side === 's' ? cx : cz) + 0.5) * TILE_M, main: tile === GATE_TILE });
			if (tile === GATE_TILE) continue;
			const gate = createGate();
			gate.scale.setScalar(0.62);
			const along = (side === 'n' || side === 's' ? cx : cz) * TILE_M + TILE_M / 2 - HALF;
			if (side === 'n' || side === 's') gate.position.set(along, 0, side === 's' ? HALF : -HALF);
			else {
				gate.position.set(side === 'e' ? HALF : -HALF, 0, along);
				gate.rotation.y = Math.PI / 2;
			}
			fenceGroup.add(gate);
		}

		const posts: THREE.Vector3[] = [];
		const bar = (a: THREE.Vector3, b: THREE.Vector3, y: number, height: number, thick: number, material: THREE.Material) => {
			const mesh = new THREE.Mesh(new THREE.BoxGeometry(Math.abs(b.x - a.x) || thick, height, Math.abs(b.z - a.z) || thick), material);
			mesh.position.set((a.x + b.x) / 2, y, (a.z + b.z) / 2);
			fenceGroup.add(mesh);
			return mesh;
		};
		const at = (side: string, s: number) =>
			side === 'n' ? new THREE.Vector3(s - HALF, 0, -HALF)
				: side === 's' ? new THREE.Vector3(s - HALF, 0, HALF)
				: side === 'w' ? new THREE.Vector3(-HALF, 0, s - HALF)
				: new THREE.Vector3(HALF, 0, s - HALF);
		for (const side of ['n', 's', 'e', 'w']) {
			const gates = [...gaps[side]].sort((a, b) => a.centre - b.centre);
			for (let s = 0; s <= PARK_SIZE_M; s += 2) {
				if (!gates.some(({ centre, main }) => Math.abs(s - centre) <= (main ? 2.5 : 1.9))) posts.push(at(side, s));
			}
			/** The stretches between the gates, the main gate is wider than the others. */
			const between = (mainHalf: number, half: number) => {
				const stretches: Array<[THREE.Vector3, THREE.Vector3]> = [];
				let start = 0;
				for (const { centre, main } of [...gates, { centre: PARK_SIZE_M, main: null }]) {
					const reach = main === null ? 0 : main ? mainHalf : half;
					if (centre - reach > start) stretches.push([at(side, start), at(side, centre - reach)]);
					start = Math.max(start, centre + reach);
				}
				return stretches;
			};
			for (const [a, b] of between(4, 2.4)) {
				for (const y of [0.45, 0.85]) bar(a, b, y, 0.12, 0.08, fenceWood).castShadow = true;
			}
			// the kerb ends inside the gates' pillars
			for (const [a, b] of between(3, 1.86)) bar(a, b, KERB_HEIGHT_M / 2, KERB_HEIGHT_M, 0.3, kerbMaterial);
		}
		const post = new THREE.InstancedMesh(new THREE.BoxGeometry(0.2, 1.1, 0.2), fenceWood, posts.length);
		const cap = new THREE.InstancedMesh(new THREE.BoxGeometry(0.28, 0.12, 0.28), fenceSnow, posts.length);
		posts.forEach((spot, i) => {
			post.setMatrixAt(i, new THREE.Matrix4().makeTranslation(spot.x, 0.55, spot.z));
			cap.setMatrixAt(i, new THREE.Matrix4().makeTranslation(spot.x, 1.15, spot.z));
		});
		post.castShadow = true;
		fenceGroup.add(post, cap);
		renderer.shadowMap.needsUpdate = true;
	}

	function groundAt(clientX: number, clientY: number): { x: number; z: number } | null {
		const rect = host.getBoundingClientRect();
		const ray = new THREE.Raycaster();
		ray.setFromCamera(
			new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1),
			camera
		);
		const hit = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3());
		return hit && { x: hit.x + HALF, z: hit.z + HALF };
	}

	function pickItem(clientX: number, clientY: number): string | null {
		const rect = host.getBoundingClientRect();
		const ray = new THREE.Raycaster();
		ray.setFromCamera(
			new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1),
			camera
		);
		let best: string | null = null;
		let nearest = Infinity;
		for (const item of gameStore.items) {
			const def = getGameItem(item.key)!;
			const { widthM, depthM } = getItemFootprint(def, item.size);
			const height = def.heightM ?? built.get(item.id)?.model.heightM ?? 3;
			const box = new THREE.Box3(
				new THREE.Vector3(item.x - HALF - widthM / 2, 0, item.z - HALF - depthM / 2),
				new THREE.Vector3(item.x - HALF + widthM / 2, height, item.z - HALF + depthM / 2)
			);
			const hit = ray.ray.intersectBox(box, new THREE.Vector3());
			const distance = hit ? hit.distanceTo(camera.position) : Infinity;
			if (distance < nearest) {
				nearest = distance;
				best = item.id;
			}
		}
		return best;
	}

	function updateGhost(placing = gameStore.placing) {
		const def = placing ? getGameItem(placing.key)! : null;
		const at = pointer.inside && def ? groundAt(pointer.x, pointer.y) : null;
		tileCursor.visible = !!def?.tile && !!at;
		ghostGroup.visible = !!def && !def.tile && !!at;
		if (!def || !placing || !at) return;

		if (def.tile) {
			const tile = def.tile === 'gate' ? fenceTile(at.x, at.z) : `${Math.floor(at.x / TILE_M)},${Math.floor(at.z / TILE_M)}`;
			const [cx, cz] = tile.split(',').map(Number);
			const good = def.tile === 'erase' ? !!gameStore.tiles[tile] && tile !== GATE_TILE : gameStore.tiles[tile] !== def.tile && gameStore.canPaint(tile, def.tile);
			tileCursor.position.set((cx + 0.5) * TILE_M - HALF, 0.06, (cz + 0.5) * TILE_M - HALF);
			plateMaterial.color.set(good ? '#4ade80' : '#f87171');
			return;
		}

		const key = `${placing.key}/${placing.size}`;
		if (ghostKey !== key) {
			ghostKey = key;
			ghostGroup.clear();
			const { group } = createItemModel(def, placing.size);
			group.traverse((child) => {
				if (!(child instanceof THREE.Mesh)) return;
				child.material = ghostMaterial;
				child.castShadow = false;
			});
			const plate = (x1: number, z1: number, x2: number, z2: number) => {
				const mesh = new THREE.Mesh(tilePlane, plateMaterial);
				mesh.position.set((x1 + x2) / 2, 0.06, (z1 + z2) / 2);
				mesh.scale.set(x2 - x1, 1, z2 - z1);
				ghostGroup.add(mesh);
			};
			const { widthM, depthM } = getItemFootprint(def, placing.size);
			plate(-widthM / 2, -depthM / 2, widthM / 2, depthM / 2);
			const line = lineRect(def, placing.size, 0, 0);
			if (line) plate(line.x1, line.z1 + 0.1, line.x2, line.z2);
			ghostGroup.add(group);
		}
		const spot = gameStore.snap(placing.key, placing.size, at.x, at.z);
		ghostGroup.position.set(spot.x - HALF, 0, spot.z - HALF);
		const good = gameStore.canPlace(placing.key, placing.size, spot.x, spot.z, placing.moveId);
		ghostMaterial.color.set(good ? '#4ade80' : '#f87171');
		plateMaterial.color.set(good ? '#4ade80' : '#f87171');
	}

	/** Paints every tile between the last one and this one, so fast drags leave no holes. */
	function paintAt(clientX: number, clientY: number) {
		const at = groundAt(clientX, clientY);
		if (!at || !placingDef?.tile) return;
		if (placingDef.tile === 'gate') {
			const tile = fenceTile(at.x, at.z);
			if (gameStore.canPaint(tile, 'gate')) gameStore.paint(tile, 'gate');
			else gameStore.say('It doesn’t fit here.');
			return;
		}
		const from = lastTile ?? at;
		const steps = Math.max(1, Math.ceil(Math.hypot(at.x - from.x, at.z - from.z) / (TILE_M / 4)));
		for (let i = 0; i <= steps; i++) {
			const x = from.x + ((at.x - from.x) * i) / steps;
			const z = from.z + ((at.z - from.z) * i) / steps;
			gameStore.paint(`${Math.floor(x / TILE_M)},${Math.floor(z / TILE_M)}`, placingDef.tile);
		}
		lastTile = at;
	}

	function handlePointerDown(e: PointerEvent) {
		pointer = { x: e.clientX, y: e.clientY, inside: true };
		if (e.button !== 0) return;
		downAt = { x: e.clientX, y: e.clientY };
		dragged = false;
		if (placingDef?.tile) {
			painting = true;
			lastTile = null;
			controls.enabled = false;
			paintAt(e.clientX, e.clientY);
		}
	}

	function handlePointerMove(e: PointerEvent) {
		pointer = { x: e.clientX, y: e.clientY, inside: true };
		if (downAt && Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > 6) dragged = true;
		// gates go up one per click
		if (painting && placingDef?.tile !== 'gate') paintAt(e.clientX, e.clientY);
		if (gameStore.placing) updateGhost();
	}

	function handlePointerUp(e: PointerEvent) {
		const clicked = downAt && !dragged && e.button === 0;
		downAt = null;
		controls.enabled = true;
		if (painting) {
			painting = false;
			return;
		}
		if (!clicked || e.target !== renderer.domElement) return;
		if (gameStore.placing) {
			const at = groundAt(e.clientX, e.clientY);
			if (at) gameStore.place(at.x, at.z);
		} else {
			gameStore.selectedId = pickItem(e.clientX, e.clientY);
			gameStore.category = null;
		}
	}

	function handleKeyDown(e: KeyboardEvent) {
		if (e.key !== 'Escape') return;
		if (gameStore.placing || gameStore.selectedId) gameStore.cancel();
		else gameStore.category = null;
	}

	function buildWorld(baked: BakedImages) {
		scene.background = new THREE.Color('#d5e6f2');
		scene.fog = new THREE.Fog('#d5e6f2', 180, 320);
		scene.add(new THREE.AmbientLight('#e6f2ff', 1.6));
		const sun = new THREE.DirectionalLight('#fff2d9', 2.2);
		sun.position.set(-40, 80, 35);
		sun.castShadow = true;
		sun.shadow.mapSize.set(2048, 2048);
		Object.assign(sun.shadow.camera, { left: -68, right: 68, top: 68, bottom: -68, near: 1, far: 210 });
		sun.shadow.camera.updateProjectionMatrix();
		sun.shadow.bias = -0.0006;
		sun.shadow.normalBias = 0.05;
		sun.shadow.radius = 5;
		scene.add(sun);

		const texture = (image: HTMLCanvasElement, repeat = 1) => {
			const map = new THREE.CanvasTexture(image);
			map.colorSpace = THREE.SRGBColorSpace;
			map.anisotropy = 8;
			if (repeat > 1) map.wrapS = map.wrapT = THREE.RepeatWrapping;
			map.repeat.set(repeat, repeat);
			return map;
		};
		scene.add(createFairGround(PARK_SIZE_M, PARK_SIZE_M, false));

		for (const { key, x, z } of exteriorAttractions) {
			const def = getGameItem(key)!;
			const { group } = createItemModel(def, def.size ?? 'small');
			group.position.set(x, 0, z);
			scene.add(group);
		}

		for (const [shape, image] of Object.entries(baked.paths)) {
			tileMaterials.set(
				shape as PathShape,
				new THREE.MeshLambertMaterial({ map: texture(image), transparent: true, depthWrite: false })
			);
		}


		const plane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
		ring = new THREE.Mesh(
			plane,
			new THREE.MeshBasicMaterial({ color: '#ffd23e', transparent: true, opacity: 0.65, depthWrite: false })
		);
		tileCursor = new THREE.Mesh(plane, plateMaterial);
		tileCursor.scale.set(TILE_M, 1, TILE_M);
		scene.add(ring, tileCursor);

		// entrance gate, the fence around it follows the gates in rebuildFence
		const gate = createGate();
		gate.position.z = HALF;
		scene.add(gate);

		// path from the gate into the distance
		const road = baked.paths.straight;
		if (road) {
			for (let i = 0; i < 12; i++) {
				const tile = new THREE.Mesh(tilePlane, tileMaterials.get('straight'));
				tile.scale.set(TILE_M, 1, TILE_M);
				tile.rotation.y = Math.PI / 2;
				tile.position.set(0, 0.02, HALF + (i + 0.5) * TILE_M);
				scene.add(tile);
			}
		}

		// the parking lot on both sides of the road, a walkway along the road and a line between each spot
		const asphalt = new THREE.MeshLambertMaterial({ color: '#5d6670' });
		const marking = new THREE.MeshBasicMaterial({ color: '#f4f6f8' });
		const gateX = (Number(GATE_TILE.split(',')[0]) + 0.5) * TILE_M - HALF;
		for (const side of [-1, 1]) {
			const lot = new THREE.Mesh(tilePlane, asphalt);
			lot.scale.set(6.4, 1, 28);
			lot.position.set(gateX + side * 5.2, 0.015, HALF + 17);
			lot.receiveShadow = true;
			scene.add(lot);
		}
		for (const spot of PARKING_SPOTS) {
			for (const end of [-1, 1]) {
				const line = new THREE.Mesh(tilePlane, marking);
				line.scale.set(4.8, 1, 0.12);
				line.position.set(spot.x - HALF + Math.sign(spot.x - HALF - gateX) * 0.2, 0.025, spot.z - HALF + end * 1.8);
				scene.add(line);
			}
		}

		// the forest outside, always in the same place
		let seed = 7;
		const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
		const treeMaterials = baked.trees.map(
			({ image }) => new THREE.SpriteMaterial({ map: texture(image), alphaTest: 0.4 })
		);
		const spots: Array<[number, number, number]> = [];
		for (let i = 0; i < 2500 && spots.length < 230 && baked.trees.length; i++) {
			const x = (random() * 2 - 1) * 95;
			const z = (random() * 2 - 1) * 95;
			const out = Math.max(Math.abs(x), Math.abs(z)) - HALF;
			// Leave room for tree canopies around the fence, road and parking lot.
			if (out < 10 || (z > HALF && Math.abs(x) < (z < HALF + 50 ? 17 : 10))) continue;
			if (exteriorAttractions.some((asset) => {
				const def = getGameItem(asset.key)!;
				const { widthM, depthM } = getItemFootprint(def, def.size ?? 'small');
				return Math.abs(x - asset.x) < widthM / 2 + 8 && Math.abs(z - asset.z) < depthM / 2 + 8;
			})) continue;
			if (spots.some(([sx, sz]) => Math.hypot(sx - x, sz - z) < 4)) continue;
			spots.push([x, z, random()]);
		}
		for (const [x, z, pick] of spots) {
			const kind = pick < 0.5 ? 0 : pick < 0.82 ? 1 : 2;
			const tree = baked.trees[Math.min(kind, baked.trees.length - 1)];
			const height = [11, 6, 8][kind] * (0.8 + pick * 0.4);
			const sprite = new THREE.Sprite(treeMaterials[Math.min(kind, treeMaterials.length - 1)]);
			sprite.scale.set(height * tree.aspect, height, 1);
			sprite.center.set(0.5, 0.14);
			sprite.position.set(x, 0, z);
			scene.add(sprite);
		}
	}

	// ---- visitors ----
	interface Walker {
		x: number;
		z: number;
		heading: number;
		step: number;
		speed: number;
		coat: THREE.Color;
		seen: number;
	}
	const walkers = new Map<string, Walker>();
	let poseMeshes: Array<{ body: THREE.InstancedMesh; coat: THREE.InstancedMesh }> = [];
	let shade: THREE.InstancedMesh;
	let frame = 0;
	let nextCoat = 0;

	function buildCrowd() {
		const poses = getVisitorPoses();
		const material = new THREE.MeshLambertMaterial({ vertexColors: true });
		const make = (geometry: THREE.BufferGeometry) => {
			const mesh = new THREE.InstancedMesh(geometry, material, MAX_DRAWN);
			mesh.frustumCulled = false;
			mesh.count = 0;
			crowdGroup.add(mesh);
			return mesh;
		};
		poseMeshes = poses ? [...poses.walk, poses.idle].map((pose) => ({ body: make(pose.body), coat: make(pose.coat) })) : [];
		for (const { coat } of poseMeshes) coat.setColorAt(0, new THREE.Color());
		shade = new THREE.InstancedMesh(
			new THREE.CircleGeometry(0.36, 12).rotateX(-Math.PI / 2),
			new THREE.MeshBasicMaterial({ color: '#44586f', transparent: true, opacity: 0.28, depthWrite: false }),
			MAX_DRAWN
		);
		shade.frustumCulled = false;
		shade.count = 0;
		crowdGroup.add(shade);
	}

	const matrix = new THREE.Matrix4();
	const position = new THREE.Vector3();
	const rotation = new THREE.Quaternion();
	const scale = new THREE.Vector3(1.12, 1.12, 1.12);
	const up = new THREE.Vector3(0, 1, 0);

	function drawCrowd(dt: number) {
		frame++;
		for (const { body, coat } of poseMeshes) body.count = coat.count = 0;
		const idle = poseMeshes.length - 1;
		const agents = gameStore.agents;
		const count = Math.min(agents.length, MAX_DRAWN);
		const blend = 1 - Math.exp(-dt * 14);
		for (let i = 0; i < count; i++) {
			const agent = agents[i];
			const toX = agent.x - HALF;
			const toZ = agent.z - HALF;
			let walker = walkers.get(agent.id);
			if (!walker || Math.hypot(toX - walker.x, toZ - walker.z) > 4) {
				const coat =
					walker?.coat ??
					new THREE.Color(agent.id.startsWith('mechanic-') ? MECHANIC_COAT : COATS[nextCoat++ % COATS.length]);
				walker = { x: toX, z: toZ, heading: Math.PI, step: Math.random(), speed: 0, coat, seen: 0 };
				walkers.set(agent.id, walker);
			}
			const dx = (toX - walker.x) * blend;
			const dz = (toZ - walker.z) * blend;
			const moved = Math.hypot(dx, dz);
			walker.x += dx;
			walker.z += dz;
			walker.seen = frame;
			walker.speed += ((dt > 0 ? moved / dt : 0) - walker.speed) * Math.min(1, dt * 10);
			const walking = walker.speed > 0.25;
			if (walking && moved > 1e-4) {
				const turn = Math.atan2(dx, dz) - walker.heading;
				walker.heading += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, dt * 9);
				walker.step = (walker.step + moved / 1.45) % 1;
			}
			position.set(walker.x, 0, walker.z);
			shade.setMatrixAt(i, matrix.makeTranslation(walker.x, 0.05, walker.z));
			if (!poseMeshes.length) continue;
			const pose = poseMeshes[walking ? Math.floor(walker.step * idle) % idle : idle];
			matrix.compose(position, rotation.setFromAxisAngle(up, walker.heading), scale);
			pose.body.setMatrixAt(pose.body.count++, matrix);
			pose.coat.setMatrixAt(pose.coat.count, matrix);
			pose.coat.setColorAt(pose.coat.count++, walker.coat);
		}
		shade.count = count;
		shade.instanceMatrix.needsUpdate = true;
		for (const { body, coat } of poseMeshes) {
			if (!body.count) continue;
			body.instanceMatrix.needsUpdate = true;
			coat.instanceMatrix.needsUpdate = true;
			coat.instanceColor!.needsUpdate = true;
		}
		if (walkers.size > count) {
			for (const [id, walker] of walkers) if (walker.seen !== frame) walkers.delete(id);
		}
	}

	// ---- cars and bikes outside the main gate ----
	const drawnVehicles = new Map<string, THREE.Object3D>();

	function drawVehicles(dt: number) {
		const blend = 1 - Math.exp(-dt * 14);
		const now = new Set<string>();
		for (const vehicle of gameStore.vehicles) {
			now.add(vehicle.id);
			let drawn = drawnVehicles.get(vehicle.id);
			if (!drawn) {
				const source = getModel(vehicle.model);
				if (!source) continue;
				const lengthM = VEHICLE_MODELS.find((model) => model.url === vehicle.model)?.lengthM ?? 4.4;
				const model = source.clone();
				const box = new THREE.Box3().setFromObject(model);
				model.scale.setScalar(lengthM / Math.max(box.max.z - box.min.z, 0.01));
				model.position.y = -box.min.y * model.scale.y; // wheels on the ground
				model.traverse((child) => (child.castShadow = true));
				drawn = new THREE.Group().add(model);
				drawn.position.set(vehicle.x - HALF, 0, vehicle.z - HALF);
				drawn.rotation.y = vehicle.heading;
				drawnVehicles.set(vehicle.id, drawn);
				vehiclesGroup.add(drawn);
			}
			drawn.position.x += (vehicle.x - HALF - drawn.position.x) * blend;
			drawn.position.z += (vehicle.z - HALF - drawn.position.z) * blend;
			const turn = vehicle.heading - drawn.rotation.y;
			drawn.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, dt * 6);
		}
		for (const [id, drawn] of drawnVehicles) {
			if (now.has(id)) continue;
			vehiclesGroup.remove(drawn);
			drawnVehicles.delete(id);
		}
	}

	function popCoins(id: string, coins: number) {
		const entry = built.get(id);
		if (!entry || document.hidden || coinPops.length > 14) return;
		const at = new THREE.Vector3(entry.item.x - HALF, Math.min(entry.model.heightM, 5), entry.item.z - HALF).project(camera);
		const pop = {
			id: popId++,
			x: ((at.x + 1) / 2) * host.clientWidth + (Math.random() - 0.5) * 30,
			y: ((1 - at.y) / 2) * host.clientHeight,
			coins
		};
		coinPops.push(pop);
		setTimeout(() => (coinPops = coinPops.filter((other) => other.id !== pop.id)), 1300);
	}

	/** Keeps the wrench sign above its ride on the screen. */
	function placeSign(item: ParkItem) {
		const sign = signs[item.id];
		const entry = built.get(item.id);
		if (!sign || !entry) return;
		const height = Math.min(entry.model.heightM, 6) + 1;
		const at = new THREE.Vector3(item.x - HALF, height, item.z - HALF).project(camera);
		sign.style.transform = `translate(${((at.x + 1) / 2) * host.clientWidth}px, ${((1 - at.y) / 2) * host.clientHeight}px)`;
	}

	onMount(() => {
		let stopped = false;
		let handle = 0;
		renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
		renderer.domElement.style.cssText = 'display:block;width:100%;height:100%;visibility:hidden';
		host.append(renderer.domElement);

		// the camera looks down at an angle, like the parks in tycoon games
		camera.position.set(88, 112, 125);
		controls = new MapControls(camera, renderer.domElement);
		controls.target.set(0, 0, 2);
		controls.enableDamping = true;
		controls.dampingFactor = 0.12;
		controls.minDistance = 18;
		controls.maxDistance = 220;
		controls.minPolarAngle = 0.25;
		controls.maxPolarAngle = 1.18;
		controls.addEventListener('change', () => {
			const before = controls.target.clone();
			controls.target.clamp(new THREE.Vector3(-HALF, 0, -HALF), new THREE.Vector3(HALF, 0, HALF));
			camera.position.add(controls.target).sub(before);
		});

		const resize = () => {
			if (!ready) return;
			renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
			renderer.setSize(host.clientWidth, host.clientHeight, false);
			camera.aspect = host.clientWidth / Math.max(1, host.clientHeight);
			camera.updateProjectionMatrix();
		};
		const observer = new ResizeObserver(resize);
		observer.observe(host);

		const timer = new THREE.Timer();
		const animate = (now: number) => {
			handle = requestAnimationFrame(animate);
			timer.update(now);
			const dt = Math.min(timer.getDelta(), 0.1);
			controls.update();
			for (const entry of built.values()) {
				if (!entry.model.animate || gameStore.paused || gameStore.isBroken(entry.item.id)) continue;
				entry.time += dt;
				entry.model.animate(entry.time);
			}
			drawCrowd(dt);
			drawVehicles(dt);
			for (const item of broken) placeSign(item);
			renderer.render(scene, camera);
		};

		(async () => {
			const urls = [
				ASSETS.snowGround.url,
				...Object.values(ASSETS.paths).map((path) => path.url),
				ASSETS.humans.shopkeeper.url,
				...VEHICLE_MODELS.map((model) => model.url),
				...GAME_ITEMS.map((item) => item.url)
			].filter((url): url is string => !!url);
			await Promise.all([loadModels([...new Set(urls)]), document.fonts.load('700 40px Fredoka').catch(() => [])]);
			if (stopped) return;
			const baked = bakeImages(renderer, GAME_ITEMS);
			images = baked.images;
			gameStore.pictures = baked.pictures;
			renderer.shadowMap.enabled = true;
			renderer.shadowMap.type = THREE.PCFShadowMap;
			renderer.shadowMap.autoUpdate = false;
			buildWorld(images);
			buildCrowd();
			ready = true;
			resize();
			renderer.domElement.style.visibility = 'visible';
			gameStore.onEarned = popCoins;
			handle = requestAnimationFrame(animate);
		})();

		return () => {
			stopped = true;
			gameStore.onEarned = null;
			cancelAnimationFrame(handle);
			observer.disconnect();
			controls.dispose();
			scene.traverse((child) => {
				if (child instanceof THREE.InstancedMesh) child.dispose();
			});
			renderer.dispose();
			renderer.forceContextLoss();
			renderer.domElement.remove();
		};
	});
</script>

<svelte:window onkeydown={handleKeyDown} onpointerup={handlePointerUp} />

<div
	class="canvas"
	class:building={!!gameStore.placing}
	bind:this={host}
	role="application"
	aria-label="Your winter park"
	onpointerdown={handlePointerDown}
	onpointermove={handlePointerMove}
	onpointerleave={() => {
		pointer.inside = false;
		if (ready) updateGhost();
	}}
></div>

{#if !ready}
	<div class="loading">Getting the snow ready…</div>
{/if}

{#each broken as item (item.id)}
	<div class="sign" bind:this={signs[item.id]}>
		<button
			type="button"
			aria-label="{getGameItem(item.key)!.name} broke down"
			onclick={() => {
				gameStore.cancel();
				gameStore.category = null;
				gameStore.selectedId = item.id;
			}}
		>
			<svg viewBox="0 0 24 24" aria-hidden="true">
				<path d="M21.500 6.500a6 6 0 01-7.900 6.600l-7.300 7.600a2.200 2.200 0 01-3.100-3.100l7.600-7.300A6 6 0 0117.500 2.500L14 6l.8 3.200L18 10z" />
			</svg>
		</button>
	</div>
{/each}

{#each coinPops as pop (pop.id)}
	<div class="pop" style="left:{pop.x}px;top:{pop.y}px">+{pop.coins}</div>
{/each}

<style>
	.canvas {
		position: absolute;
		inset: 0;
		touch-action: none;
		cursor: grab;
	}

	.canvas:active {
		cursor: grabbing;
	}

	.canvas.building {
		cursor: crosshair;
	}

	.loading {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
		background: #d5e6f2;
		color: #2c6a7d;
		font-size: 24px;
		font-weight: 600;
	}

	.sign {
		position: absolute;
		left: 0;
		top: 0;
		width: 0;
		height: 0;
	}

	.sign button {
		position: absolute;
		translate: -50% -100%;
		width: 48px;
		height: 48px;
		display: grid;
		place-items: center;
		border-radius: 16px;
		background: #e5533d;
		border: 3px solid #fff8e7;
		box-shadow: 0 4px 10px rgba(60, 20, 10, 0.45);
		animation: bob 0.9s ease-in-out infinite alternate;
	}

	.sign svg {
		width: 26px;
		height: 26px;
		fill: #fff;
	}

	@keyframes bob {
		to {
			margin-top: -7px;
		}
	}

	.pop {
		position: absolute;
		pointer-events: none;
		font-size: 20px;
		font-weight: 700;
		color: #ffd23e;
		-webkit-text-stroke: 4px #6b4300;
		paint-order: stroke fill;
		animation: rise 1.3s ease-out forwards;
	}

	@keyframes rise {
		from {
			transform: translate(-50%, 0) scale(0.6);
		}
		20% {
			transform: translate(-50%, -14px) scale(1.1);
		}
		to {
			transform: translate(-50%, -60px) scale(1);
			opacity: 0;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.pop,
		.sign button {
			animation: none;
		}
	}
</style>
