import type { ReplayData } from '#lib/types/markettwin.js';

const MAGIC = 'MTWN';
const HEADER_BYTES = 32;

/** Parses the frozen 32-byte-aligned little-endian .mtwin binary replay from S3. */
export function parseMtwinBuffer(buffer: ArrayBuffer): ReplayData {
	if (buffer.byteLength < HEADER_BYTES) {
		throw new Error(`Invalid .mtwin buffer (${buffer.byteLength} bytes).`);
	}
	const bytes = new Uint8Array(buffer, 0, 4);
	const magic = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
	if (magic !== MAGIC) {
		throw new Error(`Invalid .mtwin magic header: "${magic}"`);
	}

	const view = new DataView(buffer);
	const version = view.getUint32(4, true);
	const numFrames = view.getUint32(8, true);
	const numAgents = view.getUint32(12, true);
	const dtSec = view.getFloat32(16, true);
	const widthM = view.getFloat32(20, true);
	const heightM = view.getFloat32(24, true);

	const expectedFloats = numFrames * numAgents * 3;
	const availableFloats = Math.floor((buffer.byteLength - HEADER_BYTES) / 4);
	if (availableFloats < expectedFloats) {
		throw new Error(
			`Truncated .mtwin body: expected ${expectedFloats} floats, got ${availableFloats}.`
		);
	}

	const frames = new Float32Array(buffer, HEADER_BYTES, expectedFloats);
	return { version, numFrames, numAgents, dtSec, widthM, heightM, frames };
}

/** Parses raw f32 gridW * gridH density heatmap.bin from S3. */
export function parseHeatmapBuffer(buffer: ArrayBuffer): Float32Array {
	return new Float32Array(buffer);
}