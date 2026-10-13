/**
 * Soft matte (WP-06, SPEC-011), imaging-pipeline.md section 6.
 *
 * 1. Guided filter (He, Sun and Tang) with the analysis luminance as guide,
 *    radius GF_R = 0.006 x width, epsilon 1e-3, applied to the fused hard
 *    outline. This anti-aliases the edge (no stair-stepping at 100% zoom)
 *    while snapping it to real luminance edges.
 * 2. Clamp: alpha forced to 0 outside M_open dilated by 1 texel; inside M_lip
 *    the alpha is multiplied by a ~2 texel falloff so lips are never tinted.
 *    (The falloff is implemented as a 2-texel box blur of the lip mask; the
 *    blur ramp approximates the spec's 2-texel falloff without a distance
 *    transform.)
 * 3. Returned as 8-bit alpha at analysis resolution; upsampling to preview
 *    and export resolution happens on the GPU later in the pipeline.
 *
 * Pure functions; no DOM, no network.
 */

export const GUIDED_RADIUS_FRACTION = 0.006;
export const GUIDED_EPSILON = 1e-3;

/** Separable box blur with clamped edges, radius in whole texels. */
export function boxBlur(
	src: Float32Array,
	width: number,
	height: number,
	radius: number
): Float32Array {
	if (src.length !== width * height) throw new Error('boxBlur: dimension mismatch');
	const r = Math.max(0, Math.round(radius));
	if (r === 0) return src.slice();
	const tmp = new Float32Array(src.length);
	const out = new Float32Array(src.length);
	// Horizontal pass.
	for (let y = 0; y < height; y++) {
		const row = y * width;
		let acc = 0;
		for (let x = -r; x <= r; x++) acc += src[row + clamp(x, 0, width - 1)] ?? 0;
		for (let x = 0; x < width; x++) {
			tmp[row + x] = acc / (2 * r + 1);
			acc +=
				(src[row + clamp(x + r + 1, 0, width - 1)] ?? 0) -
				(src[row + clamp(x - r, 0, width - 1)] ?? 0);
		}
	}
	// Vertical pass.
	for (let x = 0; x < width; x++) {
		let acc = 0;
		for (let y = -r; y <= r; y++) acc += tmp[clamp(y, 0, height - 1) * width + x] ?? 0;
		for (let y = 0; y < height; y++) {
			out[y * width + x] = acc / (2 * r + 1);
			acc +=
				(tmp[clamp(y + r + 1, 0, height - 1) * width + x] ?? 0) -
				(tmp[clamp(y - r, 0, height - 1) * width + x] ?? 0);
		}
	}
	return out;
}

function clamp(v: number, lo: number, hi: number): number {
	return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Guided filter of p with guide I (both float32, same dimensions).
 * Returns the filtered q in [0, 1]-ish range.
 */
export function guidedFilter(
	guide: Float32Array,
	p: Float32Array,
	width: number,
	height: number,
	radius: number,
	epsilon: number
): Float32Array {
	const n = width * height;
	if (guide.length !== n || p.length !== n) throw new Error('guidedFilter: dimension mismatch');
	const meanI = boxBlur(guide, width, height, radius);
	const meanP = boxBlur(p, width, height, radius);
	const i2 = new Float32Array(n);
	const ip = new Float32Array(n);
	for (let i = 0; i < n; i++) {
		i2[i] = (guide[i] ?? 0) * (guide[i] ?? 0);
		ip[i] = (guide[i] ?? 0) * (p[i] ?? 0);
	}
	const corrI = boxBlur(i2, width, height, radius);
	const corrIp = boxBlur(ip, width, height, radius);
	const a = new Float32Array(n);
	const b = new Float32Array(n);
	for (let i = 0; i < n; i++) {
		const varI = (corrI[i] ?? 0) - (meanI[i] ?? 0) * (meanI[i] ?? 0);
		const covIp = (corrIp[i] ?? 0) - (meanI[i] ?? 0) * (meanP[i] ?? 0);
		a[i] = covIp / (varI + epsilon);
		b[i] = (meanP[i] ?? 0) - (a[i] ?? 0) * (meanI[i] ?? 0);
	}
	const meanA = boxBlur(a, width, height, radius);
	const meanB = boxBlur(b, width, height, radius);
	const q = new Float32Array(n);
	for (let i = 0; i < n; i++) q[i] = (meanA[i] ?? 0) * (guide[i] ?? 0) + (meanB[i] ?? 0);
	return q;
}

/**
 * Build the 8-bit soft alpha from the fused hard outline.
 *
 * @param hard      fused binary outline (0/1) at analysis resolution
 * @param luminance analysis luminance in [0, 1] (the guided-filter guide)
 * @param openMask  M_open binary (0/1)
 * @param lipMask   M_lip binary (0/1)
 */
export function softMatte(
	hard: Uint8Array,
	luminance: Float32Array,
	openMask: Uint8Array,
	lipMask: Uint8Array,
	width: number,
	height: number
): Uint8Array {
	const n = width * height;
	if (
		hard.length !== n ||
		luminance.length !== n ||
		openMask.length !== n ||
		lipMask.length !== n
	) {
		throw new Error('softMatte: dimension mismatch');
	}
	const radius = Math.max(1, Math.round(GUIDED_RADIUS_FRACTION * width));
	const p = new Float32Array(n);
	for (let i = 0; i < n; i++) p[i] = (hard[i] ?? 0) > 0 ? 1 : 0;
	const q = guidedFilter(luminance, p, width, height, radius, GUIDED_EPSILON);

	// Lip falloff: ~2 texel ramp at the lip boundary so lips are never tinted.
	const lipFloat = new Float32Array(n);
	for (let i = 0; i < n; i++) lipFloat[i] = (lipMask[i] ?? 0) > 0 ? 1 : 0;
	const lipSoft = boxBlur(lipFloat, width, height, 2);

	// Outside M_open dilated by 1 texel the alpha is forced to 0.
	const out = new Uint8Array(n);
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			const i = y * width + x;
			let inside = false;
			for (let yy = Math.max(0, y - 1); yy <= Math.min(height - 1, y + 1) && !inside; yy++) {
				for (let xx = Math.max(0, x - 1); xx <= Math.min(width - 1, x + 1); xx++) {
					if ((openMask[yy * width + xx] ?? 0) > 0) {
						inside = true;
						break;
					}
				}
			}
			if (!inside) {
				out[i] = 0;
				continue;
			}
			const v = clamp(q[i] ?? 0, 0, 1) * (1 - clamp(lipSoft[i] ?? 0, 0, 1));
			out[i] = Math.round(v * 255);
		}
	}
	return out;
}

/**
 * Luminance guide from RGB in [0, 1]: the matte snaps to luminance edges.
 */
export function luminanceFromRgb(
	rgb: Uint8ClampedArray | Uint8Array,
	width: number,
	height: number
): Float32Array {
	if (rgb.length !== width * height * 3) throw new Error('luminanceFromRgb: dimension mismatch');
	const out = new Float32Array(width * height);
	for (let i = 0; i < width * height; i++) {
		const r = (rgb[i * 3] ?? 0) / 255;
		const g = (rgb[i * 3 + 1] ?? 0) / 255;
		const b = (rgb[i * 3 + 2] ?? 0) / 255;
		out[i] = 0.2126 * r + 0.7152 * g + 0.0722 * b;
	}
	return out;
}
