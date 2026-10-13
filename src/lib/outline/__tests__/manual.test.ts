/**
 * Manual marking unit tests (WP-08).
 *
 * SPEC-017: when automatic detection fails, the user marks the teeth
 * manually starting from a single tap. Synthetic inputs only.
 */

import { describe, expect, test } from 'vitest';
import {
	defaultMouthBox,
	growFromTap,
	manualLipBand,
	manualVisionResult,
	priorDivisions,
	rectGate,
	DEFAULT_MOUTH_BOX,
	MANUAL_DIVISION_CONFIDENCE
} from '../manual';
import { labFieldFromRgb } from '../flood';
import { makeToImage } from '$lib/vision/roi';

const W = 200;
const H = 120;

function toothyImage(): { data: Uint8ClampedArray; tooth: Uint8Array } {
	const data = new Uint8ClampedArray(W * H * 4);
	const tooth = new Uint8Array(W * H);
	for (let y = 0; y < H; y++) {
		for (let x = 0; x < W; x++) {
			const i = y * W + x;
			const isTooth = x >= 70 && x < 130 && y >= 45 && y < 75;
			tooth[i] = isTooth ? 1 : 0;
			data[i * 4] = isTooth ? 215 : 60;
			data[i * 4 + 1] = isTooth ? 205 : 40;
			data[i * 4 + 2] = isTooth ? 185 : 40;
			data[i * 4 + 3] = 255;
		}
	}
	return { data, tooth };
}

test('SPEC-017 default mouth box is centred on the tap at the documented size', () => {
	const box = defaultMouthBox(100, 60, W, H);
	expect(box.width).toBe(Math.round(W * DEFAULT_MOUTH_BOX.w));
	expect(box.height).toBe(Math.round(H * DEFAULT_MOUTH_BOX.h));
	expect(box.x + box.width / 2).toBeCloseTo(100, 0);
	expect(box.y + box.height / 2).toBeCloseTo(60, 0);
});

test('SPEC-017 default mouth box clamps to the image edges', () => {
	const box = defaultMouthBox(5, 5, W, H);
	expect(box.x).toBe(0);
	expect(box.y).toBe(0);
	expect(box.x + box.width).toBeLessThanOrEqual(W);
	expect(box.y + box.height).toBeLessThanOrEqual(H);
});

test('SPEC-017 one tap grows the teeth region bounded by the mouth box', () => {
	const { data, tooth } = toothyImage();
	const lab = labFieldFromRgb(data, W, H);
	const box = defaultMouthBox(100, 60, W, H);
	const region = growFromTap(lab, W, H, 100, 60, box);
	const gate = rectGate(box, W, H);
	let hit = 0;
	let total = 0;
	for (let i = 0; i < tooth.length; i++) {
		// Only the tooth area inside the mouth box is growable.
		if ((tooth[i] ?? 0) > 0 && (gate[i] ?? 0) > 0) {
			total++;
			if ((region[i] ?? 0) > 0) hit++;
		}
	}
	expect(total).toBeGreaterThan(0);
	expect(hit / total).toBeGreaterThanOrEqual(0.9);
	// Nothing grows outside the box.
	for (let i = 0; i < region.length; i++) {
		if ((region[i] ?? 0) > 0) expect(gate[i]).toBe(1);
	}
});

test('SPEC-017 prior divisions are symmetric about the midline and ordered', () => {
	const divs = priorDivisions(120, 100);
	expect(divs.length).toBe(10);
	for (let k = 1; k < divs.length; k++) {
		expect((divs[k] as number) > (divs[k - 1] as number)).toBe(true);
	}
	const mid = (divs[4] as number) + (divs[5] as number);
	expect(mid / 2).toBeCloseTo(100, 6);
});

test('SPEC-017 manual vision result is identity-mapped with uncertain divisions', () => {
	const { data, tooth } = toothyImage();
	const lab = labFieldFromRgb(data, W, H);
	const box = defaultMouthBox(100, 60, W, H);
	const v = manualVisionResult(W, H, box, tooth, lab);
	expect(v.manual).toBe(true);
	expect(v.divisions.confidence).toBe(MANUAL_DIVISION_CONFIDENCE);
	expect(v.divisions.confidence).toBeLessThan(0.45);
	expect(v.roiW).toBe(W);
	expect(v.roiH).toBe(H);
	// Identity ROI -> image mapping.
	const toImage = makeToImage(v.roiTransform);
	const [x, y] = toImage(37, 91);
	expect(x).toBeCloseTo(37, 6);
	expect(y).toBeCloseTo(91, 6);
	// Bite is null so prepareRenderInputs derives it from the outline alpha.
	expect(v.arches.bite).toBeNull();
});

test('SPEC-017 manual lip band rings the mouth box', () => {
	const box = defaultMouthBox(100, 60, W, H);
	const gate = rectGate(box, W, H);
	const band = manualLipBand(gate, W, H);
	let n = 0;
	for (let i = 0; i < band.length; i++) {
		if ((band[i] ?? 0) > 0) {
			n++;
			expect(gate[i]).toBe(0);
		}
	}
	expect(n).toBeGreaterThan(0);
});

describe('SPEC-017 manual guards', () => {
	test('rectGate dimensions match', () => {
		const box = defaultMouthBox(100, 60, W, H);
		expect(rectGate(box, W, H).length).toBe(W * H);
	});
});
