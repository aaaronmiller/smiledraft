/**
 * Re-derive renderable output from an edited working outline (WP-08).
 *
 * SPEC-020/021/022: every committed edit re-runs the soft matte
 * (imaging-pipeline.md section 6, WP-06's guided-filter implementation)
 * and rebuilds the SegmentResult the renderer consumes, so edits flow
 * through exactly the same downstream path as the automatic outline.
 *
 * Pure functions; no DOM, no network.
 */

import { luminanceFromRgb, softMatte } from '$lib/segment/matte';
import type { Rect, SegmentResult } from '$lib/segment/types';

/**
 * Everything the matte needs besides the edited hard outline. Built once
 * per edit session: the luminance guide from the analysis bitmap, the
 * mouth-opening gate (true M_open from vision when available, otherwise
 * dilate(auto outline) per decision 0062) and the lip falloff band.
 */
export interface MatteContext {
	luminance: Float32Array;
	openMask: Uint8Array;
	lipMask: Uint8Array;
	width: number;
	height: number;
}

/**
 * Build the luminance guide from ImageData bytes (RGBA, 0..255); the alpha
 * channel is dropped because the matte guide needs RGB triplets.
 */
export function matteContextFromRgb(
	rgba: Uint8ClampedArray | Uint8Array,
	width: number,
	height: number,
	openMask: Uint8Array,
	lipMask: Uint8Array
): MatteContext {
	if (rgba.length < width * height * 4) throw new Error('matteContextFromRgb: dimension mismatch');
	const rgb = new Uint8Array(width * height * 3);
	for (let i = 0; i < width * height; i++) {
		rgb[i * 3] = rgba[i * 4] ?? 0;
		rgb[i * 3 + 1] = rgba[i * 4 + 1] ?? 0;
		rgb[i * 3 + 2] = rgba[i * 4 + 2] ?? 0;
	}
	return {
		luminance: luminanceFromRgb(rgb, width, height),
		openMask,
		lipMask,
		width,
		height
	};
}

/** Re-run the soft matte over an edited hard outline (SPEC-020/021). */
export function recomputeAlpha(hard: Uint8Array, ctx: MatteContext): Uint8Array {
	return softMatte(hard, ctx.luminance, ctx.openMask, ctx.lipMask, ctx.width, ctx.height);
}

/** Tight bounding box of a binary outline, null when empty. */
export function hardOutlineBox(hard: Uint8Array, width: number, height: number): Rect | null {
	let x0 = width;
	let y0 = height;
	let x1 = -1;
	let y1 = -1;
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			if ((hard[y * width + x] ?? 0) > 0) {
				if (x < x0) x0 = x;
				if (y < y0) y0 = y;
				if (x > x1) x1 = x;
				if (y > y1) y1 = y;
			}
		}
	}
	if (x1 < 0) return null;
	return { x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 };
}

/** Binary working outline from an automatic 8-bit alpha (threshold 128). */
export function hardFromAlpha(alpha: Uint8Array): Uint8Array {
	const out = new Uint8Array(alpha.length);
	for (let i = 0; i < alpha.length; i++) out[i] = (alpha[i] ?? 0) > 128 ? 1 : 0;
	return out;
}

/**
 * Rebuild the SegmentResult after an edit commit. The outline keeps the
 * automatic result's confidence and provenance fields; only the pixels,
 * box, source and review flag change (the user has just reviewed it).
 */
export function segmentFromEdit(
	original: SegmentResult,
	hard: Uint8Array,
	ctx: MatteContext,
	source: 'edited' | 'manual'
): SegmentResult {
	if (hard.length !== ctx.width * ctx.height)
		throw new Error('segmentFromEdit: dimension mismatch');
	const alpha = recomputeAlpha(hard, ctx);
	return {
		...original,
		alpha,
		width: ctx.width,
		height: ctx.height,
		teethBox: hardOutlineBox(hard, ctx.width, ctx.height),
		source,
		reviewRequired: false
	};
}
