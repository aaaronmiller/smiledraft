/**
 * Unit tests for the render geometry maps (WP-07).
 * Every test names its SPEC clause. Ports of the WP-00 spike's proven
 * properties (ledger outcomes 0017/0018).
 */
import { describe, expect, test } from 'vitest';
import {
	alphaBiteColumns,
	buildSpacingMap,
	GAP_MAX_FRAC,
	GAP_SENTINEL,
	hiddenFractionAtSize,
	invertSpacingMap,
	measureGaps,
	SPACING_TEXELS
} from '$lib/render/maps';
import type { RenderArch } from '$lib/render/types';

const MIDX = 256;
const MOUTHW = 512;

function monotone(map: Float32Array): boolean {
	for (let i = 1; i < map.length; i++) if (map[i]! < map[i - 1]!) return false;
	return true;
}

describe('SPEC-033 spacing map', () => {
	test('SPEC-033 neutral spacing (g=0) is the identity map', () => {
		const { map, uMin, du } = buildSpacingMap([200, 300], [6, 6], MIDX, MOUTHW, 0);
		expect(map.length).toBe(SPACING_TEXELS);
		for (let i = 0; i < map.length; i++) {
			expect(map[i]).toBeCloseTo(uMin + i * du, 4);
		}
	});

	test('SPEC-033 closing map stays monotone with huge gaps (no folding)', () => {
		// Adversarial: gaps far larger than the grid step would fold the
		// map without the monotone clamp (spike outcome 0018).
		const { map } = buildSpacingMap([100, 200, 300, 400], [80, 80, 80, 80], MIDX, MOUTHW, -1);
		expect(monotone(map)).toBe(true);
		// Inversion never produces NaN on a monotone map.
		const { uMin, du } = buildSpacingMap([100, 200, 300, 400], [80, 80, 80, 80], MIDX, MOUTHW, -1);
		for (let i = 0; i < map.length; i += 7) {
			const inv = invertSpacingMap(map, uMin, du, -1, map[i]!);
			expect(Number.isNaN(inv)).toBe(false);
		}
	});

	test('SPEC-033 closing shifts teeth toward the midline', () => {
		const divs = [MIDX - 60, MIDX - 20, MIDX + 20, MIDX + 60];
		const gaps = [10, 10, 10, 10];
		const { map, uMin, du } = buildSpacingMap(divs, gaps, MIDX, MOUTHW, -1);
		// A neutral position right of the outermost right division maps to
		// 65 - (10 + 10) = 45 when both right-side gaps close fully.
		const uProbe = 100;
		const inv = invertSpacingMap(map, uMin, du, -1, 80);
		expect(inv).toBeCloseTo(uProbe, 0);
	});

	test('SPEC-033 opening inserts gaps detected as sentinels on inversion', () => {
		const divs = [MIDX - 40, MIDX + 40];
		const { map, uMin, du } = buildSpacingMap(divs, [4, 4], MIDX, MOUTHW, 1);
		expect(monotone(map)).toBe(true);
		// The forward map jumps at divisions; a warped coordinate inside the
		// inserted interval inverts to the gap sentinel.
		const gapMax = GAP_MAX_FRAC * MOUTHW;
		const uInsideGap = 40 + gapMax / 2; // middle of the inserted gap
		expect(invertSpacingMap(map, uMin, du, 1, uInsideGap)).toBe(GAP_SENTINEL);
		// Well outside any gap, inversion recovers a finite neutral u.
		const far = invertSpacingMap(map, uMin, du, 1, 200);
		expect(Number.isFinite(far)).toBe(true);
		expect(far).toBeLessThan(200); // teeth shifted outward
	});

	test('SPEC-033 opening scales inserted gaps by the foreshortening ratio', () => {
		const divs = [MIDX - 100, MIDX + 100];
		const full = buildSpacingMap(divs, [4, 4], MIDX, MOUTHW, 1, [1, 1]);
		const half = buildSpacingMap(divs, [4, 4], MIDX, MOUTHW, 1, [0.5, 0.5]);
		// Total outward shift at the far edge is smaller with ratio 0.5.
		const last = SPACING_TEXELS - 1;
		const shiftFull = full.map[last]! - (full.uMin + last * full.du);
		const shiftHalf = half.map[last]! - (half.uMin + last * half.du);
		expect(shiftHalf).toBeCloseTo(shiftFull * 0.5, 4);
	});

	test('SPEC-033 no tooth crosses a neighbour when closing', () => {
		// Division order is preserved by the monotone map: sample the
		// forward map at division positions and check ordering.
		const divs = [150, 210, 300, 390, 450];
		const { map, uMin, du } = buildSpacingMap(divs, [12, 12, 12, 12, 12], MIDX, MOUTHW, -1);
		const at = (u: number): number => {
			const i = Math.round((u - uMin) / du);
			return map[Math.max(0, Math.min(map.length - 1, i))]!;
		};
		const warped = divs.map((d) => at(d - MIDX));
		for (let i = 1; i < warped.length; i++) {
			expect(warped[i] as number).toBeGreaterThan(warped[i - 1] as number);
		}
	});
});

describe('SPEC-032 size geometry helpers', () => {
	test('SPEC-032 measureGaps finds the dark run centred on a division', () => {
		const w = 64;
		const h = 32;
		const alpha = new Float32Array(w * h).fill(1);
		// Carve a 6-px vertical gap at x=30.
		for (let y = 0; y < h; y++) for (let x = 28; x < 34; x++) alpha[y * w + x] = 0;
		const gaps = measureGaps(
			alpha,
			w,
			h,
			[31],
			() => 0,
			() => h - 1
		);
		expect(gaps[0]).toBe(5); // spike convention: right - left
	});

	test('SPEC-032 alpha-derived bite boundary stops at the inter-arch gap (spike 0017)', () => {
		const w = 32;
		const h = 48;
		const alpha = new Float32Array(w * h);
		// Upper teeth rows 10..20, gap rows 21..28, lower teeth rows 29..38.
		for (let y = 10; y <= 20; y++) for (let x = 4; x < 28; x++) alpha[y * w + x] = 1;
		for (let y = 29; y <= 38; y++) for (let x = 4; x < 28; x++) alpha[y * w + x] = 1;
		const bite = alphaBiteColumns(alpha, w, h, () => 8);
		// The upper arch bite line is the bottom of the upper teeth, not the
		// lower teeth and not the ROI height.
		expect(bite[16]).toBe(20);
		expect(bite[16]).toBeLessThan(29);
	});
});

describe('SPEC-103 lip-hidden fraction', () => {
	function scene(): {
		alpha: Float32Array;
		mOpen: Uint8Array;
		arches: RenderArch[];
		w: number;
		h: number;
	} {
		const w = 128;
		const h = 96;
		const alpha = new Float32Array(w * h);
		const mOpen = new Uint8Array(w * h);
		// Teeth block rows 30..50, cols 34..94.
		for (let y = 30; y <= 50; y++) for (let x = 34; x <= 94; x++) alpha[y * w + x] = 1;
		// Mouth opening covers rows 20..60 (lips hide anything beyond).
		for (let y = 20; y <= 60; y++) for (let x = 20; x <= 108; x++) mOpen[y * w + x] = 1;
		const biteY = new Float32Array(w).fill(50);
		const arches: RenderArch[] = [
			{ gum: { a: 0, b: 0, c: 30 }, biteY, isUpper: true, divisions: [] }
		];
		return { alpha, mOpen, arches, w, h };
	}

	test('SPEC-103 hidden fraction is 0 when size is not increased', () => {
		const { alpha, mOpen, arches, w, h } = scene();
		expect(hiddenFractionAtSize(alpha, mOpen, w, h, arches, 64, 0)).toBe(0);
		expect(hiddenFractionAtSize(alpha, mOpen, w, h, arches, 64, -0.5)).toBe(0);
	});

	test('SPEC-103 hidden fraction grows when teeth scale past the lips', () => {
		const { alpha, mOpen, arches, w, h } = scene();
		// At s=1 the teeth grow 12%: rows 30..50 anchored at gum row 30
		// reach row ~52, still inside the opening (rows <= 60).
		const small = hiddenFractionAtSize(alpha, mOpen, w, h, arches, 64, 0.2);
		// With a tiny mouth opening, growth is mostly hidden.
		const tight = new Uint8Array(w * h);
		for (let y = 28; y <= 40; y++) for (let x = 20; x <= 108; x++) tight[y * w + x] = 1;
		const hidden = hiddenFractionAtSize(alpha, tight, w, h, arches, 64, 1);
		expect(hidden).toBeGreaterThan(0.5);
		expect(small).toBeLessThan(hidden);
	});
});
