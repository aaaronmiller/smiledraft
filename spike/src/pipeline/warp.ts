// Section 9: Geometry — Inverse Warp for Size and Spacing (imaging-pipeline.md).
// Renders size (s) and spacing (g) variants by inverse mapping per arch.

import type { ArchInfo, DivisionSet, Lab } from './types';
import { labToSrgb } from './lab';

export interface WarpParams {
  s: number; // size in [-1, 1]
  g: number; // spacing in [-1, 1]
}

const GAP_MAX_FRac = 0.012; // of mouth width, at the central division

/** Bilinear sample of an ImageData. Returns [r,g,b,a] 0..255. */
function sampleBilinear(img: ImageData, x: number, y: number): [number, number, number, number] {
  const w = img.width, h = img.height;
  const d = img.data;
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const fx = x - x0, fy = y - y0;
  const x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1);
  const xc = Math.max(0, Math.min(w - 1, x0)), yc = Math.max(0, Math.min(h - 1, y0));
  const p = (xx: number, yy: number, c: number) => d[(yy * w + xx) * 4 + c];
  const out: [number, number, number, number] = [0, 0, 0, 0];
  for (let c = 0; c < 4; c++) {
    const v00 = p(xc, yc, c), v10 = p(x1, yc, c), v01 = p(xc, y1, c), v11 = p(x1, y1, c);
    out[c] = v00 * (1 - fx) * (1 - fy) + v10 * fx * (1 - fy) + v01 * (1 - fx) * fy + v11 * fx * fy;
  }
  return out;
}

/** Bilinear sample of a Float32Array field. */
function sampleField(f: Float32Array, w: number, h: number, x: number, y: number): number {
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const fx = x - x0, fy = y - y0;
  const xc = Math.max(0, Math.min(w - 1, x0)), yc = Math.max(0, Math.min(h - 1, y0));
  const x1 = Math.min(w - 1, xc + 1), y1 = Math.min(h - 1, yc + 1);
  const v00 = f[yc * w + xc], v10 = f[yc * w + x1], v01 = f[y1 * w + xc], v11 = f[y1 * w + x1];
  return v00 * (1 - fx) * (1 - fy) + v10 * fx * (1 - fy) + v01 * (1 - fx) * fy + v11 * fx * fy;
}

/** Measure gap widths at divisions: dark run (alpha<0.5) centred on each division. */
function measureGaps(
  alpha: Float32Array,
  w: number, h: number,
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
    let left = xi, right = xi;
    while (left > 0 && alpha[ym * w + left - 1] < 0.5) left--;
    while (right < w - 1 && alpha[ym * w + right + 1] < 0.5) right++;
    return right - left;
  });
}

interface SpacingMap {
  /** Forward map F: neutral u -> warped u, sampled on a grid. */
  grid: Float32Array; // warped positions
  uMin: number;
  du: number;
  /** Invert: warped u -> neutral u, or NaN if inside an inserted gap. */
  invert(uWarped: number): number;
}

/**
 * Build the spacing forward map for one arch.
 * divisions: x positions in ROI coords. midX: midline x. mouthW: mouth width px.
 * g in [-1, 1]. Closing: gaps shrink by |g|*width. Opening: insert g*GAP_MAX per division.
 */
function buildSpacingMap(
  divisions: number[],
  gaps: number[],
  midX: number,
  mouthW: number,
  g: number
): SpacingMap {
  const N = 1024;
  const uMin = -mouthW * 0.75;
  const uMax = mouthW * 0.75;
  const du = (uMax - uMin) / (N - 1);
  const grid = new Float32Array(N);

  // Division info in u coords, sorted.
  const divs = divisions.map((x, i) => ({ u: x - midX, w: gaps[i] || 0 }))
    .sort((a, b) => a.u - b.u);

  if (g < 0) {
    // Closing: displacement toward midline = c * cumulative gap width from midline.
    const c = -g;
    for (let i = 0; i < N; i++) {
      const u = uMin + i * du;
      let closed = 0;
      for (const d of divs) {
        if (Math.abs(d.u) < Math.abs(u) && Math.sign(d.u) === Math.sign(u)) {
          closed += d.w;
        }
      }
      grid[i] = u - Math.sign(u) * c * closed;
    }
  } else if (g > 0) {
    // Opening: insert g * GAP_MAX at each division (scaled by local width ratio).
    // Forward map has jumps at divisions.
    const gapMax = GAP_MAX_FRac * mouthW;
    for (let i = 0; i < N; i++) {
      const u = uMin + i * du;
      let inserted = 0;
      for (const d of divs) {
        if (Math.abs(d.u) < Math.abs(u) && Math.sign(d.u) === Math.sign(u)) {
          inserted += gapMax;
        }
      }
      grid[i] = u + Math.sign(u) * g * inserted;
    }
  } else {
    for (let i = 0; i < N; i++) grid[i] = uMin + i * du;
  }

  const invert = (uWarped: number): number => {
    // Binary search on the monotone grid.
    if (uWarped <= grid[0]) return uMin;
    if (uWarped >= grid[N - 1]) return uMax;
    let lo = 0, hi = N - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (grid[mid] <= uWarped) lo = mid;
      else hi = mid;
    }
    // Check for inserted gap: if grid jumps over uWarped between lo and hi.
    const jump = grid[hi] - grid[lo];
    if (g > 0 && jump > du * 1.5) {
      // Inside an inserted gap -> sentinel.
      return NaN;
    }
    const t = (uWarped - grid[lo]) / (jump || 1);
    return uMin + (lo + t) * du;
  };

  // SPEC-033: closing (g<0) can fold the forward map when the cumulative gap
  // closure exceeds the grid step (c*gapW > du), which breaks the binary
  // search inversion and collapses teeth into a blob. Enforce a minimum
  // positive slope so the map stays monotone; folds are ironed into mild
  // local compression instead of inversion. (Opening jumps are upward, so
  // this is a no-op for g>0; identity for g=0.)
  for (let i = 1; i < N; i++) {
    const minStep = du * 0.2;
    if (grid[i] < grid[i - 1] + minStep) grid[i] = grid[i - 1] + minStep;
  }

  return { grid, uMin, du, invert };
}

/** Simple deterministic PRNG for grain. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface WarpInputs {
  roiImage: ImageData;
  alpha: Float32Array;
  mOpen: Uint8Array;
  arch: ArchInfo;
  divisions: DivisionSet;
  gumLab: Lab;
  cavityLab: Lab;
  noiseSigma: number;
}

/**
 * Render the warped ROI for size s and spacing g.
 * Returns a new ImageData at ROI resolution.
 */
export function renderWarp(inp: WarpInputs, params: WarpParams): ImageData {
  const { roiImage, alpha, mOpen, arch, divisions, gumLab, cavityLab, noiseSigma } = inp;
  const w = roiImage.width, h = roiImage.height;
  const out = new ImageData(w, h);
  out.data.set(roiImage.data);

  const { s, g } = params;
  if (s === 0 && g === 0) return out; // neutral short-circuit (SPEC-030)

  const scale = 1 + 0.12 * s;
  const scaleW = scale, scaleL = scale;
  const rand = mulberry32(12345);

  // SPEC-032/033: when arch.bite is null (single-arch smile), the bite line
  // must come from the teeth alpha, NOT from the ROI height. Falling back to
  // h extends the arch influence region to the ROI bottom (stripes down the
  // chin on spacing-open) and makes measureGaps sample below the teeth
  // (huge gaps -> folding map -> collapse on spacing-close). Precompute the
  // bottom edge of the UPPER teeth alpha per column: scan down from the gum
  // line and stop at the first sustained alpha gap (the inter-arch space),
  // so lower teeth (if present in alpha but undetected as an arch) are not
  // pulled into the upper arch's warp. Columns without teeth are filled from
  // neighbours.
  const colBottom = new Int16Array(w);
  const gumTopY = arch.gumUpper
    ? Math.max(0, Math.floor(Math.min(
        arch.gumUpper.a * 0 + arch.gumUpper.b * 0 + arch.gumUpper.c,
        arch.gumUpper.a * w * w + arch.gumUpper.b * w + arch.gumUpper.c)))
    : 0;
  for (let x = 0; x < w; x++) {
    const gy = arch.gumUpper
      ? Math.max(0, Math.floor(arch.gumUpper.a * x * x + arch.gumUpper.b * x + arch.gumUpper.c))
      : gumTopY;
    let bot = -1, gapRun = 0;
    for (let y = gy; y < h; y++) {
      if (alpha[y * w + x] > 0.5) { bot = y; gapRun = 0; }
      else if (++gapRun >= 6) break; // inter-arch gap: stop
    }
    colBottom[x] = bot;
  }
  // Fill columns without teeth from the nearest column with teeth.
  let lastGood = -1;
  for (let x = 0; x < w; x++) {
    if (colBottom[x] >= 0) lastGood = colBottom[x];
    else if (lastGood >= 0) colBottom[x] = lastGood;
  }
  lastGood = -1;
  for (let x = w - 1; x >= 0; x--) {
    if (colBottom[x] >= 0) lastGood = colBottom[x];
    else if (lastGood >= 0) colBottom[x] = lastGood;
  }
  // Global fallback if no teeth alpha at all.
  let globalBottom = h - 1;
  {
    let found = -1;
    for (let x = 0; x < w; x++) if (colBottom[x] >= 0) { found = colBottom[x]; break; }
    if (found >= 0) {
      let mx = 0;
      for (let x = 0; x < w; x++) mx = Math.max(mx, colBottom[x]);
      globalBottom = mx;
    }
  }
  const alphaBiteY = (x: number): number => {
    const xi = Math.max(0, Math.min(w - 1, Math.round(x)));
    const b = colBottom[xi];
    return b >= 0 ? b : globalBottom;
  };

  // Process each arch.
  const archList: Array<{
    gumY: (x: number) => number;
    biteY: (x: number) => number;
    isUpper: boolean;
    divs: number[];
  }> = [];

  if (arch.gumUpper) {
    const gum = arch.gumUpper;
    const bite = arch.bite;
    archList.push({
      gumY: (x) => gum.a * x * x + gum.b * x + gum.c,
      // When bite is null (single arch), use the alpha-derived teeth bottom
      // instead of the ROI height (see colBottom above).
      biteY: (x) => bite ? bite.a * x * x + bite.b * x + bite.c : alphaBiteY(x),
      isUpper: true,
      divs: divisions.upper,
    });
  }
  if (arch.arches === 'both' && arch.gumLower) {
    const gum = arch.gumLower;
    const bite = arch.bite!;
    archList.push({
      gumY: (x) => gum.a * x * x + gum.b * x + gum.c,
      biteY: (x) => bite.a * x * x + bite.b * x + bite.c,
      isUpper: false,
      divs: divisions.lower,
    });
  }

  // Precompute spacing maps and gap widths per arch.
  const maps = archList.map((a) => {
    const gaps = measureGaps(alpha, w, h,
      a.divs,
      (x) => a.isUpper ? a.gumY(x) : a.biteY(x),
      (x) => a.isUpper ? a.biteY(x) : a.gumY(x));
    return buildSpacingMap(a.divs, gaps, arch.midX, arch.mouthW, g);
  });

  const xMin = Math.max(0, Math.floor(arch.midX - arch.mouthW * 0.8));
  const xMax = Math.min(w - 1, Math.ceil(arch.midX + arch.mouthW * 0.8));

  // Fill colour cache: vertical blend gum->cavity.
  const fillCache: Array<[number, number, number]> = [];
  for (let i = 0; i <= 64; i++) {
    const t = i / 64;
    const L = gumLab.l + (cavityLab.l - gumLab.l) * t;
    const A = gumLab.a + (cavityLab.a - gumLab.a) * t;
    const B = gumLab.b + (cavityLab.b - gumLab.b) * t;
    fillCache.push(labToSrgb(L, A, B));
  }

  const outData = out.data;
  const srcData = roiImage.data;

  for (let ai = 0; ai < archList.length; ai++) {
    const a = archList[ai];
    const sm = maps[ai];
    for (let x = xMin; x <= xMax; x++) {
      const yg = a.gumY(x);
      const yb = a.biteY(x);
      // Influence region: gum->bite expanded for growth.
      const pad = Math.abs(scale - 1) * arch.mouthW * 0.5 + 4;
      const yA = a.isUpper ? Math.floor(yg - pad * 0.3) : Math.floor(yb - pad);
      const yB = a.isUpper ? Math.ceil(yb + pad) : Math.ceil(yg + pad * 0.3);
      for (let y = Math.max(0, yA); y <= Math.min(h - 1, yB); y++) {
        const idx = y * w + x;
        // (u_out, v_out) in arch space.
        const uOut = x - arch.midX;
        const vOut = a.isUpper ? y - yg : yg - y;
        // Size: divide by scale.
        const u1 = uOut / scaleW;
        const v1 = vOut / scaleL;
        // Spacing: invert the forward map.
        const uSrc = sm.invert(u1);
        const inGap = Number.isNaN(uSrc);
        const xSrc = arch.midX + (inGap ? u1 : uSrc);
        const ySrc = a.isUpper ? yg + v1 : yg - v1;

        let r: number, gg: number, b: number, outA: number;
        const mOpenV = mOpen[idx] ? 1 : 0;
        if (inGap && mOpenV > 0) {
          // Inserted gap: embrasure shading (cavity colour, triangular toward bite).
          // SPEC 9.4: never draw outside the mouth opening.
          const vFrac = Math.max(0, Math.min(1, v1 / Math.max(1, Math.abs(yb - yg))));
          // triangular: wider/darker toward bite edge
          const shade = 0.35 + 0.65 * vFrac;
          const fc = fillCache[Math.min(64, Math.floor(vFrac * 64))];
          const taper = 1 - 0.4 * (1 - vFrac);
          r = fc[0] * taper * shade + 20 * (1 - shade);
          gg = fc[1] * taper * shade + 12 * (1 - shade);
          b = fc[2] * taper * shade + 12 * (1 - shade);
          outA = 1;
        } else if (inGap) {
          // Inserted gap outside the mouth opening: keep original pixel.
          r = srcData[idx * 4]; gg = srcData[idx * 4 + 1]; b = srcData[idx * 4 + 2];
          outA = 1;
        } else {
          const [sr, sg2, sb, sa] = sampleBilinear(roiImage, xSrc, ySrc);
          const srcA = sampleField(alpha, w, h, xSrc, ySrc);
          void sa;
          outA = Math.max(0, Math.min(1, srcA)) * mOpenV;
          if (outA >= 0.5) {
            r = sr; gg = sg2; b = sb;
          } else {
            // Revealed area? (was teeth, now not covered, inside mouth opening)
            const origA = alpha[idx];
            if (mOpenV > 0 && origA > 0.5) {
              // SPEC-032: the source pixel is outside the teeth alpha but
              // inside the mouth — it already contains real mouth interior
              // (gum, shadow, buccal corridor). Sample it directly instead of
              // synthesising a fill: synthesising a flat gum->cavity blend
              // paints visible brown/pink splotches (the size-minus artefact).
              // The alpha gate above already prevents lip/skin smear into
              // teeth; here the output is background, so sampling is correct.
              r = sr; gg = sg2; b = sb;
              outA = 1;
            } else {
              // Outside teeth influence: keep original pixel.
              r = srcData[idx * 4]; gg = srcData[idx * 4 + 1]; b = srcData[idx * 4 + 2];
              outA = 1;
            }
          }
        }
        // Grain on synthesised pixels.
        if (inGap || (outA >= 0.5 && mOpen[idx] && alpha[idx] <= 0.5)) {
          const n1 = (rand() + rand() + rand() - 1.5) * 2 * noiseSigma;
          r += n1; gg += n1; b += n1;
        }
        outData[idx * 4] = Math.max(0, Math.min(255, Math.round(r)));
        outData[idx * 4 + 1] = Math.max(0, Math.min(255, Math.round(gg)));
        outData[idx * 4 + 2] = Math.max(0, Math.min(255, Math.round(b)));
        outData[idx * 4 + 3] = 255;
      }
    }
  }

  // 2px feather where fill meets existing pixels (single pass).
  const feathered = new Uint8ClampedArray(outData);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      // Heuristic: pixel differs a lot from original -> synthesised; blend at boundaries.
      const dr = Math.abs(outData[idx * 4] - srcData[idx * 4]);
      const dg = Math.abs(outData[idx * 4 + 1] - srcData[idx * 4 + 1]);
      const db = Math.abs(outData[idx * 4 + 2] - srcData[idx * 4 + 2]);
      if (dr + dg + db > 30) {
        let nOrig = 0;
        for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) {
          const j = (y + dy) * w + (x + dx);
          const ddr = Math.abs(outData[j * 4] - srcData[j * 4]);
          const ddg = Math.abs(outData[j * 4 + 1] - srcData[j * 4 + 1]);
          const ddb = Math.abs(outData[j * 4 + 2] - srcData[j * 4 + 2]);
          if (ddr + ddg + ddb <= 30) nOrig++;
        }
        if (nOrig > 0) {
          for (let c = 0; c < 3; c++) {
            feathered[idx * 4 + c] = Math.round(
              (outData[idx * 4 + c] * (4 - nOrig) + srcData[idx * 4 + c] * nOrig) / 4
            );
          }
        }
      }
    }
  }
  out.data.set(feathered);
  return out;
}
