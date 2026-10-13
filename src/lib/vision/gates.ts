/**
 * ROI-stage quality gates (WP-05): imaging-pipeline.md section 2.
 *
 * TOO_DARK, TOO_BRIGHT and TOO_BLURRY are evaluated on the levelled mouth
 * ROI after the face-stage gates pass. All three are warnings: the
 * pipeline proceeds and records the notice. Pure functions, so each gate
 * is unit-testable. SPEC-015.
 */

import { GATES } from '$lib/config/imaging';
import { percentile } from '$lib/vision/lab';
import type { QualityGate } from '$lib/vision/types';

export interface RoiGateInputs {
	/** ROI luminance 0..255 at ROI resolution. */
	lum: Float32Array;
	/** ROI RGBA bytes (for the 255-saturation check). */
	rgba: Uint8ClampedArray;
	/** Binary mouth-opening mask at ROI resolution. */
	mOpen: Uint8Array;
	w: number;
	h: number;
}

/** Median L* (0..100) inside the mouth opening. */
export function medianMouthLightness(lum: Float32Array, mOpen: Uint8Array): number {
	const vals: number[] = [];
	for (let i = 0; i < lum.length; i++) {
		if (mOpen[i]) vals.push((lum[i] as number) / 2.55);
	}
	if (vals.length === 0) return 0;
	return percentile(Float32Array.from(vals), 50);
}

/**
 * Fraction of ROI pixels saturated at 255 in any channel.
 * The spec's "8% of ROI pixels" is measured over the whole ROI.
 */
export function saturatedFraction(rgba: Uint8ClampedArray): number {
	const n = rgba.length / 4;
	let sat = 0;
	for (let i = 0; i < n; i++) {
		if (rgba[i * 4] === 255 || rgba[i * 4 + 1] === 255 || rgba[i * 4 + 2] === 255) sat++;
	}
	return n ? sat / n : 0;
}

/**
 * Variance of the Laplacian of ROI luminance inside the mouth opening,
 * sampled every 2 px for speed (pipeline section 2, BLUR_MIN = 60 at
 * 1536 px analysis scale).
 */
export function laplacianVariance(
	lum: Float32Array,
	mOpen: Uint8Array,
	w: number,
	h: number
): number {
	let sum = 0;
	let sq = 0;
	let count = 0;
	for (let y = 2; y < h - 2; y += 2) {
		for (let x = 2; x < w - 2; x += 2) {
			const i = y * w + x;
			if (!mOpen[i]) continue;
			const lap =
				4 * (lum[i] as number) -
				(lum[i - 1] as number) -
				(lum[i + 1] as number) -
				(lum[i - w] as number) -
				(lum[i + w] as number);
			sum += lap;
			sq += lap * lap;
			count++;
		}
	}
	if (count < 2) return Number.POSITIVE_INFINITY;
	return (sq - (sum * sum) / count) / count;
}

/** Evaluate the three ROI quality gates (SPEC-015). */
export function roiStageGates(inputs: RoiGateInputs): QualityGate[] {
	const gates: QualityGate[] = [];
	if (medianMouthLightness(inputs.lum, inputs.mOpen) < GATES.TOO_DARK_L) {
		gates.push({ code: 'TOO_DARK', severity: 'warn' });
	}
	if (saturatedFraction(inputs.rgba) > GATES.TOO_BRIGHT_RATIO) {
		gates.push({ code: 'TOO_BRIGHT', severity: 'warn' });
	}
	if (laplacianVariance(inputs.lum, inputs.mOpen, inputs.w, inputs.h) < GATES.BLUR_MIN) {
		gates.push({ code: 'TOO_BLURRY', severity: 'warn' });
	}
	return gates;
}
