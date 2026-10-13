/**
 * SPEC-002: the system displays photos in their intended orientation,
 * honouring orientation metadata. All eight EXIF orientations.
 */
import { describe, expect, test } from 'vitest';
import {
	normaliseOrientation,
	orientationCanvasTransform,
	orientationSwapsDimensions,
	parseExifOrientation,
	parseTiffOrientation,
	stripExifOrientation,
	type ExifOrientation
} from '../exif.js';

/**
 * Hand-built JPEG: SOI + APP1 carrying a little-endian TIFF with the
 * orientation tag + EOI. Deterministic; no EXIF writer dependency.
 */
function jpegWithOrientation(orientation: number): Uint8Array {
	const tiff = [
		0x49,
		0x49,
		0x2a,
		0x00,
		0x08,
		0x00,
		0x00,
		0x00, // II, 42, IFD offset 8
		0x01,
		0x00, // one entry
		0x12,
		0x01,
		0x03,
		0x00,
		0x01,
		0x00,
		0x00,
		0x00, // tag 0x0112, SHORT, count 1
		orientation,
		0x00,
		0x00,
		0x00, // value + padding
		0x00,
		0x00,
		0x00,
		0x00 // next IFD offset
	];
	const exifHeader = [0x45, 0x78, 0x69, 0x66, 0x00, 0x00]; // 'Exif\0\0'
	const segmentLength = exifHeader.length + tiff.length + 2;
	const bytes = [
		0xff,
		0xd8, // SOI
		0xff,
		0xe1,
		(segmentLength >> 8) & 0xff,
		segmentLength & 0xff, // APP1
		...exifHeader,
		...tiff,
		0xff,
		0xd9 // EOI
	];
	return new Uint8Array(bytes);
}

/** Hand-built big-endian TIFF header with orientation 6 (piexifjs is little-endian only). */
function bigEndianTiff(orientation: number): Uint8Array {
	const bytes = new Uint8Array([
		0x4d,
		0x4d,
		0x00,
		0x2a,
		0x00,
		0x00,
		0x00,
		0x08, // MM, 42, IFD offset 8
		0x00,
		0x01, // one entry
		0x01,
		0x12,
		0x00,
		0x03,
		0x00,
		0x00,
		0x00,
		0x01,
		0x00,
		0x06,
		0x00,
		0x00, // tag 0x0112, SHORT, count 1, value
		0x00,
		0x00,
		0x00,
		0x00 // next IFD offset
	]);
	bytes[19] = orientation;
	return bytes;
}

describe('SPEC-002 orientation metadata', () => {
	test('SPEC-002 parses all eight EXIF orientations from real JPEG bytes', () => {
		for (let n = 1; n <= 8; n++) {
			expect(parseExifOrientation(jpegWithOrientation(n))).toBe(n);
		}
	});

	test('SPEC-002 defaults to orientation 1 when no EXIF is present', () => {
		expect(parseExifOrientation(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]))).toBe(1);
		expect(parseExifOrientation(new Uint8Array([1, 2, 3]))).toBe(1);
	});

	test('SPEC-002 reads big-endian TIFF EXIF', () => {
		expect(parseTiffOrientation(bigEndianTiff(6), 0)).toBe(6);
		expect(parseTiffOrientation(bigEndianTiff(3), 0)).toBe(3);
	});

	test('SPEC-002 parses orientation from a WebP EXIF chunk', () => {
		// Minimal VP8X WebP with an EXIF chunk holding a little-endian TIFF.
		const tiff = new Uint8Array([
			0x49,
			0x49,
			0x2a,
			0x00,
			0x08,
			0x00,
			0x00,
			0x00, // II, 42, offset 8
			0x01,
			0x00, // one entry
			0x12,
			0x01,
			0x03,
			0x00,
			0x01,
			0x00,
			0x00,
			0x00,
			0x08,
			0x00,
			0x00,
			0x00,
			0x00,
			0x00,
			0x00,
			0x00
		]);
		const header = new Uint8Array([
			0x52,
			0x49,
			0x46,
			0x46,
			0x00,
			0x00,
			0x00,
			0x00,
			0x57,
			0x45,
			0x42,
			0x50,
			0x45,
			0x58,
			0x49,
			0x46,
			tiff.length,
			0x00,
			0x00,
			0x00
		]);
		const webp = new Uint8Array(header.length + tiff.length);
		webp.set(header, 0);
		webp.set(tiff, header.length);
		expect(parseExifOrientation(webp)).toBe(8);
	});

	test('SPEC-002 clamps out-of-range orientation values to 1', () => {
		expect(normaliseOrientation(0)).toBe(1);
		expect(normaliseOrientation(9)).toBe(1);
		expect(normaliseOrientation(2.5)).toBe(1);
	});
});

describe('SPEC-002 orientation tag neutralisation for decoding', () => {
	test('SPEC-002 strip returns the original orientation and patches the tag to 1', () => {
		for (let n = 1; n <= 8; n++) {
			const bytes = jpegWithOrientation(n);
			const { bytes: stripped, orientation } = stripExifOrientation(bytes);
			expect(orientation).toBe(n);
			expect(parseExifOrientation(stripped)).toBe(1);
			// Only the tag value changes; the rest of the file is identical.
			expect(stripped.length).toBe(bytes.length);
		}
	});

	test('SPEC-002 strip leaves files without EXIF content-identical', () => {
		const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
		const { bytes: stripped, orientation } = stripExifOrientation(bytes);
		expect(orientation).toBe(1);
		expect(stripped).toEqual(bytes);
	});

	test('SPEC-002 strip does not mutate the input bytes', () => {
		const bytes = jpegWithOrientation(6);
		const before = bytes.slice();
		stripExifOrientation(bytes);
		expect(bytes).toEqual(before);
	});
});

describe('SPEC-002 canvas transforms for all eight orientations', () => {
	/** Expected setTransform(a,b,c,d,e,f) for a w x h source. */
	const expected: Record<number, [number, number, number, number, number, number]> = {
		1: [1, 0, 0, 1, 0, 0],
		2: [-1, 0, 0, 1, 640, 0],
		3: [-1, 0, 0, -1, 640, 480],
		4: [1, 0, 0, -1, 0, 480],
		5: [0, 1, 1, 0, 0, 0],
		6: [0, 1, -1, 0, 480, 0],
		7: [0, -1, -1, 0, 480, 640],
		8: [0, -1, 1, 0, 0, 640]
	};

	test('SPEC-002 emits the correct transform matrix for each orientation', () => {
		for (let n = 1; n <= 8; n++) {
			const calls: number[][] = [];
			const fakeCtx = {
				setTransform: (...args: number[]) => {
					calls.push(args);
				}
			};
			orientationCanvasTransform(n as ExifOrientation, 640, 480).apply(
				fakeCtx as unknown as CanvasRenderingContext2D
			);
			expect(calls).toEqual([expected[n as ExifOrientation] ?? []]);
		}
	});

	test('SPEC-002 swaps dimensions exactly for orientations 5-8', () => {
		for (let n = 1; n <= 8; n++) {
			const { width, height } = orientationCanvasTransform(n as ExifOrientation, 640, 480);
			if (n >= 5) {
				expect([width, height]).toEqual([480, 640]);
			} else {
				expect([width, height]).toEqual([640, 480]);
			}
			expect(orientationSwapsDimensions(n)).toBe(n >= 5);
		}
	});

	test('SPEC-002 every transform is invertible (round-trips to identity)', () => {
		// The 5-8 transforms swap dimensions, so the return trip uses the
		// swapped width/height when building its matrix.
		const matrix = (n: ExifOrientation, w: number, h: number): number[] => {
			const calls: number[][] = [];
			const fakeCtx = {
				setTransform: (...args: number[]) => {
					calls.push(args);
				}
			};
			orientationCanvasTransform(n, w, h).apply(fakeCtx as unknown as CanvasRenderingContext2D);
			expect(calls.length).toBe(1);
			return calls[0] ?? [];
		};
		const multiply = (m1: number[], m2: number[]): number[] => {
			const [a1 = 0, b1 = 0, c1 = 0, d1 = 0, e1 = 0, f1 = 0] = m1;
			const [a2 = 0, b2 = 0, c2 = 0, d2 = 0, e2 = 0, f2 = 0] = m2;
			return [
				a1 * a2 + c1 * b2,
				b1 * a2 + d1 * b2,
				a1 * c2 + c1 * d2,
				b1 * c2 + d1 * d2,
				a1 * e2 + c1 * f2 + e1,
				b1 * e2 + d1 * f2 + f1
			];
		};
		const identity = [1, 0, 0, 1, 0, 0];
		// +0 normalises -0 so the deep equal is not tripped by signed zero.
		const round = (m: number[]): number[] => m.map((v) => Math.round(v) + 0);
		// Involutions: applying the same orientation twice returns to start.
		for (const n of [2, 3, 4, 5, 7] as ExifOrientation[]) {
			const w = 100;
			const h = 60;
			const [sw, sh] = orientationSwapsDimensions(n) ? [h, w] : [w, h];
			expect(round(multiply(matrix(n, sw, sh), matrix(n, w, h)))).toEqual(identity);
		}
		// 6 and 8 are mutual inverses.
		expect(round(multiply(matrix(8, 60, 100), matrix(6, 100, 60)))).toEqual(identity);
		expect(round(multiply(matrix(6, 60, 100), matrix(8, 100, 60)))).toEqual(identity);
	});
});
