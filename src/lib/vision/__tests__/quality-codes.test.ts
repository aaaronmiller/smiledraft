/**
 * SPEC-015: one unit test per QualityCode. Every unusable condition the
 * spec names is detected with the right severity by a pure function, so
 * no model or browser is needed.
 */
// @vitest-environment happy-dom
import { expect, test } from 'vitest';
import { FACE, GATES } from '$lib/config/imaging';
import { faceStageGates } from '$lib/vision/face';
import {
	laplacianVariance,
	medianMouthLightness,
	roiStageGates,
	saturatedFraction
} from '$lib/vision/gates';
import { teethNotVisible } from '$lib/vision/seed';
import type { QualityGate } from '$lib/vision/types';
import { makeFace, makeGeometry } from './helpers';

const codes = (gates: QualityGate[]): string[] => gates.map((g) => `${g.code}:${g.severity}`);

test('SPEC-015 NO_FACE blocks when no face is detected', () => {
	const gates = faceStageGates([], null, 500);
	expect(gates).toEqual([{ code: 'NO_FACE', severity: 'block' }]);
});

test('SPEC-015 MULTIPLE_FACES warns when a second large face is present', () => {
	const big = makeFace({ boxArea: 0.2 });
	const second = makeFace({ cx: 0.8, boxArea: 0.06 }); // 30% of largest
	const gates = faceStageGates([big, second], makeGeometry(), 500);
	expect(codes(gates)).toContain('MULTIPLE_FACES:warn');
	expect(gates.every((g) => g.severity !== 'block')).toBe(true);
});

test('SPEC-015 MULTIPLE_FACES stays silent for a small background face', () => {
	const big = makeFace({ boxArea: 0.2 });
	const small = makeFace({ cx: 0.8, boxArea: 0.03 }); // 15% of largest
	const gates = faceStageGates([big, small], makeGeometry(), 500);
	expect(codes(gates)).not.toContain('MULTIPLE_FACES:warn');
});

test('SPEC-015 MOUTH_CLOSED blocks when the inner ring area is under 0.04 W^2', () => {
	const w = 200;
	const closed = makeGeometry({ mouthW: w, innerArea: 0.03 * w * w });
	expect(codes(faceStageGates([makeFace()], closed, 500))).toContain('MOUTH_CLOSED:block');
	const open = makeGeometry({ mouthW: w, innerArea: 0.05 * w * w });
	expect(codes(faceStageGates([makeFace()], open, 500))).not.toContain('MOUTH_CLOSED:block');
});

test('SPEC-015 TEETH_NOT_VISIBLE blocks when the seed covers under 3% of the opening', () => {
	expect(teethNotVisible(0.02)).toBe(true);
	expect(teethNotVisible(GATES.SEED_FRACTION_MIN)).toBe(false);
	expect(teethNotVisible(0.2)).toBe(false);
});

test('SPEC-015 HEAD_TURNED warns past 15 deg and blocks past 25 deg', () => {
	const warn = makeGeometry({ yawDeg: 20 });
	expect(codes(faceStageGates([makeFace()], warn, 500))).toContain('HEAD_TURNED:warn');
	const block = makeGeometry({ yawDeg: 30 });
	expect(codes(faceStageGates([makeFace()], block, 500))).toContain('HEAD_TURNED:block');
	const pitchBlock = makeGeometry({ pitchDeg: -28 });
	expect(codes(faceStageGates([makeFace()], pitchBlock, 500))).toContain('HEAD_TURNED:block');
	const straight = makeGeometry({ yawDeg: 10, pitchDeg: -8 });
	expect(codes(faceStageGates([makeFace()], straight, 500)).join(' ')).not.toContain('HEAD_TURNED');
});

test('SPEC-015 HEAD_TURNED thresholds match the pipeline document', () => {
	expect(FACE.HEAD_TURN_WARN_DEG).toBe(15);
	expect(FACE.HEAD_TURN_BLOCK_DEG).toBe(25);
});

test('SPEC-015 TOO_DARK warns when median mouth lightness is under 25', () => {
	const w = 16;
	const h = 16;
	const dark = new Float32Array(w * h).fill(20 * 2.55);
	const mOpen = new Uint8Array(w * h).fill(1);
	expect(medianMouthLightness(dark, mOpen)).toBeLessThan(25);
	const gates = roiStageGates({ lum: dark, rgba: new Uint8ClampedArray(w * h * 4), mOpen, w, h });
	expect(codes(gates)).toContain('TOO_DARK:warn');
	const bright = new Float32Array(w * h).fill(60 * 2.55);
	const gates2 = roiStageGates({
		lum: bright,
		rgba: new Uint8ClampedArray(w * h * 4),
		mOpen,
		w,
		h
	});
	expect(codes(gates2)).not.toContain('TOO_DARK:warn');
});

test('SPEC-015 TOO_BRIGHT warns when over 8% of ROI pixels saturate a channel', () => {
	const w = 10;
	const h = 10;
	const rgba = new Uint8ClampedArray(w * h * 4);
	for (let i = 0; i < 10; i++) rgba[i * 4] = 255; // 10% saturated
	expect(saturatedFraction(rgba)).toBeGreaterThan(0.08);
	const lum = new Float32Array(w * h).fill(200);
	const mOpen = new Uint8Array(w * h).fill(1);
	const gates = roiStageGates({ lum, rgba, mOpen, w, h });
	expect(codes(gates)).toContain('TOO_BRIGHT:warn');
	const clean = new Uint8ClampedArray(w * h * 4).fill(200);
	const gates2 = roiStageGates({ lum, rgba: clean, mOpen, w, h });
	expect(codes(gates2)).not.toContain('TOO_BRIGHT:warn');
});

test('SPEC-015 TOO_BLURRY warns when Laplacian variance is under BLUR_MIN', () => {
	const w = 32;
	const h = 32;
	const flat = new Float32Array(w * h).fill(128);
	const mOpen = new Uint8Array(w * h).fill(1);
	expect(laplacianVariance(flat, mOpen, w, h)).toBeLessThan(GATES.BLUR_MIN);
	const gates = roiStageGates({
		lum: flat,
		rgba: new Uint8ClampedArray(w * h * 4),
		mOpen,
		w,
		h
	});
	expect(codes(gates)).toContain('TOO_BLURRY:warn');
	// High-frequency texture: variance far above the bar. A deterministic
	// pseudo-random field defeats the stride-2 Laplacian sampling.
	const noisy = new Float32Array(w * h);
	let state = 12345;
	for (let i = 0; i < w * h; i++) {
		state = (state * 1103515245 + 12345) & 0x7fffffff;
		noisy[i] = 60 + (state % 140);
	}
	expect(laplacianVariance(noisy, mOpen, w, h)).toBeGreaterThan(GATES.BLUR_MIN);
	const gates2 = roiStageGates({
		lum: noisy,
		rgba: new Uint8ClampedArray(w * h * 4),
		mOpen,
		w,
		h
	});
	expect(codes(gates2)).not.toContain('TOO_BLURRY:warn');
});

test('SPEC-015 MOUTH_TOO_SMALL blocks under 80 px and warns under 120 px', () => {
	expect(codes(faceStageGates([makeFace()], makeGeometry(), 70))).toContain(
		'MOUTH_TOO_SMALL:block'
	);
	expect(codes(faceStageGates([makeFace()], makeGeometry(), 100))).toContain(
		'MOUTH_TOO_SMALL:warn'
	);
	const fine = codes(faceStageGates([makeFace()], makeGeometry(), 130)).join(' ');
	expect(fine).not.toContain('MOUTH_TOO_SMALL');
});

test('SPEC-015 warn gates never block the pipeline', () => {
	const gates = faceStageGates(
		[makeFace({ boxArea: 0.2 }), makeFace({ cx: 0.8, boxArea: 0.06 })],
		makeGeometry({ yawDeg: 18 }),
		100
	);
	expect(gates.length).toBeGreaterThan(0);
	expect(gates.every((g) => g.severity === 'warn')).toBe(true);
});
