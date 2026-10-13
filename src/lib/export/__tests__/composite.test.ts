/**
 * SPEC-050: tiled full-resolution composite.
 *
 * The export worker assembles the final photo tile by tile. These tests pin
 * the pure tile math: tiles cover the output exactly once (no gaps, no
 * overlaps), and the per-tile affine shift places the rendered ROI exactly
 * where the single-pass composite would.
 */
import { describe, expect, test } from 'vitest';
import { computeTiles, shiftAffineForTile } from '../composite';
import type { Affine2D } from '$lib/render/prepare';

describe('SPEC-050 computeTiles', () => {
	test('SPEC-050 tiles cover the output exactly once', () => {
		const w = 5000;
		const h = 3000;
		const tiles = computeTiles(w, h, 2048);
		// Exact cover: sum of tile areas == output area, and every tile is
		// inside the output.
		let area = 0;
		for (const t of tiles) {
			expect(t.x + t.w).toBeLessThanOrEqual(w);
			expect(t.y + t.h).toBeLessThanOrEqual(h);
			expect(t.w).toBeGreaterThan(0);
			expect(t.h).toBeGreaterThan(0);
			area += t.w * t.h;
		}
		expect(area).toBe(w * h);
		// 3 x 2 tiles for 5000x3000 at 2048.
		expect(tiles).toHaveLength(6);
	});

	test('SPEC-050 edge tiles are flush with the output edges', () => {
		const tiles = computeTiles(100, 100, 64);
		const maxX = Math.max(...tiles.map((t) => t.x + t.w));
		const maxY = Math.max(...tiles.map((t) => t.y + t.h));
		expect(maxX).toBe(100);
		expect(maxY).toBe(100);
		// Last column/row are the 36 px remainders.
		expect(tiles.filter((t) => t.x + t.w === 100).every((t) => t.w === 36)).toBe(true);
		expect(tiles.filter((t) => t.y + t.h === 100).every((t) => t.h === 36)).toBe(true);
	});

	test('SPEC-050 a single tile covers small outputs', () => {
		const tiles = computeTiles(640, 480, 2048);
		expect(tiles).toHaveLength(1);
		expect(tiles[0]).toEqual({ x: 0, y: 0, w: 640, h: 480 });
	});

	test('SPEC-050 invalid inputs throw', () => {
		expect(() => computeTiles(0, 100, 64)).toThrow();
		expect(() => computeTiles(100, 100, 0)).toThrow();
	});
});

describe('SPEC-050 shiftAffineForTile', () => {
	const apply = (t: Affine2D, x: number, y: number): [number, number] => [
		t[0] * x + t[2] * y + t[4],
		t[1] * x + t[3] * y + t[5]
	];

	test('SPEC-050 tile-local mapping matches the global affine', () => {
		// A rotated + translated affine like the levelled-ROI -> photo map.
		const t: Affine2D = [0.9, 0.05, -0.05, 0.9, 120, 80];
		const tx = 2048;
		const ty = 1024;
		const shifted = shiftAffineForTile(t, tx, ty);
		// Rotation/scale/shear untouched; only the translation shifts.
		expect(shifted.slice(0, 4)).toEqual(t.slice(0, 4));
		// ROI point (u,v) lands at the same photo point, expressed in
		// tile-local coordinates.
		const probes: Array<[number, number]> = [
			[0, 0],
			[300, 150],
			[1023, 2047]
		];
		for (const [u, v] of probes) {
			const [gx, gy] = apply(t, u, v);
			const [lx, ly] = apply(shifted, u, v);
			expect(lx).toBeCloseTo(gx - tx, 9);
			expect(ly).toBeCloseTo(gy - ty, 9);
		}
	});

	test('SPEC-050 zero shift is the identity on the affine', () => {
		const t: Affine2D = [1.2, 0, 0, 1.2, 5, 7];
		expect(shiftAffineForTile(t, 0, 0)).toEqual(t);
	});
});
