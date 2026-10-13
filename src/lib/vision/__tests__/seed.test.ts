/**
 * SPEC-010 + SPEC-015: the colour seed finds tooth-like regions and
 * rejects gum/cavity; TEETH_NOT_VISIBLE fires on an empty seed.
 */
// @vitest-environment happy-dom
import { expect, test } from 'vitest';
import { colourSeed, teethNotVisible } from '$lib/vision/seed';
import { solidImageData } from './helpers';

/**
 * A 64x64 ROI: bright low-red "teeth" band in the middle, red "gum"
 * above, dark "cavity" below. mOpen covers the middle 44 rows; the cavity
 * is under 15% of the opening so the 15th-percentile L_CAV sits above it.
 */
function syntheticRoi(): { img: ImageData; mOpen: Uint8Array; mLip: Uint8Array } {
	const w = 64;
	const h = 64;
	const img = new ImageData(w, h);
	for (let y = 0; y < h; y++) {
		for (let x = 0; x < w; x++) {
			const i = y * w + x;
			let r: number;
			let g: number;
			let b: number;
			if (y < 12) {
				r = 150;
				g = 60;
				b = 70; // gum: red
			} else if (y < 46) {
				r = 225;
				g = 220;
				b = 205; // teeth: bright, low redness
			} else {
				r = 12;
				g = 8;
				b = 8; // cavity: dark
			}
			img.data[i * 4] = r;
			img.data[i * 4 + 1] = g;
			img.data[i * 4 + 2] = b;
			img.data[i * 4 + 3] = 255;
		}
	}
	const mOpen = new Uint8Array(w * h);
	const mLip = new Uint8Array(w * h);
	for (let y = 0; y < h; y++) {
		for (let x = 0; x < w; x++) {
			if (y >= 8 && y < 52) mOpen[y * w + x] = 1;
			if (y < 8 || y >= 52) mLip[y * w + x] = 1;
		}
	}
	return { img, mOpen, mLip };
}

test('SPEC-010 the seed covers the bright band, not the gum or cavity', () => {
	const { img, mOpen, mLip } = syntheticRoi();
	const res = colourSeed(img, mOpen, mLip, 64, 64);
	expect(res.seedFraction).toBeGreaterThan(0.3);
	// Seed rows should concentrate in the teeth band (rows 12..46).
	let inBand = 0;
	let total = 0;
	for (let y = 0; y < 64; y++) {
		for (let x = 0; x < 64; x++) {
			if (!res.seed[y * 64 + x]) continue;
			total++;
			if (y >= 12 && y < 46) inBand++;
		}
	}
	expect(total).toBeGreaterThan(0);
	expect(inBand / total).toBeGreaterThan(0.9);
	// Gum and cavity candidates were identified.
	expect(res.gum.reduce((a, b) => a + b, 0)).toBeGreaterThan(0);
	expect(res.cavity.reduce((a, b) => a + b, 0)).toBeGreaterThan(0);
	// Statistics: seed is brighter and less red than the gum.
	expect(res.meanLab.l).toBeGreaterThan(res.gumLab.l);
	expect(res.meanLab.a).toBeLessThan(res.gumLab.a);
});

test('SPEC-015 TEETH_NOT_VISIBLE fires when nothing tooth-like is present', () => {
	const w = 64;
	const h = 64;
	// Uniform dark red: no tooth-like pixels at all.
	const img = solidImageData(w, h, 90, 30, 35);
	const mOpen = new Uint8Array(w * h).fill(1);
	const mLip = new Uint8Array(w * h);
	const res = colourSeed(img, mOpen, mLip, w, h);
	expect(teethNotVisible(res.seedFraction)).toBe(true);
});

test('SPEC-010 the toothness map peaks on teeth and dips on gum', () => {
	const { img, mOpen, mLip } = syntheticRoi();
	const res = colourSeed(img, mOpen, mLip, 64, 64);
	const toothT = res.t[28 * 64 + 32] as number;
	const gumT = res.t[4 * 64 + 32] as number;
	expect(toothT).toBeGreaterThan(0.7);
	expect(gumT).toBeLessThan(0.3);
});
