/**
 * Mouth ROI (WP-05): imaging-pipeline.md section 3.
 *
 * The analysis image is rotated about the mouth centre by minus roll so
 * the mouth is level, then cropped with ROI_PAD and resampled so W maps
 * to ROI_MOUTH_PX (512). All later analysis runs in this levelled ROI;
 * results are rotated back for rendering via toImage.
 *
 * The affine transform math is factored pure (roiTransform) so the
 * coordinate mapping is unit-testable without a canvas. SPEC-010.
 */

import { ROI } from '$lib/config/imaging';
import { INNER_LIP, OUTER_LIP } from '$lib/vision/landmarks';
import { rasterizePolygon } from '$lib/vision/morph';
import type { Point } from '$lib/vision/types';

export interface RoiTransform {
	/** Map an analysis-image point to ROI coords. */
	toRoi: (x: number, y: number) => [number, number];
	/** Map an ROI point back to analysis-image coords. */
	toImage: (u: number, v: number) => [number, number];
	/** ROI edge length in px (square). */
	size: number;
	/** analysis px -> ROI px scale. */
	scale: number;
	/** Mouth centre in analysis-image px (the transform origin). */
	cx: number;
	cy: number;
	/** Roll in radians that was levelled out. */
	roll: number;
}

/**
 * Pure ROI transform: translate mouth centre to the ROI centre, rotate
 * level by -roll, scale so W maps to ROI_MOUTH_PX. Inverts exactly.
 */
export function roiTransform(cx: number, cy: number, roll: number, mouthW: number): RoiTransform {
	const scale = ROI.MOUTH_PX / mouthW;
	const size = Math.ceil(ROI.MOUTH_PX * (1 + 2 * ROI.PAD));
	const cosN = Math.cos(-roll);
	const sinN = Math.sin(-roll);
	const toRoi = (x: number, y: number): [number, number] => {
		const dx = x - cx;
		const dy = y - cy;
		const rx = dx * cosN - dy * sinN;
		const ry = dx * sinN + dy * cosN;
		return [size / 2 + rx * scale, size / 2 + ry * scale];
	};
	const cosP = Math.cos(roll);
	const sinP = Math.sin(roll);
	const toImage = (u: number, v: number): [number, number] => {
		const rx = (u - size / 2) / scale;
		const ry = (v - size / 2) / scale;
		return [cx + rx * cosP - ry * sinP, cy + rx * sinP + ry * cosP];
	};
	return { toRoi, toImage, size, scale, cx, cy, roll };
}

/** Serializable ROI transform parameters (for later persistence work). */
export interface RoiTransformParams {
	cx: number;
	cy: number;
	roll: number;
	scale: number;
	size: number;
}

/** Rebuild the ROI->image mapping from stored parameters. */
export function makeToImage(
	params: RoiTransformParams
): (u: number, v: number) => [number, number] {
	const { cx, cy, roll, scale, size } = params;
	const cosP = Math.cos(roll);
	const sinP = Math.sin(roll);
	return (u: number, v: number): [number, number] => {
		const rx = (u - size / 2) / scale;
		const ry = (v - size / 2) / scale;
		return [cx + rx * cosP - ry * sinP, cy + rx * sinP + ry * cosP];
	};
}

export interface MouthRoi {
	/** Levelled ROI canvas (mouth width = ROI_MOUTH_PX px). */
	canvas: HTMLCanvasElement;
	imageData: ImageData;
	w: number;
	h: number;
	/** Binary mouth-opening mask in ROI coords (rasterized inner lip ring). */
	mOpen: Uint8Array;
	/** Binary lip band (between outer and inner rings) in ROI coords. */
	mLip: Uint8Array;
	toRoi: (x: number, y: number) => [number, number];
	toImage: (u: number, v: number) => [number, number];
	/** Serializable transform parameters (for later persistence work). */
	transformParams: RoiTransformParams;
	/** Analysis-image size (for mapping the alpha back). */
	analysisW: number;
	analysisH: number;
	/** Mouth width in analysis px (before resampling). */
	mouthW: number;
}

/**
 * Build the mouth ROI from the analysis canvas and face landmarks
 * (analysis-image pixel coordinates, 478 points).
 */
export function buildRoi(analysis: HTMLCanvasElement, landmarks: Point[]): MouthRoi {
	const analysisW = analysis.width;
	const analysisH = analysis.height;
	const p78 = landmarks[78] as Point;
	const p308 = landmarks[308] as Point;
	const mouthW = Math.hypot(p308.x - p78.x, p308.y - p78.y);
	const cx = (p78.x + p308.x) / 2;
	const cy = (p78.y + p308.y) / 2;
	const roll = Math.atan2(p308.y - p78.y, p308.x - p78.x);

	const t = roiTransform(cx, cy, roll, mouthW);
	const canvas = document.createElement('canvas');
	canvas.width = t.size;
	canvas.height = t.size;
	const ctx = canvas.getContext('2d', { willReadFrequently: true });
	if (!ctx) throw new Error('2d canvas context unavailable');
	ctx.imageSmoothingEnabled = true;
	ctx.imageSmoothingQuality = 'high';
	ctx.translate(t.size / 2, t.size / 2);
	ctx.rotate(-roll);
	ctx.scale(t.scale, t.scale);
	ctx.translate(-cx, -cy);
	ctx.drawImage(analysis, 0, 0);

	const imageData = ctx.getImageData(0, 0, t.size, t.size);

	const innerPts = INNER_LIP.map((i) => {
		const [u, v] = t.toRoi((landmarks[i] as Point).x, (landmarks[i] as Point).y);
		return [u, v] as [number, number];
	});
	const outerPts = OUTER_LIP.map((i) => {
		const [u, v] = t.toRoi((landmarks[i] as Point).x, (landmarks[i] as Point).y);
		return [u, v] as [number, number];
	});
	const mOpen = rasterizePolygon(innerPts, t.size, t.size);
	const mOuter = rasterizePolygon(outerPts, t.size, t.size);
	const mLip = new Uint8Array(t.size * t.size);
	for (let i = 0; i < mLip.length; i++) mLip[i] = mOuter[i] && !mOpen[i] ? 1 : 0;

	return {
		canvas,
		imageData,
		w: t.size,
		h: t.size,
		mOpen,
		mLip,
		toRoi: t.toRoi,
		toImage: t.toImage,
		transformParams: { cx, cy, roll, scale: t.scale, size: t.size },
		analysisW,
		analysisH,
		mouthW
	};
}

export interface AlphaRenderTarget {
	w: number;
	h: number;
	toImage: (u: number, v: number) => [number, number];
	analysisW: number;
	analysisH: number;
}

/**
 * Draw a ROI-resolution alpha mask back onto an analysis-sized canvas via
 * the inverse ROI transform (for rendering the outline over the photo).
 */
export function renderAlphaToImage(
	alphaRoi: Float32Array,
	roi: AlphaRenderTarget
): HTMLCanvasElement {
	const aCanvas = document.createElement('canvas');
	aCanvas.width = roi.w;
	aCanvas.height = roi.h;
	const actx = aCanvas.getContext('2d');
	if (!actx) throw new Error('2d canvas context unavailable');
	const aImg = actx.createImageData(roi.w, roi.h);
	for (let i = 0; i < alphaRoi.length; i++) {
		const v = Math.max(0, Math.min(1, alphaRoi[i] as number));
		const b = Math.round(v * 255);
		aImg.data[i * 4] = b;
		aImg.data[i * 4 + 1] = b;
		aImg.data[i * 4 + 2] = b;
		aImg.data[i * 4 + 3] = 255;
	}
	actx.putImageData(aImg, 0, 0);
	const out = document.createElement('canvas');
	out.width = roi.analysisW;
	out.height = roi.analysisH;
	const octx = out.getContext('2d');
	if (!octx) throw new Error('2d canvas context unavailable');
	octx.imageSmoothingEnabled = true;
	// Inverse of the ROI transform: recover the affine from three probes.
	const [x0, y0] = roi.toImage(0, 0);
	const [x1, y1] = roi.toImage(1, 0);
	const [x2, y2] = roi.toImage(0, 1);
	octx.setTransform(x1 - x0, y1 - y0, x2 - x0, y2 - y0, x0, y0);
	octx.drawImage(aCanvas, 0, 0);
	octx.setTransform(1, 0, 0, 1, 0, 0);
	return out;
}
