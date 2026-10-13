/**
 * Working-image scales (SPEC-007, imaging-pipeline.md section 1).
 *
 * A photo of up to 48 megapixels must load without failing. The original is
 * never re-encoded (design.md 3.1); analysis and preview work at reduced
 * resolution while the full-resolution upright bitmap is kept for export.
 */

import { IngestError } from './errors.js';

/** Analysis long edge in px (imaging-pipeline.md section 1). */
export const ANALYSIS_EDGE = 1536;
/** Preview long edge ceiling in px (imaging-pipeline.md section 1). */
export const PREVIEW_EDGE_MAX = 2048;
/** Photos smaller than this on the long edge are rejected (pipeline section 1). */
export const MIN_LONG_EDGE = 480;
/**
 * Decode ceiling. SPEC-007 requires 48 MP to work; beyond 64 MP the
 * full-resolution bitmap alone would exceed ~256 MB, so ingest fails
 * cleanly with `image-too-large` instead of crashing the tab.
 */
export const MAX_MEGAPIXELS = 64;

export interface WorkScales {
	/** Long edge of the decoded original in px. */
	longEdge: number;
	/** Megapixels of the decoded original. */
	megapixels: number;
	/** Scale factor for the analysis image (SPEC-007 `workingScale`). */
	analysisScale: number;
	/** Long edge of the analysis image in px. */
	analysisEdge: number;
	/** Scale factor for the preview image. */
	previewScale: number;
	/** Long edge of the preview image in px. */
	previewEdge: number;
}

/**
 * SPEC-007: compute the analysis and preview scales for an upright image.
 * Never upscales: a photo smaller than the target edges keeps scale 1.
 * Throws IngestError for images outside the supported size range.
 */
export function computeWorkScales(
	width: number,
	height: number,
	viewportLongEdge: number,
	devicePixelRatio: number
): WorkScales {
	const longEdge = Math.max(width, height);
	if (longEdge < MIN_LONG_EDGE) {
		throw new IngestError('image-too-small', `${width}x${height}`);
	}
	const megapixels = (width * height) / 1_000_000;
	if (megapixels > MAX_MEGAPIXELS) {
		throw new IngestError('image-too-large', `${megapixels.toFixed(1)} MP`);
	}
	const analysisEdge = Math.min(ANALYSIS_EDGE, longEdge);
	const previewEdge = Math.min(PREVIEW_EDGE_MAX, viewportLongEdge * devicePixelRatio, longEdge);
	return {
		longEdge,
		megapixels,
		analysisScale: analysisEdge / longEdge,
		analysisEdge,
		previewScale: previewEdge / longEdge,
		previewEdge
	};
}

/** Downscale a bitmap to the given long edge, preserving aspect ratio. */
export async function scaleBitmap(
	bitmap: ImageBitmap,
	targetLongEdge: number
): Promise<ImageBitmap> {
	const longEdge = Math.max(bitmap.width, bitmap.height);
	if (targetLongEdge >= longEdge) return bitmap;
	const scale = targetLongEdge / longEdge;
	const width = Math.max(1, Math.round(bitmap.width * scale));
	const height = Math.max(1, Math.round(bitmap.height * scale));
	const canvas =
		typeof OffscreenCanvas !== 'undefined'
			? new OffscreenCanvas(width, height)
			: (() => {
					const c = document.createElement('canvas');
					c.width = width;
					c.height = height;
					return c;
				})();
	const ctx = canvas.getContext('2d');
	if (!ctx || !('drawImage' in ctx)) throw new Error('2d canvas unavailable');
	ctx.imageSmoothingQuality = 'high';
	ctx.drawImage(bitmap, 0, 0, width, height);
	return await createImageBitmap(canvas);
}
