// Binary morphology on Uint8Array masks (0/1). Small-radius ops for the spike.

/** Box erode with square structuring element of radius r. */
export function erode(mask: Uint8Array, w: number, h: number, r: number): Uint8Array {
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let ok = 1;
      for (let dy = -r; dy <= r && ok; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= h) { ok = 0; break; }
        for (let dx = -r; dx <= r; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= w || !mask[yy * w + xx]) { ok = 0; break; }
        }
      }
      out[y * w + x] = ok;
    }
  }
  return out;
}

/** Box dilate with square structuring element of radius r. */
export function dilate(mask: Uint8Array, w: number, h: number, r: number): Uint8Array {
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!mask[y * w + x]) continue;
      for (let dy = -r; dy <= r; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= h) continue;
        for (let dx = -r; dx <= r; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= w) continue;
          out[yy * w + xx] = 1;
        }
      }
    }
  }
  return out;
}

export function open(mask: Uint8Array, w: number, h: number, r: number): Uint8Array {
  return dilate(erode(mask, w, h, r), w, h, r);
}

export function close(mask: Uint8Array, w: number, h: number, r: number): Uint8Array {
  return erode(dilate(mask, w, h, r), w, h, r);
}

/** Fill holes smaller than maxArea px (flood fill from border on the background). */
export function fillSmallHoles(mask: Uint8Array, w: number, h: number, maxArea: number): Uint8Array {
  // background connected to border
  const bg = new Uint8Array(w * h);
  const stack: number[] = [];
  for (let x = 0; x < w; x++) {
    if (!mask[x]) { bg[x] = 1; stack.push(x); }
    const b = (h - 1) * w + x;
    if (!mask[b]) { bg[b] = 1; stack.push(b); }
  }
  for (let y = 0; y < h; y++) {
    const l = y * w;
    if (!mask[l]) { bg[l] = 1; stack.push(l); }
    const rI = y * w + w - 1;
    if (!mask[rI]) { bg[rI] = 1; stack.push(rI); }
  }
  while (stack.length) {
    const i = stack.pop()!;
    const x = i % w;
    const y = (i / w) | 0;
    const nb = [
      x > 0 ? i - 1 : -1,
      x < w - 1 ? i + 1 : -1,
      y > 0 ? i - w : -1,
      y < h - 1 ? i + w : -1,
    ];
    for (const j of nb) {
      if (j >= 0 && !mask[j] && !bg[j]) { bg[j] = 1; stack.push(j); }
    }
  }
  // holes = not mask and not border-connected background; fill only small ones
  const out = Uint8Array.from(mask);
  const seen = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    if (mask[i] || bg[i] || seen[i]) continue;
    // flood this hole component
    const comp: number[] = [i];
    seen[i] = 1;
    for (let k = 0; k < comp.length; k++) {
      const c = comp[k];
      const x = c % w;
      const y = (c / w) | 0;
      const nb = [
        x > 0 ? c - 1 : -1,
        x < w - 1 ? c + 1 : -1,
        y > 0 ? c - w : -1,
        y < h - 1 ? c + w : -1,
      ];
      for (const j of nb) {
        if (j >= 0 && !mask[j] && !bg[j] && !seen[j]) { seen[j] = 1; comp.push(j); }
      }
    }
    if (comp.length <= maxArea) {
      for (const c of comp) out[c] = 1;
    }
  }
  return out;
}

export interface Component {
  pixels: number[];
  area: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

/** 4-connected components of a binary mask. */
export function connectedComponents(mask: Uint8Array, w: number, h: number): Component[] {
  const seen = new Uint8Array(w * h);
  const comps: Component[] = [];
  for (let i = 0; i < w * h; i++) {
    if (!mask[i] || seen[i]) continue;
    const pixels: number[] = [i];
    seen[i] = 1;
    let minX = w, maxX = 0, minY = h, maxY = 0;
    for (let k = 0; k < pixels.length; k++) {
      const c = pixels[k];
      const x = c % w;
      const y = (c / w) | 0;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      const nb = [
        x > 0 ? c - 1 : -1,
        x < w - 1 ? c + 1 : -1,
        y > 0 ? c - w : -1,
        y < h - 1 ? c + w : -1,
      ];
      for (const j of nb) {
        if (j >= 0 && mask[j] && !seen[j]) { seen[j] = 1; pixels.push(j); }
      }
    }
    comps.push({ pixels, area: pixels.length, minX, maxX, minY, maxY });
  }
  return comps;
}

/** Convex hull area of a set of points (Andrew monotone chain). Points as [x,y]. */
export function convexHullArea(points: Array<[number, number]>): number {
  if (points.length < 3) return 0;
  const pts = points.slice().sort((p, q) => (p[0] === q[0] ? p[1] - q[1] : p[0] - q[0]));
  const cross = (o: [number, number], a: [number, number], b: [number, number]) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: Array<[number, number]> = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper: Array<[number, number]> = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  const hull = lower.concat(upper);
  let area = 0;
  for (let i = 0; i < hull.length; i++) {
    const [x1, y1] = hull[i];
    const [x2, y2] = hull[(i + 1) % hull.length];
    area += x1 * y2 - x2 * y1;
  }
  return Math.abs(area) / 2;
}

/** Rasterise a polygon (scanline fill) into a Uint8 mask at given size. Points in same coords. */
export function rasterizePolygon(
  points: Array<[number, number]>,
  w: number,
  h: number
): Uint8Array {
  const mask = new Uint8Array(w * h);
  if (points.length < 3) return mask;
  let minY = h, maxY = 0;
  for (const [, y] of points) {
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  minY = Math.max(0, Math.floor(minY));
  maxY = Math.min(h - 1, Math.ceil(maxY));
  const n = points.length;
  for (let y = minY; y <= maxY; y++) {
    const xs: number[] = [];
    for (let i = 0; i < n; i++) {
      const [x1, y1] = points[i];
      const [x2, y2] = points[(i + 1) % n];
      if ((y1 <= y && y2 > y) || (y2 <= y && y1 > y)) {
        xs.push(x1 + ((y - y1) / (y2 - y1)) * (x2 - x1));
      }
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const x0 = Math.max(0, Math.ceil(xs[k]));
      const x1 = Math.min(w - 1, Math.floor(xs[k + 1]));
      for (let x = x0; x <= x1; x++) mask[y * w + x] = 1;
    }
  }
  return mask;
}
