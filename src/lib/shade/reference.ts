/**
 * Reference-region measurement (WP-13).
 *
 * SPEC-073 (grey card) and SPEC-074 (physical shade tab): the user taps
 * the reference object in the photo; the tap grows a colour-similarity
 * region (WP-08's flood fill, the pipeline section 13 fallback), and the
 * reference colour is the robust mean of the region's central 60%,
 * which avoids edges (and, for a tab, the translucent incisal part;
 * shade-calibration.md 4.2).
 *
 * Pure functions; no DOM, no network.
 */

import { floodGrow, labFieldFromRgb, type LabField } from '../outline/flood';
import { srgbToLab, type Lab } from './color';

/** A measured reference region: its colour and size. */
export interface ReferenceMeasurement {
	/** Robust mean Lab of the central 60% of the region. */
	lab: Lab;
	/** Mean sRGB (0..255) of the central 60%, for calibration math. */
	rgb: { r: number; g: number; b: number };
	/** Number of pixels in the grown region. */
	regionPixels: number;
	/** Number of pixels in the central 60% used for the mean. */
	usedPixels: number;
	/** Binary grown region at working size (for the confirmation overlay). */
	region: Uint8Array;
	/** Working image width/height matching `region`. */
	width: number;
	height: number;
}

export interface ReferenceField {
	field: LabField;
	width: number;
	height: number;
	/** Original sRGB bytes (0..255), row-major RGBA. */
	data: Uint8ClampedArray;
}

/** Build the Lab field for a working image (capped size, see tapReference). */
export function referenceFieldFromImage(image: ImageData): ReferenceField {
	return {
		field: labFieldFromRgb(image.data, image.width, image.height),
		width: image.width,
		height: image.height,
		data: image.data
	};
}

/**
 * Grow the reference region from a tap and measure it (SPEC-073/074).
 *
 * @param ref the working Lab field (capped working size).
 * @param x tap x in working-image pixels.
 * @param y tap y in working-image pixels.
 * @param tolerance optional flood tolerance; adaptive when omitted.
 * @returns the measurement, or null when the tap grows no region.
 */
export function measureReferenceRegion(
	ref: ReferenceField,
	x: number,
	y: number,
	tolerance?: number
): ReferenceMeasurement | null {
	const bound = new Uint8Array(ref.width * ref.height).fill(1);
	const region = floodGrow(ref.field, ref.width, ref.height, x, y, bound, tolerance);
	let count = 0;
	let cx = 0;
	let cy = 0;
	for (let py = 0; py < ref.height; py++) {
		for (let px = 0; px < ref.width; px++) {
			if (region[py * ref.width + px] === 1) {
				count++;
				cx += px;
				cy += py;
			}
		}
	}
	if (count === 0) return null;
	cx /= count;
	cy /= count;

	// Central 60%: the pixels nearest the centroid (avoids edges).
	const dist: Array<{ i: number; d: number }> = [];
	for (let i = 0; i < region.length; i++) {
		if (region[i] === 1) {
			const px = i % ref.width;
			const py = Math.floor(i / ref.width);
			dist.push({ i, d: (px - cx) * (px - cx) + (py - cy) * (py - cy) });
		}
	}
	dist.sort((a, b) => a.d - b.d);
	const keep = Math.max(1, Math.floor(dist.length * 0.6));
	let l = 0;
	let a = 0;
	let b = 0;
	let r = 0;
	let g = 0;
	let bl = 0;
	for (let k = 0; k < keep; k++) {
		const i = dist[k]!.i;
		const lab = srgbToLab({
			r: ref.data[i * 4]! / 255,
			g: ref.data[i * 4 + 1]! / 255,
			b: ref.data[i * 4 + 2]! / 255
		});
		l += lab.L;
		a += lab.a;
		b += lab.b;
		r += ref.data[i * 4]!;
		g += ref.data[i * 4 + 1]!;
		bl += ref.data[i * 4 + 2]!;
	}
	return {
		lab: { L: l / keep, a: a / keep, b: b / keep },
		rgb: { r: r / keep, g: g / keep, b: bl / keep },
		regionPixels: count,
		usedPixels: keep,
		region,
		width: ref.width,
		height: ref.height
	};
}

/**
 * Working-image cap for reference measurement: the flood fill and Lab
 * field are O(n) in pixels, so the tap image is downscaled to at most
 * this long edge before measuring. The colour statistics are unaffected
 * at this size.
 */
export const REFERENCE_WORKING_EDGE = 1024;

/**
 * Downscale an ImageData to the working cap with a box filter,
 * preserving aspect ratio. Pure (no DOM): safe in unit tests and
 * workers. Returns the original when it already fits.
 */
export function toReferenceWorkingSize(image: ImageData): ImageData {
	const longEdge = Math.max(image.width, image.height);
	if (longEdge <= REFERENCE_WORKING_EDGE) return image;
	const scale = REFERENCE_WORKING_EDGE / longEdge;
	const w = Math.max(1, Math.round(image.width * scale));
	const h = Math.max(1, Math.round(image.height * scale));
	const out = new ImageData(w, h);
	const srcW = image.width;
	const srcH = image.height;
	for (let y = 0; y < h; y++) {
		const y0 = Math.floor(y / scale);
		const y1 = Math.min(srcH, Math.ceil((y + 1) / scale));
		for (let x = 0; x < w; x++) {
			const x0 = Math.floor(x / scale);
			const x1 = Math.min(srcW, Math.ceil((x + 1) / scale));
			let r = 0;
			let g = 0;
			let b = 0;
			let n = 0;
			for (let sy = y0; sy < y1; sy++) {
				for (let sx = x0; sx < x1; sx++) {
					const i = (sy * srcW + sx) * 4;
					r += image.data[i]!;
					g += image.data[i + 1]!;
					b += image.data[i + 2]!;
					n++;
				}
			}
			const o = (y * w + x) * 4;
			out.data[o] = r / n;
			out.data[o + 1] = g / n;
			out.data[o + 2] = b / n;
			out.data[o + 3] = 255;
		}
	}
	return out;
}
