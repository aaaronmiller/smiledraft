/**
 * Reference-region measurement tests (WP-13).
 *
 * SPEC-073 (grey card) and SPEC-074 (shade tab): the robust mean of the
 * central 60% of a tapped region. Synthetic images only; no photos.
 */
// @vitest-environment happy-dom

import { describe, expect, test } from 'vitest';
import {
	measureReferenceRegion,
	referenceFieldFromImage,
	toReferenceWorkingSize,
	REFERENCE_WORKING_EDGE
} from '../reference';
import { labToSrgb } from '../color';

/** Synthetic image: a neutral card on a dark background. */
function makeCardImage(w: number, h: number, cardScale = 1): ImageData {
	const img = new ImageData(w, h);
	const card = labToSrgb({ L: 49.5, a: 0.5, b: -0.5 });
	const x0 = Math.round(20 * cardScale);
	const x1 = Math.round(60 * cardScale);
	const y0 = Math.round(15 * cardScale);
	const y1 = Math.round(45 * cardScale);
	for (let y = 0; y < h; y++) {
		for (let x = 0; x < w; x++) {
			const i = (y * w + x) * 4;
			const onCard = x >= x0 && x < x1 && y >= y0 && y < y1;
			// Noisy card edges: the outer ring is darker (shadow).
			const ring = Math.round(2 * cardScale);
			const edge = onCard && (x < x0 + ring || x >= x1 - ring || y < y0 + ring || y >= y1 - ring);
			if (onCard) {
				const dim = edge ? 0.82 : 1;
				img.data[i] = card.r * 255 * dim;
				img.data[i + 1] = card.g * 255 * dim;
				img.data[i + 2] = card.b * 255 * dim;
			} else {
				// Dark background with slight deterministic noise: far
				// from the card in Lab so the flood cannot bleed across.
				const nz = ((x * 13 + y * 7) % 11) - 5;
				img.data[i] = 70 + nz;
				img.data[i + 1] = 45 + nz;
				img.data[i + 2] = 40 + nz;
			}
			img.data[i + 3] = 255;
		}
	}
	return img;
}

describe('SPEC-073/074 reference measurement', () => {
	test('tap on the card measures the card, not the edges or background', () => {
		const ref = referenceFieldFromImage(makeCardImage(80, 60));
		const m = measureReferenceRegion(ref, 40, 30);
		expect(m).not.toBeNull();
		// Near the card's 49.5: 8-bit quantisation and the dimmed edge
		// ring keep the robust mean within about a unit.
		expect(m!.lab.L).toBeGreaterThan(47.5);
		expect(m!.lab.L).toBeLessThan(51);
		expect(Math.hypot(m!.lab.a, m!.lab.b)).toBeLessThan(3);
		expect(m!.regionPixels).toBeGreaterThan(200);
		expect(m!.usedPixels).toBe(Math.floor(m!.regionPixels * 0.6));
	});

	test('the central 60% excludes the darker edge ring', () => {
		const ref = referenceFieldFromImage(makeCardImage(80, 60));
		const m = measureReferenceRegion(ref, 40, 30);
		// With the 0.82 edge dimming, a full-region mean would sit well
		// below 49.5; the central mean must stay near the card colour.
		expect(m!.lab.L).toBeGreaterThan(47);
	});

	test('tap on the background grows the background, not the card', () => {
		const ref = referenceFieldFromImage(makeCardImage(80, 60));
		const m = measureReferenceRegion(ref, 5, 5);
		expect(m).not.toBeNull();
		expect(m!.lab.L).toBeLessThan(40);
	});

	test('toReferenceWorkingSize downscales large images and keeps small ones', () => {
		const big = new ImageData(2048, 1024);
		const small = toReferenceWorkingSize(big);
		expect(Math.max(small.width, small.height)).toBe(REFERENCE_WORKING_EDGE);
		const tiny = new ImageData(80, 60);
		expect(toReferenceWorkingSize(tiny)).toBe(tiny);
	});

	test('downscaling preserves the mean colour', () => {
		// 1280x960 exceeds the 1024 working cap; the card is scaled up
		// with it so the tap still lands on the card.
		const img = makeCardImage(1280, 960, 16);
		const working = toReferenceWorkingSize(img);
		expect(Math.max(working.width, working.height)).toBe(REFERENCE_WORKING_EDGE);
		const ref = referenceFieldFromImage(working);
		// Card centre in working coords: (640, 480) * 0.8.
		const m = measureReferenceRegion(ref, 512, 384);
		expect(m).not.toBeNull();
		expect(m!.lab.L).toBeGreaterThan(47.5);
		expect(m!.lab.L).toBeLessThan(51);
	});
});
