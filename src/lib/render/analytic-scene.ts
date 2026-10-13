/**
 * Analytic teeth scene (WP-07 test harness).
 *
 * Builds a fully deterministic synthetic mouth (no photos, no models) as
 * `RenderInputs` for the real WebGL2 renderer: skin, lips, mouth interior,
 * eight upper teeth with gaps, plus the analytic alpha, mouth opening,
 * arch curve and divisions the renderer consumes. Used by the
 * `/dev/render` harness page, the Playwright render specs and the blind
 * review sheet generator.
 *
 * SPEC-030/031/032/033 test support.
 */

import { labToSrgb, srgbToLab, type Lab } from '$lib/shade/color';
import { alphaBiteColumns, measureGaps } from './maps';
import {
	computeBaseLayer,
	estimateNoiseSigma,
	glossDetailThreshold,
	whitenessStats
} from './whiteness';
import type { RenderInputs } from './types';

export const SCENE_W = 640;
export const SCENE_H = 480;
export const SCENE_MIDX = 320;

export interface AnalyticScene {
	inputs: RenderInputs;
	/** Gum-line curve coefficients (for test assertions). */
	gum: { a: number; b: number; c: number };
}

function roundedRect(
	alpha: Float32Array,
	img: Uint8ClampedArray,
	w: number,
	h: number,
	x0: number,
	y0: number,
	x1: number,
	y1: number,
	radius: number,
	toothLab: Lab,
	shadeJitter: number
): void {
	const labToRgb = (l: number, a: number, b: number): [number, number, number] => {
		const c = labToSrgb({ L: l, a, b });
		return [c.r * 255, c.g * 255, c.b * 255];
	};
	for (let y = Math.max(0, Math.floor(y0)); y < Math.min(h, Math.ceil(y1)); y++) {
		for (let x = Math.max(0, Math.floor(x0)); x < Math.min(w, Math.ceil(x1)); x++) {
			const dx = Math.max(x0 - x, 0, x - (x1 - 1));
			const dy = Math.max(y0 - y, 0, y - (y1 - 1));
			const inside =
				dx * dx + dy * dy <= radius * radius || (x >= x0 && x <= x1 - 1 && y >= y0 && y <= y1 - 1);
			if (!inside) continue;
			const vFrac = (y - y0) / Math.max(1, y1 - y0); // 0 at gum, 1 at bite
			const l = toothLab.L - 6 * (1 - vFrac) + shadeJitter * (0.5 - vFrac * 0.3);
			const [r, g, b] = labToRgb(l, toothLab.a, toothLab.b);
			const i = y * w + x;
			img[i * 4] = Math.max(0, Math.min(255, Math.round(r)));
			img[i * 4 + 1] = Math.max(0, Math.min(255, Math.round(g)));
			img[i * 4 + 2] = Math.max(0, Math.min(255, Math.round(b)));
			img[i * 4 + 3] = 255;
			alpha[i] = 1;
		}
	}
}

/** Build the analytic scene. Deterministic: the same inputs every call. */
export function buildAnalyticScene(): AnalyticScene {
	const w = SCENE_W;
	const h = SCENE_H;
	const img = new Uint8ClampedArray(w * h * 4);
	const alpha = new Float32Array(w * h);
	const mOpen = new Uint8Array(w * h);

	// Skin: soft vertical gradient with a warm tone.
	for (let y = 0; y < h; y++) {
		const t = y / h;
		const r = 217 - 18 * t;
		const g = 166 - 20 * t;
		const b = 140 - 18 * t;
		for (let x = 0; x < w; x++) {
			const i = y * w + x;
			img[i * 4] = r;
			img[i * 4 + 1] = g;
			img[i * 4 + 2] = b;
			img[i * 4 + 3] = 255;
		}
	}

	const cx = SCENE_MIDX;
	const cy = 300;
	// Lips: filled ellipse (lip colour), then the mouth opening on top.
	for (let y = 0; y < h; y++) {
		for (let x = 0; x < w; x++) {
			const ex = (x - cx) / 150;
			const ey = (y - cy) / 62;
			if (ex * ex + ey * ey <= 1) {
				const i = y * w + x;
				img[i * 4] = 164;
				img[i * 4 + 1] = 74;
				img[i * 4 + 2] = 82;
				img[i * 4 + 3] = 255;
			}
		}
	}
	// Mouth interior: dark cavity gradient.
	const cavityTop: Lab = { L: 22, a: 20, b: 10 };
	const cavityBot: Lab = { L: 8, a: 8, b: 6 };
	for (let y = 0; y < h; y++) {
		for (let x = 0; x < w; x++) {
			const ex = (x - cx) / 128;
			const ey = (y - (cy + 2)) / 44;
			if (ex * ex + ey * ey <= 1) {
				const t = Math.max(0, Math.min(1, (y - (cy - 42)) / 88));
				const l = cavityTop.L + (cavityBot.L - cavityTop.L) * t;
				const i = y * w + x;
				img[i * 4] = Math.round((l / 100) * 60 + 8);
				img[i * 4 + 1] = Math.round((l / 100) * 30 + 4);
				img[i * 4 + 2] = Math.round((l / 100) * 28 + 4);
				img[i * 4 + 3] = 255;
				mOpen[i] = 1;
			}
		}
	}

	// Eight upper teeth along a gentle gum curve.
	const gum = { a: 0.0011, b: -0.704, c: 380.64 };
	const gumY = (x: number): number => gum.a * x * x + gum.b * x + gum.c;
	const toothLab: Lab = { L: 72, a: 1.5, b: 12 };
	const halfWidths = [19, 17, 16, 14.5, 14.5, 16, 17, 19]; // central pair widest
	const heights = [58, 54, 52, 48, 48, 52, 54, 58];
	const gap = 4;
	const divisions: number[] = [];
	let xCursor = cx - (halfWidths.reduce((s, v) => s + v, 0) * 2 + gap * 7) / 2;
	const starts: number[] = [];
	for (let t = 0; t < 8; t++) {
		const tw = (halfWidths[t] as number) * 2;
		const x0 = xCursor;
		const x1 = xCursor + tw;
		starts.push(x0);
		const gy = gumY((x0 + x1) / 2);
		const jitter = (t % 3) - 1; // -1, 0, 1 shade variation
		roundedRect(alpha, img, w, h, x0, gy, x1, gy + (heights[t] as number), 6, toothLab, jitter * 2);
		xCursor = x1 + gap;
		if (t < 7) divisions.push(x1 + gap / 2);
	}

	const biteY = alphaBiteColumns(alpha, w, h, gumY);
	const gapWidths = measureGaps(
		alpha,
		w,
		h,
		divisions,
		(x) => gumY(x),
		(x) => biteY[Math.max(0, Math.min(w - 1, Math.round(x)))]!
	);

	const baseLab = computeBaseLayer(img, alpha, w, h);
	const stats = whitenessStats(baseLab, alpha, w, h);

	// Gum band above the gum line, inside the mouth opening (SPEC-060
	// test support for the gum tint; soft weights like the product path).
	const gumMask = new Float32Array(w * h);
	const band = 0.06 * 256;
	for (let y = 0; y < h; y++) {
		for (let x = 0; x < w; x++) {
			const i = y * w + x;
			if (!mOpen[i] || alpha[i]! > 0.25) continue;
			const dist = gumY(x) - y;
			if (dist > 0 && dist < band) gumMask[i] = 1;
		}
	}

	const inputs: RenderInputs = {
		source: new ImageData(img, w, h),
		alpha,
		mOpen,
		arches: [{ gum, biteY, isUpper: true, divisions }],
		midX: cx,
		mouthW: 256,
		gumLab: srgbToLab({ r: 164 / 255, g: 74 / 255, b: 82 / 255 }),
		cavityLab: { L: 12, a: 10, b: 6 },
		noiseSigma: estimateNoiseSigma(img, w, h),
		baseLab,
		baseLMean: stats.lMean,
		baseBMean: stats.bMean,
		baseAMean: stats.aMean,
		baseLMax: stats.lMax,
		gapWidths: [gapWidths],
		gumMask,
		glossThreshold: glossDetailThreshold(img, baseLab, alpha, w, h)
	};
	return { inputs, gum };
}
