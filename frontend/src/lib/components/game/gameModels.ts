import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ASSETS } from '#lib/data/assetMapping.js';
import { getItemFootprint, type GameItemDef, type GameSize } from '#lib/data/gameCatalog.js';

/** Bright enough to find the mechanics in a crowd. */
export const MECHANIC_COAT = '#ffee1f';
export const ZONE_COLORS = { noEntry: '#ef5350', staffOnly: '#f2b632', free: '#4caf7d' } as const;

export type PathShape = 'straight' | 'corner' | 'tJunction' | 'crossroads' | 'plaza';

/** Loaded once and kept, so reopening the Game tab is instant. */
const models = new Map<string, GLTF | null>();

export async function loadModels(urls: string[]) {
	const loader = new GLTFLoader();
	await Promise.all(
		urls
			.filter((url) => !models.has(url))
			.map(async (url) => {
				try {
					models.set(url, await loader.loadAsync(url));
				} catch (err) {
					console.warn('[game] Failed to load model:', url, err);
				}
			})
	);
}

export function getModel(url: string | null): THREE.Object3D | null {
	return (url && models.get(url)?.scene) || null;
}

const lambert = (color: string) => new THREE.MeshLambertMaterial({ color });

function part(
	group: THREE.Group,
	geometry: THREE.BufferGeometry,
	material: THREE.Material,
	x: number,
	y: number,
	z: number
) {
	const mesh = new THREE.Mesh(geometry, material);
	mesh.position.set(x, y, z);
	group.add(mesh);
	return mesh;
}

function canvasTexture(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void) {
	const canvas = document.createElement('canvas');
	canvas.width = width;
	canvas.height = height;
	draw(canvas.getContext('2d')!);
	const texture = new THREE.CanvasTexture(canvas);
	texture.colorSpace = THREE.SRGBColorSpace;
	texture.anisotropy = 4;
	return texture;
}

export function createSign(text: string, color: string, widthM: number, heightM: number): THREE.Mesh {
	const texture = canvasTexture(512, Math.round((512 * heightM) / widthM), (ctx) => {
		const { width, height } = ctx.canvas;
		ctx.fillStyle = '#fff7e3';
		ctx.fillRect(0, 0, width, height);
		ctx.lineWidth = height * 0.12;
		ctx.strokeStyle = color;
		ctx.strokeRect(0, 0, width, height);
		ctx.fillStyle = color;
		ctx.textAlign = 'center';
		ctx.textBaseline = 'middle';
		ctx.font = `700 ${height * 0.58}px Fredoka, system-ui, sans-serif`;
		ctx.fillText(text, width / 2, height * 0.54, width * 0.88);
	});
	return new THREE.Mesh(
		new THREE.BoxGeometry(widthM, heightM, 0.08),
		new THREE.MeshLambertMaterial({ map: texture })
	);
}

/** Warming tent: no model exists, so it is built from simple shapes. */
/** The park's gate: two red pillars with snowy roofs, the main one also has the park's name. */
export function createGate(sign: string | null): THREE.Group {
	const gate = new THREE.Group();
	const red = new THREE.MeshLambertMaterial({ color: '#d8403a' });
	const snowy = new THREE.MeshLambertMaterial({ color: '#ffffff' });
	for (const sx of [-3, 3]) {
		const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.8, 4, 0.8), red);
		pillar.position.set(sx, 2, 0);
		const roof = new THREE.Mesh(new THREE.ConeGeometry(0.85, 1, 4), snowy);
		roof.position.set(sx, 4.5, 0);
		roof.rotation.y = Math.PI / 4;
		gate.add(pillar, roof);
	}
	if (sign) {
		const board = createSign(sign, '#d8403a', 6, 1.1);
		board.position.y = 3.7;
		gate.add(board);
	} else {
		const beam = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.5, 0.5), red);
		beam.position.y = 3.6;
		gate.add(beam);
	}
	gate.traverse((child) => (child.castShadow = true));
	return gate;
}

function createTent(w: number, d: number): THREE.Group {
	const group = new THREE.Group();
	const wood = lambert('#8a5a34');
	const rx = w / 2 - 0.25;
	const rz = d / 2 - 0.25;
	for (const sx of [-1, 1]) {
		for (const sz of [-1, 1]) {
			part(group, new THREE.CylinderGeometry(0.09, 0.11, 2.3, 8), wood, sx * rx, 1.15, sz * rz);
		}
	}
	const stripes = canvasTexture(512, 16, (ctx) => {
		for (let i = 0; i < 16; i++) {
			ctx.fillStyle = i % 2 ? '#fff4df' : '#e8643c';
			ctx.fillRect(i * 32, 0, 32, 16);
		}
	});
	const cloth = new THREE.MeshLambertMaterial({ map: stripes, side: THREE.DoubleSide });
	const roof = part(group, new THREE.ConeGeometry(Math.SQRT1_2, 1.5, 4, 1, true), cloth, 0, 3.0, 0);
	roof.geometry.rotateY(Math.PI / 4);
	roof.scale.set(w, 1, d);
	const valance = part(group, new THREE.CylinderGeometry(Math.SQRT1_2, Math.SQRT1_2, 0.4, 4, 1, true), cloth, 0, 2.1, 0);
	valance.geometry.rotateY(Math.PI / 4);
	valance.scale.set(w, 1, d);
	part(group, new THREE.ConeGeometry(0.75, 0.35, 10), lambert('#ffffff'), 0, 3.68, 0);

	part(group, new THREE.CylinderGeometry(0.5, 0.4, 0.5, 10), lambert('#4c5560'), 0, 0.25, 0);
	const fire = new THREE.MeshBasicMaterial({ color: '#ffa928' });
	part(group, new THREE.ConeGeometry(0.34, 0.85, 8), fire, 0, 0.88, 0);
	for (const side of w > 4 ? [-1, 1] : []) {
		part(group, new THREE.BoxGeometry(0.5, 0.42, d * 0.5), wood, side * w * 0.3, 0.21, 0);
	}
	return group;
}

/** Show stage: no model exists either. */
function createStage(w: number, d: number): THREE.Group {
	const group = new THREE.Group();
	part(group, new THREE.BoxGeometry(w, 0.9, d), lambert('#a56c3e'), 0, 0.45, 0);
	part(group, new THREE.BoxGeometry(w + 0.1, 0.16, d + 0.1), lambert('#6d4327'), 0, 0.9, 0);
	const curtain = canvasTexture(512, 16, (ctx) => {
		for (let i = 0; i < 32; i++) {
			ctx.fillStyle = i % 2 ? '#a31d34' : '#cf3049';
			ctx.fillRect(i * 16, 0, 16, 16);
		}
	});
	part(group, new THREE.BoxGeometry(w - 0.3, 3.6, 0.25), new THREE.MeshLambertMaterial({ map: curtain }), 0, 2.7, -d / 2 + 0.3);
	const frame = lambert('#3d6fb6');
	for (const side of [-1, 1]) {
		part(group, new THREE.BoxGeometry(0.35, 4.8, 0.35), frame, side * (w / 2 - 0.2), 2.4, d / 2 - 0.3);
		part(group, new THREE.BoxGeometry(0.7, 1.3, 0.6), lambert('#2c333d'), side * (w / 2 - 0.9), 1.6, d / 2 - 0.6);
	}
	part(group, new THREE.BoxGeometry(w + 0.3, 0.25, d), frame, 0, 4.85, 0);
	part(group, new THREE.BoxGeometry(w + 0.2, 0.14, d - 0.1), lambert('#ffffff'), 0, 5.03, 0);
	const bulb = new THREE.MeshBasicMaterial({ color: '#ffe08a' });
	for (let i = 0; i < 7; i++) {
		part(group, new THREE.SphereGeometry(0.14, 8, 6), bulb, (i / 6 - 0.5) * (w - 1), 4.62, d / 2 - 0.1);
	}
	const sign = createSign('SHOW TIME', '#cf3049', 3.6, 0.8);
	sign.position.set(0, 5.1, d / 2);
	group.add(sign);
	return group;
}

/** The moving half of every ride model, and how it moves. */
const MOVING_PARTS: Record<string, { node: string; spin: (part: THREE.Object3D, time: number) => void }> = {
	ferris: { node: 'Ferris_Wheel_Wheel', spin: (part, time) => (part.rotation.x = time * 0.16) },
	cups: { node: 'Cup_Ride_Turntable', spin: (part, time) => (part.rotation.y = time * 0.5) },
	ship: { node: 'Swinging_Ship', spin: (part, time) => (part.rotation.x = Math.sin(time * 1.3) * 0.6) }
};

export interface ItemModel {
	group: THREE.Group;
	heightM: number;
	animate: ((time: number) => void) | null;
}

/** Builds an item centred on the origin, facing +z, as large as its footprint. */
export function createItemModel(def: GameItemDef, size: GameSize): ItemModel {
	const group = new THREE.Group();
	const { widthM, depthM } = getItemFootprint(def, size);
	let animate: ItemModel['animate'] = null;
	const source = getModel(def.url);

	if (def.key === 'gate') {
		const red = lambert('#d8403a');
		const snow = lambert('#ffffff');
		for (const x of [-widthM / 2 + 0.4, widthM / 2 - 0.4]) {
			part(group, new THREE.BoxGeometry(0.8, 4, 0.8), red, x, 2, 0);
			part(group, new THREE.ConeGeometry(0.85, 1, 4), snow, x, 4.5, 0);
		}
		const sign = createSign('WINTER PARK', '#d8403a', widthM, 1.1);
		sign.position.y = 3.7;
		group.add(sign);
	}
	else if (def.key === 'heater') group.add(createTent(widthM, depthM));
	else if (def.key === 'stage') group.add(createStage(widthM, depthM));
	else if (!source) {
		part(group, new THREE.BoxGeometry(widthM, 2, depthM), lambert('#b98a5a'), 0, 1, 0);
	} else {
		const copies = def.buildingType === 'Stall' && size === 'large' ? 2 : 1;
		for (let i = 0; i < copies; i++) {
			const model = source.clone(true);
			// the ferris wheel and the ship are long along z, turn them sideways
			if (def.key === 'ferris' || def.key === 'ship') model.rotation.y = Math.PI / 2;
			const holder = new THREE.Group();
			holder.add(model);
			const box = new THREE.Box3().setFromObject(holder);
			const raw = box.getSize(new THREE.Vector3());
			const center = box.getCenter(new THREE.Vector3());
			const cell = widthM / copies;

			let sx = cell / raw.x;
			let sz = depthM / raw.z;
			let sy = Math.min(sx, sz);
			if (def.heightM) sx = sy = sz = def.heightM / raw.y;
			else if (def.buildingType === 'Stall') {
				sz = Math.min(sz, sx * 1.25);
				sx = Math.min(sx, sz * 1.25);
				sy = Math.min(sx, sz);
			} else sx = sz = sy;
			holder.scale.set(sx, sy, sz);
			// counters stand at the front edge, where the line is
			const z = def.buildingType === 'Stall' ? depthM / 2 - box.max.z * sz : -center.z * sz;
			const cx = def.heightM ? 0 : (i - (copies - 1) / 2) * cell - center.x * sx;
			holder.position.set(cx, -box.min.y * sy, def.heightM ? 0 : z);
			group.add(holder);

			const moving = MOVING_PARTS[def.key];
			const node = moving && model.getObjectByName(moving.node);
			if (node) animate = (time) => moving.spin(node, time);
			if (def.color) {
				model.traverse((child) => {
					if (!(child instanceof THREE.Mesh)) return;
					if (['Canopy_White', 'Cloth_Green'].includes((child.material as THREE.Material).name)) {
						const material = (child.material as THREE.MeshStandardMaterial).clone();
						material.color.set(def.color!);
						child.material = material;
					}
				});
			}
		}
		if (def.color) {
			const height = new THREE.Box3().setFromObject(group).max.y;
			const sign = createSign(def.name, def.color, Math.min(2.4, widthM * 0.72), 0.5);
			sign.position.set(0, height * 0.73, depthM / 2 + 0.02);
			group.add(sign);
		}
	}

	group.traverse((child) => {
		if (!(child instanceof THREE.Mesh)) return;
		child.castShadow = true;
		child.receiveShadow = true;
	});
	return { group, heightM: new THREE.Box3().setFromObject(group).max.y, animate };
}

/** Walking poses baked from the character's own animation, so a crowd is a few draw calls. */
export interface VisitorPoses {
	walk: Array<{ body: THREE.BufferGeometry; coat: THREE.BufferGeometry }>;
	idle: { body: THREE.BufferGeometry; coat: THREE.BufferGeometry };
}
let visitorPoses: VisitorPoses | null = null;
const WALK_POSES = 12;
/** Clothes that take the visitor's own colour, with a brightness for each part. */
const COAT_PARTS: Record<string, number> = { Purple: 1, Orange: 0.8, Yellow: 0.88 };

export function getVisitorPoses(): VisitorPoses | null {
	if (visitorPoses) return visitorPoses;
	const gltf = models.get(ASSETS.humans.shopkeeper.url!);
	if (!gltf) return null;
	const root = gltf.scene;
	const mixer = new THREE.AnimationMixer(root);
	const vertex = new THREE.Vector3();

	const bake = (clipName: string, part: number) => {
		const clip = gltf.animations.find((c) => c.name.toLowerCase().includes(clipName));
		mixer.stopAllAction();
		if (clip) {
			mixer.clipAction(clip).play();
			mixer.setTime(clip.duration * part);
		}
		root.updateMatrixWorld(true);
		const body: THREE.BufferGeometry[] = [];
		const coat: THREE.BufferGeometry[] = [];
		root.traverse((child) => {
			if (!(child instanceof THREE.SkinnedMesh)) return;
			const material = child.material as THREE.MeshStandardMaterial;
			const count = child.geometry.attributes.position.count;
			const positions = new Float32Array(count * 3);
			const colors = new Float32Array(count * 3);
			const brightness = COAT_PARTS[material.name];
			const color = brightness ? new THREE.Color(brightness, brightness, brightness) : material.color;
			for (let i = 0; i < count; i++) {
				child.getVertexPosition(i, vertex);
				vertex.applyMatrix4(child.matrixWorld).toArray(positions, i * 3);
				color.toArray(colors, i * 3);
			}
			const geometry = new THREE.BufferGeometry();
			geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
			geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
			geometry.setIndex(child.geometry.index);
			(brightness ? coat : body).push(geometry.toNonIndexed());
		});

		// a knitted hat with a bobble
		const all = new THREE.Box3();
		for (const geometry of [...body, ...coat]) {
			geometry.computeBoundingBox();
			all.union(geometry.boundingBox!);
		}
		const head = root.getObjectByName('Head') ?? root.getObjectByName('head');
		const at = head ? head.getWorldPosition(new THREE.Vector3()) : all.getCenter(new THREE.Vector3());
		const hat = new THREE.SphereGeometry(0.155, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2);
		hat.scale(1, 1.1, 1.1).translate(at.x, all.max.y - 0.13, at.z);
		const bobble = new THREE.SphereGeometry(0.055, 6, 5).translate(at.x, all.max.y + 0.06, at.z);
		for (const [source, shade] of [[hat, 0.9], [bobble, 1.6]] as const) {
			const geometry = source.toNonIndexed();
			geometry.deleteAttribute('uv');
			geometry.deleteAttribute('normal');
			const count = geometry.attributes.position.count;
			geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(count * 3).fill(shade), 3));
			coat.push(geometry);
		}

		const join = (parts: THREE.BufferGeometry[]) => {
			const merged = mergeGeometries(parts);
			merged.computeVertexNormals();
			return merged;
		};
		return { body: join(body), coat: join(coat) };
	};

	visitorPoses = {
		walk: Array.from({ length: WALK_POSES }, (_, i) => bake('walk', i / WALK_POSES)),
		idle: bake('idle', 0)
	};
	return visitorPoses;
}

/**
 * Soft snow drifts that repeat without seams. The snow model itself is a smooth flat slab, so
 * only its two colours are used.
 */
function createSnow(model: THREE.Object3D | null): HTMLCanvasElement {
	const size = 1024;
	const colors: Record<string, THREE.Color> = {};
	model?.traverse((child) => {
		if (!(child instanceof THREE.Mesh)) return;
		const material = child.material as THREE.MeshStandardMaterial;
		colors[material.name] = material.color;
	});
	const rgb = (color: THREE.Color) => {
		const hex = color.getHex();
		return [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
	};
	const low = rgb(colors.packedSnow ?? new THREE.Color('#dbe3eb'));
	const high = rgb(colors.snow ?? new THREE.Color('#f1f6fa'));

	const heights = new Float32Array(size * size);
	let seed = 11;
	const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
	for (const [cells, strength] of [[5, 1], [11, 0.5], [26, 0.2], [70, 0.07], [256, 0.02]]) {
		const knots = Array.from({ length: cells * cells }, random);
		const knot = (x: number, y: number) => knots[(y % cells) * cells + (x % cells)];
		for (let y = 0; y < size; y++) {
			const fy = (y / size) * cells;
			const iy = Math.floor(fy);
			const ty = (fy - iy) ** 2 * (3 - 2 * (fy - iy));
			for (let x = 0; x < size; x++) {
				const fx = (x / size) * cells;
				const ix = Math.floor(fx);
				const tx = (fx - ix) ** 2 * (3 - 2 * (fx - ix));
				const top = knot(ix, iy) * (1 - tx) + knot(ix + 1, iy) * tx;
				const bottom = knot(ix, iy + 1) * (1 - tx) + knot(ix + 1, iy + 1) * tx;
				heights[y * size + x] += (top * (1 - ty) + bottom * ty) * strength;
			}
		}
	}

	const canvas = document.createElement('canvas');
	canvas.width = canvas.height = size;
	const ctx = canvas.getContext('2d')!;
	const image = ctx.createImageData(size, size);
	for (let y = 0; y < size; y++) {
		for (let x = 0; x < size; x++) {
			// slopes towards the sun are bright, the others bluish
			const here = heights[y * size + x];
			const next = heights[((y + 6) % size) * size + ((x + size - 6) % size)];
			const light = Math.max(0, Math.min(1, 0.62 + (here - next) * 5));
			for (let c = 0; c < 3; c++) image.data[(y * size + x) * 4 + c] = low[c] + (high[c] - low[c]) * light;
			image.data[(y * size + x) * 4 + 3] = 255;
		}
	}
	ctx.putImageData(image, 0, 0);
	return canvas;
}

export interface BakedImages {
	snow: HTMLCanvasElement;
	paths: Partial<Record<PathShape, HTMLCanvasElement>>;
	trees: Array<{ image: HTMLCanvasElement; aspect: number }>;
}
let bakedImages: BakedImages | null = null;
let snowCanvas: HTMLCanvasElement | null = null;
/** Shared ground image used by both Game and Simulate. */
export function getGameSnowCanvas() {
	return bakedImages?.snow ?? (snowCanvas ??= createSnow(getModel(ASSETS.snowGround.url)));
}

/**
 * Photographs the real models once with the game's own renderer. The ground, paths and the
 * forest outside are then flat pictures, which keeps the frame rate up.
 */
export function bakeImages(
	renderer: THREE.WebGLRenderer,
	items: GameItemDef[]
): { images: BakedImages; pictures: Record<string, string> } {
	const scene = new THREE.Scene();
	const sun = new THREE.DirectionalLight('#fff3dc', 2.6);
	const sky = new THREE.HemisphereLight('#ffffff', '#a9bdd6', 1.7);
	scene.add(sun, sky);
	renderer.setPixelRatio(1);

	const shoot = (object: THREE.Object3D, width: number, height: number, camera: THREE.Camera) => {
		scene.add(object);
		renderer.setSize(width, height, false);
		renderer.setClearColor(0x000000, 0);
		renderer.render(scene, camera);
		scene.remove(object);
		const canvas = document.createElement('canvas');
		canvas.width = width;
		canvas.height = height;
		canvas.getContext('2d')!.drawImage(renderer.domElement, 0, 0);
		return canvas;
	};
	const fromAbove = (object: THREE.Object3D) => {
		const size = new THREE.Box3().setFromObject(object).getSize(new THREE.Vector3());
		const camera = new THREE.OrthographicCamera(-size.x / 2, size.x / 2, size.z / 2, -size.z / 2, 0.1, 50);
		camera.position.y = 20;
		camera.rotation.x = -Math.PI / 2;
		return camera;
	};
	const portrait = (object: THREE.Object3D, direction: THREE.Vector3, zoom = 1) => {
		const box = new THREE.Box3().setFromObject(object);
		const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 300);
		const center = box.getCenter(new THREE.Vector3());
		camera.position.copy(center).addScaledVector(direction.normalize(), 100);
		camera.lookAt(center);
		camera.updateMatrixWorld();
		const seen = new THREE.Vector2();
		for (let i = 0; i < 8; i++) {
			const corner = new THREE.Vector3(
				i & 1 ? box.max.x : box.min.x,
				i & 2 ? box.max.y : box.min.y,
				i & 4 ? box.max.z : box.min.z
			).applyMatrix4(camera.matrixWorldInverse);
			seen.x = Math.max(seen.x, Math.abs(corner.x));
			seen.y = Math.max(seen.y, Math.abs(corner.y));
		}
		return { camera, seen: seen.multiplyScalar(1 / zoom) };
	};

	if (!bakedImages) {
		const snow = getGameSnowCanvas();
		const paths: BakedImages['paths'] = {};
		sun.position.set(-3, 10, 3);
		for (const shape of ['straight', 'corner', 'tJunction', 'crossroads', 'plaza'] as const) {
			const model = getModel(ASSETS.paths[shape].url);
			if (!model) continue;
			// leave out the tile's outer edge, it would show as thin lines
			const camera = fromAbove(model);
			camera.zoom = 1.03;
			camera.updateProjectionMatrix();
			const image = shoot(model, 256, 256, camera);
			if (shape !== 'plaza') {
				// clear the model's own snow, so the path lies in the park's snow
				const ctx = image.getContext('2d')!;
				const data = ctx.getImageData(0, 0, 256, 256);
				for (let i = 0; i < data.data.length; i += 4) {
					if (data.data[i + 2] > 205) data.data[i + 3] = 0;
				}
				ctx.putImageData(data, 0, 0);
			}
			paths[shape] = image;
		}

		sun.position.set(-5, 8, 6);
		const trees = [ASSETS.trees.winterPine.url, ASSETS.trees.smallWinterFir.url, ASSETS.trees.winterOak.url]
			.map((url) => getModel(url))
			.filter((model) => model !== null)
			.map((model) => {
				const { camera, seen } = portrait(model, new THREE.Vector3(0, 0.62, 1));
				camera.left = -seen.x;
				camera.right = seen.x;
				camera.top = seen.y;
				camera.bottom = -seen.y;
				camera.updateProjectionMatrix();
				const aspect = seen.x / seen.y;
				return { image: shoot(model, Math.round(384 * aspect), 384, camera), aspect };
			});
		bakedImages = { snow, paths, trees };
	}

	const pictures: Record<string, string> = {};
	sun.position.set(-4, 8, 6);
	for (const def of items) {
		if (def.tile === 'erase') continue;
		let object: THREE.Object3D;
		let direction = new THREE.Vector3(0.6, 0.5, 1);
		if (def.tile === 'gate') object = createGate(null);
		else if (def.tile === 'noEntry' || def.tile === 'staffOnly' || def.tile === 'free') {
			// a zone is a coloured square on the snow
			object = new THREE.Mesh(new THREE.BoxGeometry(4, 0.3, 4),
				new THREE.MeshLambertMaterial({ color: ZONE_COLORS[def.tile] }));
			direction = new THREE.Vector3(0.7, 1, 1);
		}
		else if (def.tile) {
			object = getModel(def.url) ?? new THREE.Group();
			direction = new THREE.Vector3(0.7, 1, 1);
		} else object = createItemModel(def, def.size ?? 'small').group;
		const { camera, seen } = portrait(object, direction, 1.04);
		const reach = Math.max(seen.x, seen.y);
		camera.left = camera.bottom = -reach;
		camera.right = camera.top = reach;
		camera.updateProjectionMatrix();
		pictures[def.key] = shoot(object, 220, 220, camera).toDataURL();
	}
	const poses = getVisitorPoses();
	if (poses) {
		const mechanic = new THREE.Group();
		mechanic.add(
			new THREE.Mesh(poses.idle.body, new THREE.MeshLambertMaterial({ vertexColors: true })),
			new THREE.Mesh(poses.idle.coat, new THREE.MeshLambertMaterial({ vertexColors: true, color: MECHANIC_COAT }))
		);
		const { camera, seen } = portrait(mechanic, new THREE.Vector3(0.4, 0.3, 1), 1.04);
		camera.left = camera.bottom = -seen.y;
		camera.right = camera.top = seen.y;
		camera.updateProjectionMatrix();
		pictures.mechanic = shoot(mechanic, 220, 220, camera).toDataURL();
	}
	return { images: bakedImages, pictures };
}

/** Which model and turn fits a path tile, from its neighbours (north is -z). */
export function getPathShape(n: boolean, e: boolean, s: boolean, w: boolean): [PathShape, number] {
	const quarter = Math.PI / 2;
	const count = [n, e, s, w].filter(Boolean).length;
	if (count === 4) return ['crossroads', 0];
	// the models open to: T = west, east, south; corner = west, south
	if (count === 3) return ['tJunction', !n ? 0 : !w ? quarter : !s ? 2 * quarter : 3 * quarter];
	if (count === 2 && n !== s) {
		return ['corner', w && s ? 0 : s && e ? quarter : e && n ? 2 * quarter : 3 * quarter];
	}
	return ['straight', n || s ? quarter : 0];
}
