/**
 * Colour seed (WP-05): imaging-pipeline.md section 4.
 *
 * The zero-click first guess at the teeth: per-pixel "toothness" from
 * CIELAB (teeth are lighter and less red than gums, tongue and lips),
 * minus cavity and gum candidates, cleaned with morphology and component
 * filtering. Also the source of the automatic SAM prompts (WP-06) and of
 * the TEETH_NOT_VISIBLE gate. SPEC-010, SPEC-015.
 */

import { GATES, ROI, SEED } from '$lib/config/imaging';
import { imageDataToLab, mad, otsu, percentile, sigmoid } from '$lib/vision/lab';
import { close, connectedComponents, dilate, fillSmallHoles, open } from '$lib/vision/morph';

export interface SeedResult {
	/** Binary seed mask (0/1) at ROI resolution. */
	seed: Uint8Array;
	/** Toothness map 0..1. */
	t: Float32Array;
	/** Gum candidate mask (a* above A_GUM). */
	gum: Uint8Array;
	/** Cavity candidate mask (L* below L_CAV). */
	cavity: Uint8Array;
	meanLab: { l: number; a: number; b: number };
	gumLab: { l: number; a: number; b: number };
	cavityLab: { l: number; a: number; b: number };
	/** Fraction of the mouth opening covered by the seed. */
	seedFraction: number;
	stats: Record<string, number>;
}

/**
 * Compute the colour seed inside the mouth opening.
 * Pure on typed arrays: unit-testable without a canvas or the model.
 */
export function colourSeed(
	roi: ImageData,
	mOpen: Uint8Array,
	mLip: Uint8Array,
	w: number,
	h: number
): SeedResult {
	const { L, A, B, C } = imageDataToLab(roi);
	const n = w * h;

	const idx: number[] = [];
	for (let i = 0; i < n; i++) if (mOpen[i]) idx.push(i);
	const mOpenArea = idx.length;
	const lIn = new Float32Array(mOpenArea);
	const aIn = new Float32Array(mOpenArea);
	const cIn = new Float32Array(mOpenArea);
	for (let k = 0; k < mOpenArea; k++) {
		const i = idx[k] as number;
		lIn[k] = L[i] as number;
		aIn[k] = A[i] as number;
		cIn[k] = C[i] as number;
	}

	const L_CAV = Math.min(percentile(lIn, 15), SEED.L_CAV_CAP);
	const medA = percentile(aIn, 50);
	const A_GUM = Math.max(SEED.A_GUM_MIN, medA + mad(aIn, medA));
	const L_T = otsu(lIn);
	const A_T = A_GUM - SEED.A_GUM_MARGIN;
	const C_T = percentile(cIn, 70) + SEED.C_CHROMA_MARGIN;

	const mOpenAreaSqrt = Math.sqrt(Math.max(1, mOpenArea));
	const ringDilate = Math.max(1, Math.round(ROI.RING_DILATE_RATIO * mOpenAreaSqrt));
	const mOpenD = dilate(mOpen, w, h, ringDilate);
	const t = new Float32Array(n);
	for (let i = 0; i < n; i++) {
		if (!mOpenD[i]) continue;
		t[i] =
			sigmoid(SEED.K_L * ((L[i] as number) - L_T)) *
			sigmoid(SEED.K_A * (A_T - (A[i] as number))) *
			sigmoid(SEED.K_C * (C_T - (C[i] as number)));
	}

	const cavity = new Uint8Array(n);
	const gum = new Uint8Array(n);
	for (let i = 0; i < n; i++) {
		if (!mOpenD[i]) continue;
		if ((L[i] as number) < L_CAV) cavity[i] = 1;
		if ((A[i] as number) > A_GUM) gum[i] = 1;
	}

	let seed = new Uint8Array(n);
	for (let i = 0; i < n; i++) {
		if (mOpenD[i] && (t[i] as number) > SEED.T_SEED && !cavity[i] && !gum[i]) seed[i] = 1;
	}
	seed = open(seed, w, h, SEED.OPEN_RADIUS);
	seed = close(seed, w, h, SEED.CLOSE_RADIUS);
	seed = fillSmallHoles(seed, w, h, Math.floor(SEED.HOLE_FILL_RATIO * n));

	const comps = connectedComponents(seed, w, h);
	let x0 = w,
		x1 = 0;
	for (let i = 0; i < n; i++) {
		if (!mOpen[i]) continue;
		const x = i % w;
		if (x < x0) x0 = x;
		if (x > x1) x1 = x;
	}
	const mw = x1 - x0 || 1;
	const margin = ((1 - SEED.CENTRAL_WIDTH_RATIO) / 2) * mw;
	const centralX0 = x0 + margin;
	const centralX1 = x1 - margin;
	const minArea = SEED.MIN_COMPONENT_RATIO * mOpenArea;
	const kept = new Uint8Array(n);
	for (const c of comps) {
		if (c.area < minArea) continue;
		if (c.maxX < centralX0 || c.minX > centralX1) continue;
		for (const p of c.pixels) kept[p] = 1;
	}
	seed = kept;

	let sL = 0,
		sA = 0,
		sB = 0,
		sN = 0;
	let gL = 0,
		gA = 0,
		gB = 0,
		gN = 0;
	let cL = 0,
		cA = 0,
		cB = 0,
		cN = 0;
	let tHigh = 0;
	for (let i = 0; i < n; i++) {
		if (seed[i]) {
			sL += L[i] as number;
			sA += A[i] as number;
			sB += B[i] as number;
			sN++;
			if ((t[i] as number) > 0.8) tHigh++;
		}
		if (gum[i] && mOpen[i]) {
			gL += L[i] as number;
			gA += A[i] as number;
			gB += B[i] as number;
			gN++;
		}
		if (cavity[i] && mOpen[i]) {
			cL += L[i] as number;
			cA += A[i] as number;
			cB += B[i] as number;
			cN++;
		}
	}

	return {
		seed,
		t,
		gum,
		cavity,
		meanLab: sN ? { l: sL / sN, a: sA / sN, b: sB / sN } : { l: 70, a: 0, b: 8 },
		gumLab: gN ? { l: gL / gN, a: gA / gN, b: gB / gN } : { l: 45, a: 25, b: 15 },
		cavityLab: cN ? { l: cL / cN, a: cA / cN, b: cB / cN } : { l: 15, a: 5, b: 5 },
		seedFraction: mOpenArea ? sN / mOpenArea : 0,
		stats: {
			L_CAV,
			A_GUM,
			L_T,
			A_T,
			C_T,
			seedPx: sN,
			tHighFraction: sN ? tHigh / sN : 0,
			mOpenArea
		}
	};
}

/** TEETH_NOT_VISIBLE gate predicate (SPEC-015): seed under 3% of the opening. */
export function teethNotVisible(seedFraction: number): boolean {
	return seedFraction < GATES.SEED_FRACTION_MIN;
}
