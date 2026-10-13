/**
 * Manual teeth marking (WP-08).
 *
 * SPEC-017: when automatic detection fails or is rejected, the user marks
 * the teeth manually, starting from a single tap on the teeth. Pipeline
 * section 13's failure row specifies the mechanism: one tap on the teeth
 * plus a box around a default mouth-sized square at the tap, then the
 * normal fix tools. The box size is a WP-08 parameter (decision 0063):
 * 0.38 x 0.18 of the image dimensions, centred on the tap — roughly the
 * share of a portrait frame a mouth occupies.
 *
 * The tap grows a teeth-coloured region via the same colour flood fill as
 * tap-to-add (flood.ts), bounded by the mouth box. Divisions fall back to
 * the pipeline section 8 width priors (central 1, lateral 0.75, canine
 * 0.6, premolars 0.5/0.45) at low confidence (0.3), which correctly keeps
 * the Spacing control unavailable per SPEC-039 until the user marks the
 * tooth edges.
 *
 * Pure functions; no DOM, no network.
 */

import { dilateSquare } from '$lib/segment/morph';
import { floodGrow, type LabField } from './flood';
import type { Rect } from '$lib/segment/types';
import type { VisionResult } from '$lib/vision/types';

/** Default mouth box as a fraction of image dims (decision 0063). */
export const DEFAULT_MOUTH_BOX = { w: 0.38, h: 0.18 } as const;

/** Manual outline confidence: honest mid value, SPEC-014. */
export const MANUAL_OUTLINE_CONFIDENCE = 0.5;

/** Manual division confidence: under the 0.45 SPEC-039 threshold by design. */
export const MANUAL_DIVISION_CONFIDENCE = 0.3;

/**
 * Default mouth-sized box centred on the tap, clamped to the image.
 * Imaging-pipeline.md section 13: "a box around a default mouth-sized
 * square at the tap".
 */
export function defaultMouthBox(tapX: number, tapY: number, imgW: number, imgH: number): Rect {
	const bw = Math.round(imgW * DEFAULT_MOUTH_BOX.w);
	const bh = Math.round(imgH * DEFAULT_MOUTH_BOX.h);
	const x = Math.max(0, Math.min(imgW - bw, Math.round(tapX - bw / 2)));
	const y = Math.max(0, Math.min(imgH - bh, Math.round(tapY - bh / 2)));
	return { x, y, width: bw, height: bh };
}

/** Binary gate of a rect (1 inside). */
export function rectGate(rect: Rect, width: number, height: number): Uint8Array {
	const out = new Uint8Array(width * height);
	for (let y = rect.y; y < rect.y + rect.height && y < height; y++) {
		for (let x = rect.x; x < rect.x + rect.width && x < width; x++) {
			out[y * width + x] = 1;
		}
	}
	return out;
}

/**
 * Grow the teeth region from one tap (SPEC-017): colour flood fill
 * bounded by the mouth box.
 */
export function growFromTap(
	lab: LabField,
	width: number,
	height: number,
	tapX: number,
	tapY: number,
	box: Rect
): Uint8Array {
	return floodGrow(lab, width, height, tapX, tapY, rectGate(box, width, height));
}

/**
 * Division x positions from the pipeline section 8 width priors, in ROI
 * coords, ordered left to right. Central incisor meets the dental midline.
 */
export function priorDivisions(mouthW: number, midX: number): number[] {
	const widths = [1, 0.75, 0.6, 0.5, 0.45];
	const total = 2 * widths.reduce((a, b) => a + b, 0);
	const central = mouthW / total;
	const divs: number[] = [];
	let x = midX;
	for (const wfrac of widths) {
		x += central * wfrac;
		divs.push(x);
	}
	x = midX;
	const left: number[] = [];
	for (const wfrac of widths) {
		x -= central * wfrac;
		left.push(x);
	}
	return [...left.reverse(), ...divs];
}

interface LabMean {
	l: number;
	a: number;
	b: number;
}

function meanLabOf(lab: LabField, gate: Uint8Array): LabMean {
	let l = 0;
	let a = 0;
	let b = 0;
	let n = 0;
	for (let i = 0; i < gate.length; i++) {
		if ((gate[i] ?? 0) > 0) {
			l += lab[i * 3] ?? 0;
			a += lab[i * 3 + 1] ?? 0;
			b += lab[i * 3 + 2] ?? 0;
			n++;
		}
	}
	if (n === 0) return { l: 70, a: 0, b: 10 };
	return { l: l / n, a: a / n, b: b / n };
}

/**
 * Fabricate the downstream VisionResult for a manually marked photo so
 * the renderer and review flow consume it unchanged (SPEC-017 recovery
 * must reach the normal adjust flow). ROI == image coords (identity
 * transform: cx = cy = size / 2, roll 0, scale 1 maps (u,v) to (u,v)).
 * The gum curves sit at the mouth-box edges; the bite line is left null
 * so prepareRenderInputs derives it from the outline alpha.
 */
export function manualVisionResult(
	width: number,
	height: number,
	box: Rect,
	teeth: Uint8Array,
	lab: LabField
): VisionResult {
	const boxGate = rectGate(box, width, height);
	const teethMean = meanLabOf(lab, teeth);
	const boxMinusTeeth = new Uint8Array(teeth.length);
	for (let i = 0; i < boxMinusTeeth.length; i++) {
		boxMinusTeeth[i] = (boxGate[i] ?? 0) > 0 && (teeth[i] ?? 0) === 0 ? 1 : 0;
	}
	const cavityMean = meanLabOf(lab, boxMinusTeeth);
	const midX = box.x + box.width / 2;
	const divisions = priorDivisions(box.width, midX);
	const size = Math.max(width, height);
	return {
		gates: [],
		seed: teeth.slice(),
		mOpen: boxGate,
		roiW: width,
		roiH: height,
		roiTransform: { cx: size / 2, cy: size / 2, roll: 0, scale: 1, size },
		analysisW: width,
		analysisH: height,
		arches: {
			arches: 'both',
			bite: null,
			gumUpper: { a: 0, b: 0, c: box.y },
			gumLower: { a: 0, b: 0, c: box.y + box.height },
			midX,
			mouthW: box.width
		},
		divisions: { upper: divisions, lower: divisions, confidence: MANUAL_DIVISION_CONFIDENCE },
		outlineConfidence: MANUAL_OUTLINE_CONFIDENCE,
		needsReview: false,
		reviewReason: null,
		reveal: { stages: [] },
		timings: {},
		stats: {
			meanLab: teethMean,
			gumLab: teethMean,
			cavityLab: cavityMean,
			seedFraction: 0.5
		},
		manual: true
	};
}

/** Lip band for the manual matte: dilate(box) minus box, one ring. */
export function manualLipBand(boxGate: Uint8Array, width: number, height: number): Uint8Array {
	const dilated = dilateSquare(boxGate, width, height, 2);
	const out = new Uint8Array(boxGate.length);
	for (let i = 0; i < out.length; i++) {
		out[i] = (dilated[i] ?? 0) > 0 && (boxGate[i] ?? 0) === 0 ? 1 : 0;
	}
	return out;
}
