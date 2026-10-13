/**
 * Render input preparation (WP-07).
 *
 * Builds the renderer's per-photo `RenderInputs` from the ingested photo,
 * the WP-05 vision result and the WP-06 segment result. Everything is
 * resampled into one working space: the levelled mouth ROI at render
 * resolution (mouth width RENDER_MOUTH_PX), so the shaders never see any
 * other coordinate space. Runs once per photo on the CPU; the per-frame
 * cost stays on the GPU (SPEC-202).
 *
 * SPEC-030/031/032/033.
 */

import { makeToImage } from '$lib/vision/roi';
import type { VisionResult } from '$lib/vision/types';
import type { SegmentResult } from '$lib/segment/types';
import type { IngestedPhoto } from '$lib/ingest/types';
import { alphaBiteColumns, measureGaps } from './maps';
import {
	computeBaseLayer,
	estimateNoiseSigma,
	glossDetailThreshold,
	whitenessStats
} from './whiteness';
import type { Lab } from '$lib/shade/color';
import type { RenderArch, RenderCurve, RenderInputs } from './types';

/** Mouth width in the render ROI, px (perf/quality balance, SPEC-202). */
export const RENDER_MOUTH_PX = 768;

/** Thrown when no teeth outline is available for rendering. */
export class NoOutlineError extends Error {
	constructor() {
		super('no-outline');
		this.name = 'NoOutlineError';
	}
}

/** 2D affine transform as [a, b, c, d, e, f]: x' = a*x + c*y + e ... */
export type Affine2D = [number, number, number, number, number, number];

/**
 * Recover a 2D affine from three point probes (same pattern as
 * vision/roi.ts renderAlphaToImage).
 */
export function affineFromProbes(forward: (x: number, y: number) => [number, number]): Affine2D {
	const [x0, y0] = forward(0, 0);
	const [x1, y1] = forward(1, 0);
	const [x2, y2] = forward(0, 1);
	return [x1 - x0, y1 - y0, x2 - x0, y2 - y0, x0, y0];
}

/** Apply an affine to a point. */
export function applyAffine(t: Affine2D, x: number, y: number): [number, number] {
	return [t[0] * x + t[2] * y + t[4], t[1] * x + t[3] * y + t[5]];
}

/** Bilinear sample of an ImageData's RGB at fractional coords. */
function sampleImageBilinear(img: ImageData, x: number, y: number): [number, number, number] {
	const w = img.width;
	const h = img.height;
	const d = img.data;
	const xc = Math.max(0, Math.min(w - 1.001, x));
	const yc = Math.max(0, Math.min(h - 1.001, y));
	const x0 = Math.floor(xc);
	const y0 = Math.floor(yc);
	const fx = xc - x0;
	const fy = yc - y0;
	const x1 = Math.min(w - 1, x0 + 1);
	const y1 = Math.min(h - 1, y0 + 1);
	const p = (xx: number, yy: number, c: number): number => d[(yy * w + xx) * 4 + c]!;
	const r =
		p(x0, y0, 0) * (1 - fx) * (1 - fy) +
		p(x1, y0, 0) * fx * (1 - fy) +
		p(x0, y1, 0) * (1 - fx) * fy +
		p(x1, y1, 0) * fx * fy;
	const g =
		p(x0, y0, 1) * (1 - fx) * (1 - fy) +
		p(x1, y0, 1) * fx * (1 - fy) +
		p(x0, y1, 1) * (1 - fx) * fy +
		p(x1, y1, 1) * fx * fy;
	const b =
		p(x0, y0, 2) * (1 - fx) * (1 - fy) +
		p(x1, y0, 2) * fx * (1 - fy) +
		p(x0, y1, 2) * (1 - fx) * fy +
		p(x1, y1, 2) * fx * fy;
	return [r, g, b];
}

/** Bilinear sample of a float field at fractional coords. */
function sampleFieldBilinear(
	f: ArrayLike<number>,
	w: number,
	h: number,
	x: number,
	y: number
): number {
	const xc = Math.max(0, Math.min(w - 1.001, x));
	const yc = Math.max(0, Math.min(h - 1.001, y));
	const x0 = Math.floor(xc);
	const y0 = Math.floor(yc);
	const fx = xc - x0;
	const fy = yc - y0;
	const x1 = Math.min(w - 1, x0 + 1);
	const y1 = Math.min(h - 1, y0 + 1);
	const v00 = f[y0 * w + x0] as number;
	const v10 = f[y0 * w + x1] as number;
	const v01 = f[y1 * w + x0] as number;
	const v11 = f[y1 * w + x1] as number;
	return v00 * (1 - fx) * (1 - fy) + v10 * fx * (1 - fy) + v01 * (1 - fx) * fy + v11 * fx * fy;
}

/** Read an ImageBitmap into an ImageData (via a 2D canvas). */
export function bitmapToImageData(bitmap: ImageBitmap): ImageData {
	const canvas = document.createElement('canvas');
	canvas.width = bitmap.width;
	canvas.height = bitmap.height;
	const ctx = canvas.getContext('2d', { willReadFrequently: true });
	if (!ctx) throw new Error('2d canvas context unavailable');
	ctx.drawImage(bitmap, 0, 0);
	return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

export interface PreparedRender {
	inputs: RenderInputs;
	/** render-pixel -> preview-pixel affine for compositing back (UI). */
	toPreview: Affine2D;
	/** Render ROI size (square). */
	size: number;
}

/**
 * Gum-region weights (WP-12, SPEC-060, imaging-pipeline.md 10.4): soft 0..1
 * weights for pixels inside the mouth opening that sit next to the gum
 * curve but outside the teeth alpha. The pipeline defines the region from
 * vision's gum candidates; here it is approximated from the arch geometry
 * (gum curve band, 6% of the mouth width) because the candidate mask does
 * not cross the vision worker boundary. One 3x3 blur pass feathers the
 * edge so the tint blends instead of cutting.
 */
export function buildGumMask(
	alpha: Float32Array,
	mOpen: Uint8Array,
	arches: RenderArch[],
	size: number,
	mouthW: number
): Float32Array {
	const mask = new Float32Array(size * size);
	const band = 0.06 * mouthW;
	for (let y = 0; y < size; y++) {
		for (let x = 0; x < size; x++) {
			const i = y * size + x;
			if (!mOpen[i] || alpha[i]! > 0.25) continue;
			for (const arch of arches) {
				const gy = arch.gum.a * x * x + arch.gum.b * x + arch.gum.c;
				// Upper arch: gum tissue sits above the gum line; lower
				// arch mirrors with the gum line at the bottom.
				const dist = arch.isUpper ? gy - y : y - gy;
				if (dist > 0 && dist < band) {
					mask[i] = 1;
					break;
				}
			}
		}
	}
	// Feather with one 3x3 box blur.
	const out = new Float32Array(size * size);
	for (let y = 0; y < size; y++) {
		for (let x = 0; x < size; x++) {
			let acc = 0;
			let n = 0;
			for (let dy = -1; dy <= 1; dy++) {
				for (let dx = -1; dx <= 1; dx++) {
					const xx = Math.max(0, Math.min(size - 1, x + dx));
					const yy = Math.max(0, Math.min(size - 1, y + dy));
					acc += mask[yy * size + xx]!;
					n++;
				}
			}
			out[y * size + x] = acc / n;
		}
	}
	return out;
}

/**
 * Build renderer inputs for one photo. Throws NoOutlineError when the
 * segment result is missing (the adjust screen turns this into a
 * plain-language error with an exit, SPEC-210).
 */
export function prepareRenderInputs(
	photo: IngestedPhoto,
	vision: VisionResult,
	segment: SegmentResult | null
): PreparedRender {
	if (!segment) throw new NoOutlineError();

	const toImage = makeToImage(vision.roiTransform);
	const ax = vision.analysisW / photo.preview.width;
	const ay = vision.analysisH / photo.preview.height;
	// Render scale: vision ROI (mouth ~512 px) -> render ROI (mouth 768 px).
	const k = RENDER_MOUTH_PX / vision.arches.mouthW;
	const size = Math.round(vision.roiW * k);

	// render -> preview affine (for sampling the preview bitmap).
	const toPreview = affineFromProbes((u, v) => {
		const [xa, ya] = toImage(u / k, v / k);
		return [xa / ax, ya / ay];
	});
	// render -> analysis affine (for sampling the segment alpha).
	const toAnalysis = affineFromProbes((u, v) => toImage(u / k, v / k));

	const previewImg = bitmapToImageData(photo.preview);
	const alphaField = new Float32Array(segment.width * segment.height);
	for (let i = 0; i < alphaField.length; i++) alphaField[i] = (segment.alpha[i] as number) / 255;

	const source = new ImageData(size, size);
	const alpha = new Float32Array(size * size);
	const mOpen = new Uint8Array(size * size);
	const sData = source.data;
	for (let v = 0; v < size; v++) {
		for (let u = 0; u < size; u++) {
			const [px, py] = applyAffine(toPreview, u, v);
			const [r, g, b] = sampleImageBilinear(previewImg, px, py);
			const i = v * size + u;
			sData[i * 4] = Math.round(r);
			sData[i * 4 + 1] = Math.round(g);
			sData[i * 4 + 2] = Math.round(b);
			sData[i * 4 + 3] = 255;
			const [xa, ya] = applyAffine(toAnalysis, u, v);
			alpha[i] = sampleFieldBilinear(alphaField, segment.width, segment.height, xa, ya);
			const ur = Math.max(0, Math.min(vision.roiW - 1, Math.round(u / k)));
			const vr = Math.max(0, Math.min(vision.roiH - 1, Math.round(v / k)));
			mOpen[i] = vision.mOpen[vr * vision.roiW + ur] as number;
		}
	}

	// Arches: vision ROI coords -> render coords (pure scale k).
	const scaleCurve = (c: { a: number; b: number; c: number } | null): RenderCurve | null =>
		c ? { a: c.a / k, b: c.b, c: c.c * k } : null;
	const arches: RenderArch[] = [];
	const gapWidths: number[][] = [];
	const midX = vision.arches.midX * k;
	const mouthW = vision.arches.mouthW * k;

	const buildArch = (
		gum: RenderCurve | null,
		bite: { a: number; b: number; c: number } | null,
		isUpper: boolean,
		divisions: number[]
	): void => {
		if (!gum) return;
		const gumY = (x: number): number => gum.a * x * x + gum.b * x + gum.c;
		const biteY =
			bite != null
				? (() => {
						const arr = new Float32Array(size);
						for (let x = 0; x < size; x++) arr[x] = bite.a * x * x + bite.b * x + bite.c;
						return arr;
					})()
				: alphaBiteColumns(alpha, size, size, gumY);
		const divs = divisions.map((d) => d * k);
		arches.push({ gum, biteY, isUpper, divisions: divs });
		gapWidths.push(
			measureGaps(
				alpha,
				size,
				size,
				divs,
				(x) => (isUpper ? gumY(x) : biteY[Math.max(0, Math.min(size - 1, Math.round(x)))]!),
				(x) => (isUpper ? biteY[Math.max(0, Math.min(size - 1, Math.round(x)))]! : gumY(x))
			)
		);
	};
	buildArch(
		scaleCurve(vision.arches.gumUpper),
		vision.arches.bite
			? { a: vision.arches.bite.a / k, b: vision.arches.bite.b, c: vision.arches.bite.c * k }
			: null,
		true,
		vision.divisions.upper
	);
	if (vision.arches.arches === 'both') {
		buildArch(
			scaleCurve(vision.arches.gumLower),
			vision.arches.bite
				? { a: vision.arches.bite.a / k, b: vision.arches.bite.b, c: vision.arches.bite.c * k }
				: null,
			false,
			vision.divisions.lower
		);
	}

	const baseLab = computeBaseLayer(source.data, alpha, size, size);
	const stats = whitenessStats(baseLab, alpha, size, size);
	const noiseSigma = estimateNoiseSigma(source.data, size, size);
	const labOf = (v: { l: number; a: number; b: number }): Lab => ({ L: v.l, a: v.a, b: v.b });

	const inputs: RenderInputs = {
		source,
		alpha,
		mOpen,
		arches,
		midX,
		mouthW,
		gumLab: labOf(vision.stats.gumLab),
		cavityLab: labOf(vision.stats.cavityLab),
		noiseSigma,
		baseLab,
		baseLMean: stats.lMean,
		baseBMean: stats.bMean,
		baseAMean: stats.aMean,
		baseLMax: stats.lMax,
		gapWidths,
		gumMask: buildGumMask(alpha, mOpen, arches, size, mouthW),
		glossThreshold: glossDetailThreshold(source.data, baseLab, alpha, size, size)
	};
	return { inputs, toPreview, size };
}
