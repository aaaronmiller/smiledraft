/**
 * CPU geometry maps (WP-07).
 *
 * Faithful port of the WP-00 spike's proven warp math
 * (`spike/wp-00c:spike/src/pipeline/warp.ts`, ledger outcomes 0017/0018)
 * into the app's renderer, per imaging-pipeline.md section 9. The same
 * construction runs in the geometry shader; these CPU builders produce the
 * textures the shader consumes, and the unit tests pin the proven
 * properties (monotone clamp, gap-jump detection, alpha-derived bite
 * boundary).
 *
 * SPEC-032 (size), SPEC-033 (spacing), SPEC-103 (lip-hidden fraction).
 */

import type { RenderArch } from './types';

/** Gap-insert width at the central division, as a fraction of mouth width (9.2). */
export const GAP_MAX_FRAC = 0.012;

/**
 * Value the inverse map returns for a coordinate inside an inserted gap.
 * Chosen outside any plausible u range; the geometry shader tests for it.
 */
export const GAP_SENTINEL = 1e30;

/** Spacing map texture width in texels (pipeline 9.2). */
export const SPACING_TEXELS = 512;

/**
 * Build the spacing forward map for one arch: neutral u -> warped u,
 * sampled on a 512-texel grid (pipeline 9.2). The map is monotone
 * non-decreasing by construction (closing folds are ironed out, opening
 * inserts upward jumps), so the shader inverts it with a binary search.
 *
 * @param divisions division x positions in ROI coords, any order
 * @param gaps measured gap width per division (same order), ROI px
 * @param midX facial midline x in ROI coords
 * @param mouthW mouth width in ROI px
 * @param g spacing dial value in [-1, 1]
 * @param toothWidthRatios apparent-width ratio per division vs the central
 *   tooth (foreshortening, pipeline 9.2); defaults to 1
 */
export function buildSpacingMap(
	divisions: number[],
	gaps: number[],
	midX: number,
	mouthW: number,
	g: number,
	toothWidthRatios?: number[]
): { map: Float32Array; uMin: number; du: number } {
	const N = SPACING_TEXELS;
	const uMin = -mouthW * 0.75;
	const uMax = mouthW * 0.75;
	const du = (uMax - uMin) / (N - 1);
	const map = new Float32Array(N);

	const divs = divisions
		.map((x, i) => ({
			u: x - midX,
			w: gaps[i] ?? 0,
			ratio: Math.max(0.5, Math.min(1, toothWidthRatios?.[i] ?? 1))
		}))
		.sort((a, b) => a.u - b.u);

	if (g < 0) {
		// Closing: each measured gap shrinks by |g| * width; teeth shift
		// toward the midline by the cumulative closed amount (9.2).
		const c = -g;
		for (let i = 0; i < N; i++) {
			const u = uMin + i * du;
			let closed = 0;
			for (const d of divs) {
				if (Math.abs(d.u) < Math.abs(u) && Math.sign(d.u) === Math.sign(u)) {
					closed += d.w;
				}
			}
			map[i] = u - Math.sign(u) * c * closed;
		}
		// Spike fix (outcome 0018): closing can fold the forward map when the
		// cumulative closure exceeds the grid step, breaking the binary
		// search inversion and collapsing teeth into a blob. Enforce a
		// minimum positive slope so the map stays monotone; folds iron into
		// mild local compression instead of inversion.
		const minStep = du * 0.2;
		for (let i = 1; i < N; i++) {
			const prev = map[i - 1]!;
			const cur = map[i]!;
			if (cur < prev + minStep) map[i] = prev + minStep;
		}
	} else if (g > 0) {
		// Opening: insert g * GAP_MAX at every division, scaled per division
		// by the local apparent tooth width ratio (9.2). The forward map has
		// upward jumps at divisions; inversion detects them (see
		// invertSpacingMap) and reports GAP_SENTINEL inside inserted gaps.
		const gapMax = GAP_MAX_FRAC * mouthW;
		for (let i = 0; i < N; i++) {
			const u = uMin + i * du;
			let inserted = 0;
			for (const d of divs) {
				if (Math.abs(d.u) < Math.abs(u) && Math.sign(d.u) === Math.sign(u)) {
					inserted += g * gapMax * d.ratio;
				}
			}
			map[i] = u + Math.sign(u) * inserted;
		}
	} else {
		for (let i = 0; i < N; i++) map[i] = uMin + i * du;
	}
	return { map, uMin, du };
}

/**
 * Invert a spacing map: warped u -> neutral u, or GAP_SENTINEL inside an
 * inserted gap. CPU mirror of the geometry shader's lookup (the shader does
 * the same 9-iteration binary search over the texture). Used by unit tests
 * and by SPEC-103's hidden-fraction estimate.
 */
export function invertSpacingMap(
	map: Float32Array,
	uMin: number,
	du: number,
	g: number,
	uWarped: number
): number {
	const N = map.length;
	const first = map[0]!;
	const last = map[N - 1]!;
	if (uWarped <= first) return uMin;
	if (uWarped >= last) return uMin + (N - 1) * du;
	let lo = 0;
	let hi = N - 1;
	while (hi - lo > 1) {
		const mid = (lo + hi) >> 1;
		if (map[mid]! <= uWarped) lo = mid;
		else hi = mid;
	}
	const loV = map[lo]!;
	const hiV = map[hi]!;
	const jump = hiV - loV;
	// Inside an inserted gap the forward map jumps over uWarped (9.2).
	if (g > 0 && jump > du * 1.5) return GAP_SENTINEL;
	const t = jump === 0 ? 0 : (uWarped - loV) / jump;
	return uMin + (lo + t) * du;
}

/**
 * Measure gap widths at divisions: dark run (alpha < 0.5) centred on each
 * division, sampled at the arch mid-height (spike port).
 */
export function measureGaps(
	alpha: Float32Array,
	w: number,
	h: number,
	divisions: number[],
	yTop: (x: number) => number,
	yBot: (x: number) => number
): number[] {
	return divisions.map((dx) => {
		const xi = Math.round(dx);
		if (xi < 0 || xi >= w) return 0;
		const yt = Math.max(0, Math.floor(yTop(xi)));
		const yb = Math.min(h - 1, Math.ceil(yBot(xi)));
		const ym = Math.floor((yt + yb) / 2);
		let left = xi;
		let right = xi;
		while (left > 0 && alpha[ym * w + left - 1]! < 0.5) left--;
		while (right < w - 1 && alpha[ym * w + right + 1]! < 0.5) right++;
		return right - left;
	});
}

/**
 * Alpha-derived bite boundary per column (spike fix, outcome 0017).
 *
 * When the vision bite curve is null (single-arch smile), the bite line
 * must come from the teeth alpha, NOT from the ROI height: falling back to
 * the ROI height extends the arch influence region down the chin and makes
 * gap measurement sample below the teeth. Scans down from the gum line and
 * stops at the first sustained alpha gap (the inter-arch space); columns
 * without teeth are filled from neighbours.
 */
export function alphaBiteColumns(
	alpha: Float32Array,
	w: number,
	h: number,
	gumY: (x: number) => number
): Float32Array {
	const colBottom = new Float32Array(w);
	for (let x = 0; x < w; x++) {
		const gy = Math.max(0, Math.floor(gumY(x)));
		let bot = -1;
		let gapRun = 0;
		for (let y = gy; y < h; y++) {
			if (alpha[y * w + x]! > 0.5) {
				bot = y;
				gapRun = 0;
			} else if (++gapRun >= 6) {
				break;
			}
		}
		colBottom[x] = bot;
	}
	// Fill columns without teeth from the nearest column with teeth.
	let lastGood = -1;
	for (let x = 0; x < w; x++) {
		const v = colBottom[x]!;
		if (v >= 0) lastGood = v;
		else if (lastGood >= 0) colBottom[x] = lastGood;
	}
	lastGood = -1;
	for (let x = w - 1; x >= 0; x--) {
		const v = colBottom[x]!;
		if (v >= 0) lastGood = v;
		else if (lastGood >= 0) colBottom[x] = lastGood;
	}
	// Global fallback if no teeth alpha at all.
	let globalBottom = h - 1;
	let found = -1;
	for (let x = 0; x < w; x++) {
		const v = colBottom[x]!;
		if (v >= 0) {
			found = v;
			break;
		}
	}
	if (found >= 0) {
		let mx = 0;
		for (let x = 0; x < w; x++) mx = Math.max(mx, colBottom[x]!);
		globalBottom = mx;
	}
	const out = new Float32Array(w);
	for (let x = 0; x < w; x++) {
		const v = colBottom[x]!;
		out[x] = v >= 0 ? v : globalBottom;
	}
	return out;
}

/**
 * Fraction of warped teeth area hidden behind the lips at a size value
 * (SPEC-103). Forward-maps every tooth pixel through the size scale, then
 * checks the mouth opening at the output position. Returns 0 when there
 * are no teeth pixels or s <= 0.
 */
export function hiddenFractionAtSize(
	alpha: Float32Array,
	mOpen: Uint8Array,
	w: number,
	h: number,
	arches: RenderArch[],
	midX: number,
	s: number
): number {
	if (s <= 0) return 0;
	const scale = 1 + 0.12 * s;
	let teeth = 0;
	let hidden = 0;
	for (let y = 0; y < h; y++) {
		for (let x = 0; x < w; x++) {
			if (alpha[y * w + x]! <= 0.5) continue;
			teeth++;
			for (const arch of arches) {
				const yg = arch.gum.a * x * x + arch.gum.b * x + arch.gum.c;
				const yb = arch.biteY[Math.max(0, Math.min(w - 1, x))]!;
				const inArch = arch.isUpper ? y >= yg - 2 && y <= yb + 2 : y >= yb - 2 && y <= yg + 2;
				if (!inArch) continue;
				const xo = Math.round(midX + (x - midX) * scale);
				const vOut = (arch.isUpper ? y - yg : yg - y) * scale;
				const yo = Math.round(arch.isUpper ? yg + vOut : yg - vOut);
				if (xo < 0 || xo >= w || yo < 0 || yo >= h || mOpen[yo * w + xo] === 0) hidden++;
				break;
			}
		}
	}
	return teeth === 0 ? 0 : hidden / teeth;
}
