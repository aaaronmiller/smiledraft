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

import { makeToImage, type RoiTransformParams } from '$lib/vision/roi';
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

/**
 * Read an ImageBitmap into an ImageData. Uses OffscreenCanvas so it works
 * both on the UI thread and inside workers (WP-10 export worker).
 */
export function bitmapToImageData(bitmap: ImageBitmap): ImageData {
	const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
	const ctx = canvas.getContext('2d', { willReadFrequently: true });
	if (!ctx) throw new Error('2d canvas context unavailable');
	ctx.drawImage(bitmap, 0, 0);
	return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

/**
 * Which bitmap the render inputs are sampled from, and at what scale.
 * The UI path samples the preview bitmap at RENDER_MOUTH_PX; the export
 * path (WP-10) samples the full-resolution upright bitmap at the mouth
 * width in original pixels, so the export renders at original resolution
 * (SPEC-050).
 */
export interface PrepareSource {
	bitmap: ImageBitmap;
	/** Target mouth width in render px. */
	mouthPx: number;
}

/** Mouth width measured in the given bitmap's pixels. */
export function mouthWidthInBitmapPx(vision: VisionResult, bitmapWidth: number): number {
	return (vision.arches.mouthW * bitmapWidth) / vision.analysisW;
}

export interface PreparedRender {
	inputs: RenderInputs;
	/** render-pixel -> source-bitmap-pixel affine for compositing back. */
	toSource: Affine2D;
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
 * Plain-data inputs for {@link prepareRenderInputsCore}. The UI path builds
 * one from (photo, vision, segment); the WP-10 export worker builds one from
 * the transferred ExportVision/ExportSegment. No Bitmaps beyond the single
 * source bitmap, no class instances: everything structured-cloneable.

 */
export interface PrepareCore {
	bitmap: ImageBitmap;
	/** Target mouth width in render px. */
	mouthPx: number;
	analysisW: number;
	analysisH: number;
	roiW: number;
	roiH: number;
	roiTransform: RoiTransformParams;
	/** Mouth-opening region 0/1 at ROI resolution. */
	mOpen: Uint8Array;
	gumUpper: { a: number; b: number; c: number } | null;
	gumLower: { a: number; b: number; c: number } | null;
	bite: { a: number; b: number; c: number } | null;
	/** Facial midline x in ROI coords. */
	midX: number;
	/** Mouth width in ROI coords. */
	mouthW: number;
	archCount: 1 | 2;
	divisionsUpper: number[];
	divisionsLower: number[];
	gumLab: { l: number; a: number; b: number };
	cavityLab: { l: number; a: number; b: number };
	/** Soft teeth alpha 0..255 at segment resolution. */
	segmentAlpha: Uint8Array;
	segmentW: number;
	segmentH: number;
}

/**
 * Build renderer inputs from plain data (shared by the UI path and the
 * WP-10 export worker). Everything is resampled into one working space:
 * the levelled mouth ROI at `mouthPx` mouth width.
 */
export function prepareRenderInputsCore(core: PrepareCore): PreparedRender {
	const {
		bitmap,
		mouthPx,
		analysisW,
		analysisH,
		roiW,
		roiH,
		mOpen: mOpenRoi,
		gumUpper,
		gumLower,
		bite,
		midX: midXRoi,
		mouthW: mouthWRoi,
		archCount,
		divisionsUpper,
		divisionsLower,
		segmentAlpha,
		segmentW,
		segmentH
	} = core;
	const toImage = makeToImage(core.roiTransform);
	const ax = analysisW / bitmap.width;
	const ay = analysisH / bitmap.height;
	// Render scale: vision ROI -> render ROI at the requested mouth width.
	const k = mouthPx / mouthWRoi;
	const size = Math.round(roiW * k);

	// render -> source-bitmap affine (for sampling the source bitmap).
	const toSource = affineFromProbes((u, v) => {
		const [xa, ya] = toImage(u / k, v / k);
		return [xa / ax, ya / ay];
	});
	// render -> analysis affine (for sampling the segment alpha).
	const toAnalysis = affineFromProbes((u, v) => toImage(u / k, v / k));

	const sourceImg = bitmapToImageData(bitmap);
	const alphaField = new Float32Array(segmentW * segmentH);
	for (let i = 0; i < alphaField.length; i++) alphaField[i] = (segmentAlpha[i] as number) / 255;

	const source = new ImageData(size, size);
	const alpha = new Float32Array(size * size);
	const mOpen = new Uint8Array(size * size);
	const sData = source.data;
	for (let v = 0; v < size; v++) {
		for (let u = 0; u < size; u++) {
			const [px, py] = applyAffine(toSource, u, v);
			const [r, g, b] = sampleImageBilinear(sourceImg, px, py);
			const i = v * size + u;
			sData[i * 4] = Math.round(r);
			sData[i * 4 + 1] = Math.round(g);
			sData[i * 4 + 2] = Math.round(b);
			sData[i * 4 + 3] = 255;
			const [xa, ya] = applyAffine(toAnalysis, u, v);
			alpha[i] = sampleFieldBilinear(alphaField, segmentW, segmentH, xa, ya);
			const ur = Math.max(0, Math.min(roiW - 1, Math.round(u / k)));
			const vr = Math.max(0, Math.min(roiH - 1, Math.round(v / k)));
			mOpen[i] = mOpenRoi[vr * roiW + ur] as number;
		}
	}

	// Arches: vision ROI coords -> render coords (pure scale k).
	const scaleCurve = (c: { a: number; b: number; c: number } | null): RenderCurve | null =>
		c ? { a: c.a / k, b: c.b, c: c.c * k } : null;
	const arches: RenderArch[] = [];
	const gapWidths: number[][] = [];
	const midX = midXRoi * k;
	const mouthW = mouthWRoi * k;

	const buildArch = (
		gum: RenderCurve | null,
		biteCurve: { a: number; b: number; c: number } | null,
		isUpper: boolean,
		divisions: number[]
	): void => {
		if (!gum) return;
		const gumY = (x: number): number => gum.a * x * x + gum.b * x + gum.c;
		const biteY =
			biteCurve != null
				? (() => {
						const arr = new Float32Array(size);
						for (let x = 0; x < size; x++)
							arr[x] = biteCurve.a * x * x + biteCurve.b * x + biteCurve.c;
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
		scaleCurve(gumUpper),
		bite ? { a: bite.a / k, b: bite.b, c: bite.c * k } : null,
		true,
		divisionsUpper
	);
	if (archCount === 2) {
		buildArch(
			scaleCurve(gumLower),
			bite ? { a: bite.a / k, b: bite.b, c: bite.c * k } : null,
			false,
			divisionsLower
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
		gumLab: labOf(core.gumLab),
		cavityLab: labOf(core.cavityLab),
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
	return { inputs, toSource, size };
}

/**
 * Build renderer inputs for one photo. Throws NoOutlineError when the
 * segment result is missing (the adjust screen turns this into a
 * plain-language error with an exit, SPEC-210).
 *
 * The optional `source` selects the sampled bitmap and render scale;
 * default is the preview bitmap at RENDER_MOUTH_PX (the UI path).
 */
export function prepareRenderInputs(
	photo: IngestedPhoto,
	vision: VisionResult,
	segment: SegmentResult | null,
	source?: PrepareSource
): PreparedRender {
	if (!segment) throw new NoOutlineError();

	const bitmap = source?.bitmap ?? photo.preview;
	const mouthPx = source?.mouthPx ?? RENDER_MOUTH_PX;
	return prepareRenderInputsCore({
		bitmap,
		mouthPx,
		analysisW: vision.analysisW,
		analysisH: vision.analysisH,
		roiW: vision.roiW,
		roiH: vision.roiH,
		roiTransform: vision.roiTransform,
		mOpen: vision.mOpen,
		gumUpper: vision.arches.gumUpper,
		gumLower: vision.arches.gumLower,
		bite: vision.arches.bite,
		midX: vision.arches.midX,
		mouthW: vision.arches.mouthW,
		archCount: vision.arches.arches === 'both' ? 2 : 1,
		divisionsUpper: vision.divisions.upper,
		divisionsLower: vision.divisions.lower,
		gumLab: vision.stats.gumLab,
		cavityLab: vision.stats.cavityLab,
		segmentAlpha: segment.alpha,
		segmentW: segment.width,
		segmentH: segment.height
	});
}
