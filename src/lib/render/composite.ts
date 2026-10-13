/**
 * Preview compositing (WP-09).
 *
 * Draws the ingested preview with the rendered mouth ROI laid back over
 * it through the renderer's ROI->preview affine. Shared by the adjust
 * screen stage, the variant thumbnails and the variant grid so every
 * surface shows the same composite (SPEC-040/041).
 *
 * The caller owns the target canvas size; the preview is scaled to fill
 * it and the ROI affine is scaled by the same factors.
 */

import type { Affine2D } from './prepare';

/**
 * Composite the rendered ROI over the preview into `target`.
 * `preview` supplies the untouched photo; `roi` is the renderer's
 * ImageData at render resolution.
 */
export function compositeInto(
	target: HTMLCanvasElement,
	preview: ImageBitmap,
	toPreview: Affine2D,
	roi: ImageData
): void {
	const ctx = target.getContext('2d');
	if (!ctx) return;
	const w = target.width;
	const h = target.height;
	ctx.setTransform(1, 0, 0, 1, 0, 0);
	ctx.drawImage(preview, 0, 0, w, h);
	const roiCanvas = document.createElement('canvas');
	roiCanvas.width = roi.width;
	roiCanvas.height = roi.height;
	const rctx = roiCanvas.getContext('2d');
	if (!rctx) return;
	rctx.putImageData(roi, 0, 0);
	const sx = w / preview.width;
	const sy = h / preview.height;
	ctx.setTransform(
		toPreview[0] * sx,
		toPreview[1] * sx,
		toPreview[2] * sy,
		toPreview[3] * sy,
		toPreview[4] * sx,
		toPreview[5] * sy
	);
	ctx.drawImage(roiCanvas, 0, 0);
	ctx.setTransform(1, 0, 0, 1, 0, 0);
}
