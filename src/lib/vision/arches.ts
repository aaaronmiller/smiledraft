/**
 * Arch split and tooth divisions (WP-05): imaging-pipeline.md sections 7
 * and 8.
 *
 * Section 7: column-scan the seed alpha for teeth runs; a dark gap between
 * two runs is the occlusal gap, contact without a gap is the strongest
 * horizontal luminance edge. The bite curve and gum curves are quadratics
 * fitted with RANSAC; a missing lower run in most columns means one arch.
 * Section 8: rectify each arch into a strip, build the division score
 * D(u) = -P(u) + 0.6 * normalised G(u), take prominent local maxima, and
 * walk outward from the midline with the expected apparent-width priors.
 * SPEC-012 (arch labels), SPEC-013 (divisions), SPEC-014 (division
 * confidence).
 */

import { ARCH, DIVISIONS } from '$lib/config/imaging';
import type { ArchInfo, Curve, DivisionSet } from '$lib/vision/types';

/** Least-squares quadratic fit y = a*x^2 + b*x + c. */
export function fitQuad(points: Array<[number, number]>): Curve | null {
	const n = points.length;
	if (n < 6) return null;
	let sx = 0,
		sx2 = 0,
		sx3 = 0,
		sx4 = 0,
		sy = 0,
		sxy = 0,
		sx2y = 0;
	for (const [x, y] of points) {
		const x2 = x * x;
		sx += x;
		sx2 += x2;
		sx3 += x2 * x;
		sx4 += x2 * x2;
		sy += y;
		sxy += x * y;
		sx2y += x2 * y;
	}
	const rows = [
		[sx4, sx3, sx2, sx2y],
		[sx3, sx2, sx, sxy],
		[sx2, sx, n, sy]
	];
	const at = (m: number[][], r: number, c: number): number => (m[r] as number[])[c] as number;
	const det3 = (m: number[][]): number =>
		at(m, 0, 0) * (at(m, 1, 1) * at(m, 2, 2) - at(m, 1, 2) * at(m, 2, 1)) -
		at(m, 0, 1) * (at(m, 1, 0) * at(m, 2, 2) - at(m, 1, 2) * at(m, 2, 0)) +
		at(m, 0, 2) * (at(m, 1, 0) * at(m, 2, 1) - at(m, 1, 1) * at(m, 2, 0));
	const D = det3(rows.map((r) => r.slice(0, 3)));
	if (Math.abs(D) < 1e-9) return null;
	const rep = (col: number): number[][] =>
		rows.map((r, i) => r.map((v, j) => (j === col ? at(rows, i, 3) : v)));
	return {
		a: det3(rep(0)) / D,
		b: det3(rep(1)) / D,
		c: det3(rep(2)) / D
	};
}

/** RANSAC-style robust fit: fit, drop outliers beyond tol, refit (3 rounds). */
export function robustFit(points: Array<[number, number]>, tol: number): Curve | null {
	let q = fitQuad(points);
	if (!q) return null;
	for (let iter = 0; iter < 3; iter++) {
		const qq: Curve = q;
		const inl = points.filter(([x, y]) => Math.abs(qq.a * x * x + qq.b * x + qq.c - y) < tol);
		if (inl.length < 6) break;
		const q2 = fitQuad(inl);
		if (!q2) break;
		q = q2;
	}
	return q;
}

/** Gaussian smooth a 1D signal. */
export function gaussSmooth(v: Float32Array, sigma: number): Float32Array {
	const r = Math.ceil(sigma * 3);
	const k = new Float32Array(2 * r + 1);
	let s = 0;
	for (let i = -r; i <= r; i++) {
		k[i + r] = Math.exp((-i * i) / (2 * sigma * sigma));
		s += k[i + r] as number;
	}
	for (let i = 0; i < k.length; i++) k[i] = (k[i] as number) / s;
	const out = new Float32Array(v.length);
	for (let i = 0; i < v.length; i++) {
		let acc = 0,
			wsum = 0;
		for (let j = -r; j <= r; j++) {
			const ii = i + j;
			if (ii < 0 || ii >= v.length) continue;
			acc += (v[ii] as number) * (k[j + r] as number);
			wsum += k[j + r] as number;
		}
		out[i] = acc / (wsum || 1);
	}
	return out;
}

export interface ArchResult {
	arch: ArchInfo;
	divisions: DivisionSet;
}

/**
 * Split arches from the seed alpha plus ROI luminance (0..255).
 * midX: facial midline x in ROI coords. lCav: cavity L* threshold.
 * mOpen: binary mouth-opening mask at ROI resolution; bounds the
 * luminance fallback that finds lower arches the seed under-segments.
 * SPEC-012.
 */
export function splitArches(
	alpha: Float32Array,
	lum: Float32Array,
	w: number,
	h: number,
	midX: number,
	mouthW: number,
	lCav: number,
	mOpen: Uint8Array
): ArchResult {
	const gapY: Array<[number, number]> = [];
	const topEdge: Array<[number, number]> = [];
	const botEdge: Array<[number, number]> = [];
	let lowerPresent = 0;
	let cols = 0;

	for (let x = 0; x < w; x++) {
		const runs: Array<[number, number]> = [];
		let inRun = false;
		let rs = 0;
		for (let y = 0; y < h; y++) {
			const v = (alpha[y * w + x] as number) > ARCH.ALPHA_RUN;
			if (v && !inRun) {
				inRun = true;
				rs = y;
			} else if (!v && inRun) {
				inRun = false;
				runs.push([rs, y - 1]);
			}
		}
		if (inRun) runs.push([rs, h - 1]);
		// Mouth opening extent in this column (bounds the luminance search).
		let openTop = -1;
		let openBot = -1;
		for (let y = 0; y < h; y++) {
			if (mOpen[y * w + x]) {
				if (openTop < 0) openTop = y;
				openBot = y;
			}
		}
		if (openTop < 0) continue;
		cols++;
		if (runs.length === 0) continue;
		const first = runs[0] as [number, number];
		const last = runs[runs.length - 1] as [number, number];
		topEdge.push([x, first[0]]);
		botEdge.push([x, last[1]]);
		if (runs.length >= 2) {
			const second = runs[1] as [number, number];
			const gy = (first[1] + second[0]) / 2;
			let dark = 0;
			let cnt = 0;
			for (let y = Math.max(0, first[1] - 2); y <= Math.min(h - 1, second[0] + 2); y++) {
				if ((lum[y * w + x] as number) / 2.55 < lCav + 8) dark++;
				cnt++;
			}
			if (cnt > 0 && dark / cnt > 0.4) {
				gapY.push([x, gy]);
				lowerPresent++;
			} else {
				let bestY = gy;
				let bestG = -1;
				const y0 = Math.floor(first[0] + 0.2 * (first[1] - first[0]));
				const y1 = Math.ceil(first[1] - 0.2 * (first[1] - first[0]));
				for (let y = Math.max(1, y0); y <= Math.min(h - 2, y1); y++) {
					const g = Math.abs((lum[(y + 1) * w + x] as number) - (lum[(y - 1) * w + x] as number));
					if (g > bestG) {
						bestG = g;
						bestY = y;
					}
				}
				gapY.push([x, bestY]);
				lowerPresent++;
			}
		} else {
			// Single run. Two cases:
			// (a) Merged arches: the run is tall and hides a strong
			//     internal luminance edge (the bite line). Split it.
			// (b) Missing lower band: the seed missed darker lower teeth.
			//     Look for a dark valley followed by a distinct bright
			//     bump (ridge with a decline after it, so a mere
			//     brightening toward the lip does not count).
			const re = first[1];
			const runH = first[1] - first[0];
			let splitDone = false;
			if (runH > 0.08 * mouthW) {
				const y0 = Math.ceil(first[0] + 0.2 * runH);
				const y1 = Math.floor(first[1] - 0.2 * runH);
				let edgeY = -1;
				let edgeG = 7;
				for (let y = Math.max(1, y0); y <= Math.min(h - 2, y1); y++) {
					const g = Math.abs((lum[(y + 1) * w + x] as number) - (lum[(y - 1) * w + x] as number));
					if (g > edgeG) {
						edgeG = g;
						edgeY = y;
					}
				}
				if (edgeY > 0) {
					gapY.push([x, edgeY]);
					lowerPresent++;
					splitDone = true;
				}
			}
			if (!splitDone && openBot - re >= 8) {
				let bMax = -1;
				let bMaxV = -Infinity;
				for (let y = re + 1; y <= openBot; y++) {
					const v = (lum[y * w + x] as number) / 2.55;
					if (v > bMaxV) {
						bMaxV = v;
						bMax = y;
					}
				}
				let dMinV = Infinity;
				for (let y = re + 1; y < bMax; y++) {
					const v = (lum[y * w + x] as number) / 2.55;
					if (v < dMinV) dMinV = v;
				}
				let declineV = Infinity;
				for (let y = bMax + 1; y <= openBot; y++) {
					const v = (lum[y * w + x] as number) / 2.55;
					if (v < declineV) declineV = v;
				}
				if (bMax > re + 2 && bMax < openBot - 2 && bMaxV - dMinV > 5 && bMaxV - declineV > 5) {
					let dMin = re + 1;
					for (let y = re + 1; y < bMax; y++) {
						if ((lum[y * w + x] as number) / 2.55 === dMinV) {
							dMin = y;
							break;
						}
					}
					gapY.push([x, dMin]);
					lowerPresent++;
					let lowerBot = openBot;
					for (let y = bMax + 1; y <= openBot; y++) {
						if ((lum[y * w + x] as number) / 2.55 < bMaxV - 5) {
							lowerBot = y;
							break;
						}
					}
					botEdge.push([x, lowerBot]);
				}
			}
		}
	}

	const hasLower = cols > 0 && lowerPresent / cols > ARCH.LOWER_PRESENT_RATIO;
	const tol = ARCH.CURVE_TOL_RATIO * mouthW;
	const bite = gapY.length >= 6 ? robustFit(gapY, tol) : null;
	const gumUpper = topEdge.length >= 6 ? robustFit(topEdge, tol) : null;
	const gumLower = botEdge.length >= 6 ? robustFit(botEdge, tol) : null;

	const arches: ArchInfo['arches'] = hasLower && bite ? 'both' : 'upper';
	const arch: ArchInfo = {
		arches,
		bite: arches === 'both' ? bite : null,
		gumUpper,
		gumLower: arches === 'both' ? gumLower : null,
		midX,
		mouthW
	};

	const divisions = findDivisions(alpha, lum, w, h, arch, midX, mouthW);
	return { arch, divisions };
}

/**
 * Tooth divisions per arch (SPEC-013). For each arch a strip is sampled
 * between gum and bite; D(u) = -(P(u) - smoothed P(u)) + 0.6 * normalised
 * G(u); prominent local maxima are candidates; the walk starts at the
 * midline and goes outward with the expected apparent-width priors.
 */
export function findDivisions(
	alpha: Float32Array,
	lum: Float32Array,
	w: number,
	h: number,
	arch: ArchInfo,
	midX: number,
	mouthW: number
): DivisionSet {
	const result: DivisionSet = { upper: [], lower: [], confidence: 0 };
	let confSum = 0;
	let confN = 0;

	const processArch = (isUpper: boolean): number[] => {
		const gum = isUpper ? arch.gumUpper : arch.gumLower;
		if (!gum) return [];
		const xs: number[] = [];
		const yTop: number[] = [];
		const yBot: number[] = [];
		for (let x = 0; x < w; x += 2) {
			const yg = gum.a * x * x + gum.b * x + gum.c;
			let yb: number;
			let yTopV: number;
			let yBotV: number;
			if (arch.bite) {
				yb = arch.bite.a * x * x + arch.bite.b * x + arch.bite.c;
				yTopV = isUpper ? yg : yb;
				yBotV = isUpper ? yb : yg;
			} else {
				yb = -1;
				for (let y = h - 1; y >= 0; y--) {
					if ((alpha[y * w + x] as number) > ARCH.ALPHA_RUN) {
						yb = y;
						break;
					}
				}
				if (yb < 0) continue;
				yTopV = yg;
				yBotV = yb;
			}
			if (yBotV - yTopV < 8) continue;
			let cov = 0;
			const yA = Math.max(0, Math.floor(yTopV));
			const yB = Math.min(h - 1, Math.ceil(yBotV));
			for (let y = yA; y <= yB; y++) if ((alpha[y * w + x] as number) > 0.3) cov++;
			if (cov / Math.max(1, yB - yA) < 0.4) continue;
			xs.push(x);
			yTop.push(yTopV);
			yBot.push(yBotV);
		}
		if (xs.length < 20) return [];
		const nu = xs.length;
		const P = new Float32Array(nu);
		const G = new Float32Array(nu);
		for (let i = 0; i < nu; i++) {
			const x = xs[i] as number;
			const yA = yTop[i] as number;
			const yB = yBot[i] as number;
			const r0 = yA + 0.2 * (yB - yA);
			const r1 = yA + 0.8 * (yB - yA);
			let sum = 0;
			let cnt = 0;
			for (let y = Math.max(0, Math.floor(r0)); y <= Math.min(h - 1, Math.ceil(r1)); y++) {
				sum += (lum[y * w + x] as number) / 2.55;
				cnt++;
			}
			P[i] = cnt ? sum / cnt : 0;
			if (i > 0 && i < nu - 1) {
				G[i] = Math.abs((P[i + 1] as number) - (P[i - 1] as number)) / 2;
			}
		}
		const Ps = gaussSmooth(P, DIVISIONS.SMOOTH_SIGMA);
		const D = new Float32Array(nu);
		let gMax = 0.001;
		for (let i = 0; i < nu; i++) if ((G[i] as number) > gMax) gMax = G[i] as number;
		for (let i = 0; i < nu; i++) {
			D[i] = -((P[i] as number) - (Ps[i] as number)) + 0.6 * ((G[i] as number) / gMax) * 10;
		}
		const cands: Array<{ i: number; prom: number }> = [];
		for (let i = 2; i < nu - 2; i++) {
			if ((D[i] as number) <= (D[i - 1] as number) || (D[i] as number) < (D[i + 1] as number))
				continue;
			if ((D[i] as number) < (D[i - 2] as number) || (D[i] as number) < (D[i + 2] as number))
				continue;
			let l = i;
			let r = i;
			while (l > 0 && (D[l - 1] as number) <= (D[l] as number)) l--;
			while (r < nu - 1 && (D[r + 1] as number) <= (D[r] as number)) r++;
			const base = Math.max(
				l > 0 ? (D[l - 1] as number) : -1e9,
				r < nu - 1 ? (D[r + 1] as number) : -1e9
			);
			const prom =
				(D[i] as number) - (base === -1e9 ? Math.min(D[l] as number, D[r] as number) : base);
			if (prom > DIVISIONS.PROMINENCE) cands.push({ i, prom });
		}
		if (!cands.length) return [];

		const tolX = DIVISIONS.MIDLINE_TOL_RATIO * mouthW;
		let central = -1;
		let centralProm = -1;
		for (const c of cands) {
			const x = xs[c.i] as number;
			if (Math.abs(x - midX) < tolX && c.prom > centralProm) {
				centralProm = c.prom;
				central = c.i;
			}
		}
		if (central < 0) {
			let bp = -1;
			for (const c of cands) {
				if (c.prom > bp) {
					bp = c.prom;
					central = c.i;
				}
			}
		}
		const centralX = xs[central] as number;
		const divs = [centralX];
		for (const dir of [-1, 1]) {
			let prevX = centralX;
			let prevW = mouthW * 0.09;
			for (const prior of DIVISIONS.WIDTH_PRIORS) {
				const expected = prevW * prior * 2;
				let bestI = -1;
				let bestScore = -1e9;
				for (const c of cands) {
					const x = xs[c.i] as number;
					const d = dir * (x - prevX);
					if (d <= 2 || d > expected * 2.2) continue;
					const score = c.prom - (3 * Math.abs(d - expected)) / (mouthW * 0.02);
					if (score > bestScore) {
						bestScore = score;
						bestI = c.i;
					}
				}
				if (bestI < 0 || bestScore < 0) break;
				const x = xs[bestI] as number;
				divs.push(x);
				prevW = Math.abs(x - prevX) / 2;
				prevX = x;
			}
		}
		divs.sort((a, b) => a - b);
		let conf = 0;
		for (const c of cands) conf += Math.min(1, c.prom / 6);
		conf = cands.length ? conf / cands.length : 0;
		confSum += conf;
		confN++;
		return divs;
	};

	result.upper = processArch(true);
	if (arch.arches === 'both') result.lower = processArch(false);
	result.confidence = confN ? confSum / confN : 0;
	return result;
}
