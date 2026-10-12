// Sections 7 (Arch Split) and 8 (Tooth Divisions) — simplified but real,
// as supporting machinery for section 9 (inverse warp).
// imaging-pipeline.md sections 7 and 8.

import type { ArchInfo, DivisionSet } from './types';

interface Quad { a: number; b: number; c: number; }

/** Least-squares quadratic fit y = a*x^2 + b*x + c. */
function fitQuad(points: Array<[number, number]>): Quad | null {
  const n = points.length;
  if (n < 6) return null;
  let sx = 0, sx2 = 0, sx3 = 0, sx4 = 0, sy = 0, sxy = 0, sx2y = 0;
  for (const [x, y] of points) {
    const x2 = x * x;
    sx += x; sx2 += x2; sx3 += x2 * x; sx4 += x2 * x2;
    sy += y; sxy += x * y; sx2y += x2 * y;
  }
  // Solve 3x3 normal equations via Cramer.
  const A = [
    [sx4, sx3, sx2, sx2y],
    [sx3, sx2, sx, sxy],
    [sx2, sx, n, sy],
  ];
  const det = (m: number[][]): number =>
    m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) -
    m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) +
    m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
  const D = det(A.map((r) => r.slice(0, 3)));
  if (Math.abs(D) < 1e-9) return null;
  const rep = (col: number) => A.map((r, i) => r.map((v, j) => (j === col ? r[3] : v)));
  return { a: det(rep(0)) / D, b: det(rep(1)) / D, c: det(rep(2)) / D };
}

/** RANSAC-ish: fit, drop outliers beyond tol, refit. */
function robustFit(points: Array<[number, number]>, tol: number): Quad | null {
  let q = fitQuad(points);
  if (!q) return null;
  for (let iter = 0; iter < 3; iter++) {
    const inl = points.filter(([x, y]) => Math.abs(q!.a * x * x + q!.b * x + q!.c - y) < tol);
    if (inl.length < 6) break;
    const q2 = fitQuad(inl);
    if (!q2) break;
    q = q2;
  }
  return q;
}

export interface ArchResult {
  arch: ArchInfo;
  divisions: DivisionSet;
}

/**
 * Split arches and find tooth divisions from the soft alpha + ROI luminance.
 * midX: facial midline x in ROI coords. lCav: cavity L* threshold.
 */
export function splitArches(
  alpha: Float32Array,
  lum: Float32Array, // 0..255 luminance at ROI resolution
  w: number,
  h: number,
  midX: number,
  mouthW: number,
  lCav: number
): ArchResult {
  const t0 = performance.now();
  // Column scan: teeth runs where alpha > 0.5.
  const gapY: Array<[number, number]> = []; // (x, y) of occlusal gap
  const topEdge: Array<[number, number]> = []; // upper gum line
  const botEdge: Array<[number, number]> = []; // lower gum line
  let lowerPresent = 0, cols = 0;
  const colTop = new Float32Array(w).fill(-1);
  const colBot = new Float32Array(w).fill(-1);

  for (let x = 0; x < w; x++) {
    // find runs of alpha > 0.5 in this column
    const runs: Array<[number, number]> = [];
    let inRun = false, rs = 0;
    for (let y = 0; y < h; y++) {
      const v = alpha[y * w + x] > 0.5;
      if (v && !inRun) { inRun = true; rs = y; }
      else if (!v && inRun) { inRun = false; runs.push([rs, y - 1]); }
    }
    if (inRun) runs.push([rs, h - 1]);
    if (runs.length === 0) continue;
    cols++;
    colTop[x] = runs[0][0];
    colBot[x] = runs[runs.length - 1][1];
    topEdge.push([x, runs[0][0]]);
    botEdge.push([x, runs[runs.length - 1][1]]);
    if (runs.length >= 2) {
      // occlusal gap between first two runs; verify darkness
      const gy = (runs[0][1] + runs[1][0]) / 2;
      let dark = 0, cnt = 0;
      for (let y = Math.max(0, runs[0][1] - 2); y <= Math.min(h - 1, runs[1][0] + 2); y++) {
        if (lum[y * w + x] / 2.55 < lCav + 8) dark++;
        cnt++;
      }
      if (cnt > 0 && dark / cnt > 0.4) {
        gapY.push([x, gy]);
        lowerPresent++;
      } else {
        // contact: strongest vertical gradient in middle 60%
        let bestY = gy, bestG = -1;
        const y0 = Math.floor(runs[0][0] + 0.2 * (runs[0][1] - runs[0][0]));
        const y1 = Math.ceil(runs[0][1] - 0.2 * (runs[0][1] - runs[0][0]));
        for (let y = Math.max(1, y0); y <= Math.min(h - 2, y1); y++) {
          const g = Math.abs(lum[(y + 1) * w + x] - lum[(y - 1) * w + x]);
          if (g > bestG) { bestG = g; bestY = y; }
        }
        gapY.push([x, bestY]);
        lowerPresent++;
      }
    }
  }

  const hasLower = cols > 0 && lowerPresent / cols > 0.3;
  const tol = 0.02 * mouthW;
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
    mouthW,
  };

  const divisions = findDivisions(alpha, lum, w, h, arch, lCav, midX, mouthW);
  (divisions as unknown as { _ms?: number })._ms = performance.now() - t0;
  return { arch, divisions };
}

/** Gaussian smooth a 1D signal. */
function gaussSmooth(v: Float32Array, sigma: number): Float32Array {
  const r = Math.ceil(sigma * 3);
  const k = new Float32Array(2 * r + 1);
  let s = 0;
  for (let i = -r; i <= r; i++) { k[i + r] = Math.exp((-i * i) / (2 * sigma * sigma)); s += k[i + r]; }
  for (let i = 0; i < k.length; i++) k[i] /= s;
  const out = new Float32Array(v.length);
  for (let i = 0; i < v.length; i++) {
    let acc = 0, wsum = 0;
    for (let j = -r; j <= r; j++) {
      const ii = i + j;
      if (ii < 0 || ii >= v.length) continue;
      acc += v[ii] * k[j + r]; wsum += k[j + r];
    }
    out[i] = acc / (wsum || 1);
  }
  return out;
}

/**
 * Tooth divisions per arch (spec section 8, simplified greedy with priors).
 * Strip: for each u, mean L* over middle 60% of gum->bite rows.
 */
function findDivisions(
  alpha: Float32Array,
  lum: Float32Array,
  w: number,
  h: number,
  arch: ArchInfo,
  lCav: number,
  midX: number,
  mouthW: number
): DivisionSet {
  const result: DivisionSet = { upper: [], lower: [], confidence: 0 };

  const processArch = (isUpper: boolean): number[] => {
    const gum = isUpper ? arch.gumUpper : arch.gumLower;
    if (!gum) return [];
    // Determine vertical extent per column: gum line to bite line.
    const xs: number[] = [];
    const yTop: number[] = [];
    const yBot: number[] = [];
    for (let x = 0; x < w; x += 2) {
      const yg = gum.a * x * x + gum.b * x + gum.c;
      let yb: number;
      if (arch.bite) {
        yb = arch.bite.a * x * x + arch.bite.b * x + arch.bite.c;
      } else {
        // single arch: bite = bottom edge of alpha column
        yb = -1;
        for (let y = h - 1; y >= 0; y--) {
          if (alpha[y * w + x] > 0.5) { yb = y; break; }
        }
        if (yb < 0) continue;
      }
      const yTopV = isUpper ? yg : (arch.bite ? arch.bite.a * x * x + arch.bite.b * x + arch.bite.c : yg);
      const yBotV = isUpper ? yb : yg;
      if (yBotV - yTopV < 8) continue;
      // require decent alpha coverage in the column
      let cov = 0;
      const yA = Math.max(0, Math.floor(yTopV)), yB = Math.min(h - 1, Math.ceil(yBotV));
      for (let y = yA; y <= yB; y++) if (alpha[y * w + x] > 0.3) cov++;
      if (cov / Math.max(1, yB - yA) < 0.4) continue;
      xs.push(x); yTop.push(yTopV); yBot.push(yBotV);
    }
    if (xs.length < 20) return [];
    const nu = xs.length;
    const P = new Float32Array(nu);
    const G = new Float32Array(nu);
    for (let i = 0; i < nu; i++) {
      const x = xs[i];
      const yA = yTop[i], yB = yBot[i];
      const r0 = yA + 0.2 * (yB - yA), r1 = yA + 0.8 * (yB - yA);
      let sum = 0, cnt = 0;
      for (let y = Math.max(0, Math.floor(r0)); y <= Math.min(h - 1, Math.ceil(r1)); y++) {
        sum += lum[y * w + x] / 2.55; cnt++;
      }
      P[i] = cnt ? sum / cnt : 0;
      // horizontal gradient magnitude
      if (i > 0 && i < nu - 1) {
        G[i] = Math.abs(P[i + 1] - P[i - 1]) / 2;
      }
    }
    const Ps = gaussSmooth(P, 6);
    const D = new Float32Array(nu);
    let gMax = 0.001;
    for (let i = 0; i < nu; i++) if (G[i] > gMax) gMax = G[i];
    for (let i = 0; i < nu; i++) D[i] = -(P[i] - Ps[i]) + 0.6 * (G[i] / gMax) * 10;
    // Local maxima with prominence over DIV_PROM = 1.5 L* units.
    const cands: Array<{ i: number; prom: number }> = [];
    for (let i = 2; i < nu - 2; i++) {
      if (D[i] <= D[i - 1] || D[i] < D[i + 1]) continue;
      if (D[i] < D[i - 2] || D[i] < D[i + 2]) continue;
      // prominence: min drop to higher ground on either side
      let l = i, r = i;
      while (l > 0 && D[l - 1] <= D[l]) l--;
      while (r < nu - 1 && D[r + 1] <= D[r]) r++;
      const base = Math.max(
        l > 0 ? D[l - 1] : -1e9,
        r < nu - 1 ? D[r + 1] : -1e9
      );
      const prom = D[i] - (base === -1e9 ? Math.min(D[l], D[r]) : base);
      if (prom > 1.5) cands.push({ i, prom });
    }
    if (!cands.length) return [];
    // Central division: strongest candidate within 4% of W of the dental midline.
    const midU = midX;
    const tolX = 0.04 * mouthW;
    let central = -1, centralProm = -1;
    for (const c of cands) {
      const x = xs[c.i];
      if (Math.abs(x - midU) < tolX && c.prom > centralProm) {
        centralProm = c.prom;
        central = c.i;
      }
    }
    if (central < 0) {
      // fall back: strongest candidate overall
      let bp = -1;
      for (const c of cands) if (c.prom > bp) { bp = c.prom; central = c.i; }
    }
    const divs = [xs[central]];
    // Expected apparent widths (fraction of central width): lateral .75, canine .6, premolar .5/.45
    const priors = [0.75, 0.6, 0.5, 0.45];
    // Greedy outward on each side.
    for (const dir of [-1, 1]) {
      let prevX = xs[central];
      let prevW = mouthW * 0.09; // rough central half-width guess, refined by priors
      // estimate central width from neighbours
      for (let p = 0; p < priors.length; p++) {
        const expected = prevW * priors[p] * 2;
        let bestI = -1, bestScore = -1e9;
        for (const c of cands) {
          const x = xs[c.i];
          const d = dir * (x - prevX);
          if (d <= 2 || d > expected * 2.2) continue;
          const score = c.prom - 3 * Math.abs(d - expected) / (mouthW * 0.02);
          if (score > bestScore) { bestScore = score; bestI = c.i; }
        }
        if (bestI < 0 || bestScore < 0) break;
        const x = xs[bestI];
        divs.push(x);
        prevW = Math.abs(x - prevX) / 2;
        prevX = x;
      }
    }
    divs.sort((a, b) => a - b);
    // Confidence: mean normalized prominence * prior agreement (simplified: mean prom / 6, capped).
    let conf = 0;
    for (const c of cands) conf += Math.min(1, c.prom / 6);
    conf = cands.length ? conf / cands.length : 0;
    (result as unknown as { _conf?: number })._conf =
      ((result as unknown as { _conf?: number })._conf || 0) + conf;
    return divs;
  };

  result.upper = processArch(true);
  if (arch.arches === 'both') result.lower = processArch(false);
  const n = (result.upper.length ? 1 : 0) + (result.lower.length ? 1 : 0);
  result.confidence = n ? ((result as unknown as { _conf?: number })._conf || 0) / n : 0;
  return result;
}
