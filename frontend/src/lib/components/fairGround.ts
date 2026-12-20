import * as THREE from 'three';
import { getGameSnowCanvas } from './game/gameModels.js';

export const KERB_HEIGHT_M = 0.45;
export const kerbMaterial = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.5 });

/** The ground used by both the simulation and the game, centered on the origin. The game draws its own kerb, open at the gates. */
export function createFairGround(width: number, length: number, withKerb = true): THREE.Group {
	const ground = new THREE.Group();
	const halfW = width / 2;
	const halfL = length / 2;
	const snow = new THREE.CanvasTexture(getGameSnowCanvas());
	snow.colorSpace = THREE.SRGBColorSpace;
	snow.anisotropy = 8;
	snow.wrapS = snow.wrapT = THREE.RepeatWrapping;
	snow.repeat.set((width + 120) / 30, (length + 120) / 30);
	const floor = new THREE.Mesh(
		new THREE.PlaneGeometry(width + 120, length + 120).rotateX(-Math.PI / 2),
		new THREE.MeshLambertMaterial({ map: snow })
	);
	floor.position.y = -0.08;
	floor.receiveShadow = true;
	ground.add(floor);
	const points: number[] = [];
	for (let x = 0; x <= width; x += 2) {
		points.push(x - halfW, 0.01, -halfL, x - halfW, 0.01, halfL);
	}
	for (let z = 0; z <= length; z += 2) {
		points.push(-halfW, 0.01, z - halfL, halfW, 0.01, z - halfL);
	}
	const grid = new THREE.BufferGeometry();
	grid.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
	ground.add(new THREE.LineSegments(grid,
		new THREE.LineBasicMaterial({ color: '#436480', transparent: true, opacity: 0.68 })
	));

	if (!withKerb) return ground;
	const edges: Array<[number, number, number, number]> = [
		[width + 0.4, 0.3, 0, -halfL],
		[width + 0.4, 0.3, 0, halfL],
		[0.3, length, -halfW, 0],
		[0.3, length, halfW, 0]
	];
	for (const [w, d, x, z] of edges) {
		const edge = new THREE.Mesh(new THREE.BoxGeometry(w, KERB_HEIGHT_M, d), kerbMaterial);
		edge.position.set(x, KERB_HEIGHT_M / 2, z);
		ground.add(edge);
	}
	return ground;
}
