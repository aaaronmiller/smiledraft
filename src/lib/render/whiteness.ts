/**
 * Whiteness colour preparation (WP-07).
 *
 * Implements imaging-pipeline.md section 10.2 (base/detail decomposition)
 * on the CPU once per photo, and section 10.3 (whiteness targets) per dial
 * value. The geometry-independent part (base layer, statistics) is baked
 * into textures/uniforms; the per-frame shader applies the dial-driven
 * adjustment. SPEC-031.
 *
 * Uses WP-03's `srgbToLab` conversions (no duplicated constants).
 */

import { labToSrgb, srgbToLab, type Lab } from '$lib/shade/color';
import type { ShadeShift } from '$lib/shade/types';

/** Bleach-range ceiling for the whiteness target (10.3). */
export const L_MAX_W = 88;
/** Darkest-range floor for the darkening target (10.3). */
export const L_MIN_W = 62;
/** Yellowness target when whitening (10.3). */
export const B_TARGET_W = 4;
/** Soft-knee onset for highlight protection (10.3). */
export const HIGHLIGHT_KNEE = 97;

/** Uniforms the colour shader needs for one whiteness value. */
export interface WhitenessUniforms {
	/** L* shift applied to the base, scaled per pixel by S (10.3). */
	dL: number;
	/** b* shift applied to the base (10.3). */
	db: number;
	/** a* shift applied to the base (10.3). */
	da: number;
	/** Detail gain: 1 - 0.15 * max(w, 0), floored at 0.85 (10.3). */
	detailGain: number;
}

/**
 * Compute the whiteness uniforms for a dial value w in [-1, 1] (10.3).
 *
 * @param w dial value
 * @param lMean mean base L* over teeth
 * @param bMean mean base b* over teeth
 * @param aMean mean base a* over teeth
 */
export function whitenessUniforms(
	w: number,
	lMean: number,
	bMean: number,
	aMean: number
): WhitenessUniforms {
	const lTarget = lMean + w * (w > 0 ? L_MAX_W - lMean : lMean - L_MIN_W);
	const db = w > 0 ? w * (B_TARGET_W - bMean) : -w * 8;
	const da = w > 0 ? 0.6 * w * (0 - aMean) : 0;
	return {
		dL: lTarget - lMean,
		db,
		da,
		detailGain: Math.max(0.85, 1 - 0.15 * Math.max(w, 0))
	};
}

/**
 * Apply the soft highlight knee: L* above 97 compresses instead of
 * clipping, so highlights stay highlights at maximum whiteness (10.3,
 * SPEC-031: no flat white patches larger than in the original).
 */
export function softKnee(l: number): number {
	if (l <= HIGHLIGHT_KNEE) return l;
	const over = l - HIGHLIGHT_KNEE;
	return HIGHLIGHT_KNEE + over / (1 + 0.05 * over);
}

/**
 * Separable box blur of one float plane (three passes approximate the
 * 10.2 Gaussian with sigma 0.04 * W). Out-of-bounds samples are clamped.
 */
function boxBlurPlane(src: Float32Array, w: number, h: number, radius: number): Float32Array {
	const tmp = new Float32Array(w * h);
	const out = new Float32Array(w * h);
	const r = Math.max(1, Math.round(radius));
	// Horizontal.
	for (let y = 0; y < h; y++) {
		let acc = 0;
		for (let x = -r; x <= r; x++) acc += src[y * w + Math.max(0, Math.min(w - 1, x))]!;
		for (let x = 0; x < w; x++) {
			tmp[y * w + x] = acc / (2 * r + 1);
			acc +=
				src[y * w + Math.max(0, Math.min(w - 1, x + r + 1))]! -
				src[y * w + Math.max(0, Math.min(w - 1, x - r))]!;
		}
	}
	// Vertical.
	for (let x = 0; x < w; x++) {
		let acc = 0;
		for (let y = -r; y <= r; y++) acc += tmp[Math.max(0, Math.min(h - 1, y)) * w + x]!;
		for (let y = 0; y < h; y++) {
			out[y * w + x] = acc / (2 * r + 1);
			acc +=
				tmp[Math.max(0, Math.min(h - 1, y + r + 1)) * w + x]! -
				tmp[Math.max(0, Math.min(h - 1, y - r)) * w + x]!;
		}
	}
	return out;
}

/**
 * Base/detail decomposition (10.2): edge-aware blur of Lab inside the
 * teeth alpha. Normalised convolution — blur(alpha * Lab) and blur(alpha),
 * divide — so the blur never leaks lip/skin colour into the base layer.
 *
 * @param image sRGB source pixels (opaque), length w*h*4
 * @param alpha soft teeth alpha 0..1, length w*h
 * @returns baseLab packed [L, a, b] per pixel, length w*h*3
 */
export function computeBaseLayer(
	image: Uint8ClampedArray,
	alpha: Float32Array,
	w: number,
	h: number
): Float32Array {
	const n = w * h;
	const labL = new Float32Array(n);
	const labA = new Float32Array(n);
	const labB = new Float32Array(n);
	const aW = new Float32Array(n);
	for (let i = 0; i < n; i++) {
		const a = Math.max(0, Math.min(1, alpha[i]!));
		aW[i] = a;
		if (a > 0) {
			const lab = srgbToLab({
				r: image[i * 4]! / 255,
				g: image[i * 4 + 1]! / 255,
				b: image[i * 4 + 2]! / 255
			});
			labL[i] = lab.L * a;
			labA[i] = lab.a * a;
			labB[i] = lab.b * a;
		}
	}
	// Three box passes approximate sigma 0.04 * W (10.2).
	const radius = 0.04 * w * 0.7;
	const bL = boxBlurPlane(
		boxBlurPlane(boxBlurPlane(labL, w, h, radius), w, h, radius),
		w,
		h,
		radius
	);
	const bA = boxBlurPlane(
		boxBlurPlane(boxBlurPlane(labA, w, h, radius), w, h, radius),
		w,
		h,
		radius
	);
	const bB = boxBlurPlane(
		boxBlurPlane(boxBlurPlane(labB, w, h, radius), w, h, radius),
		w,
		h,
		radius
	);
	const bW = boxBlurPlane(boxBlurPlane(boxBlurPlane(aW, w, h, radius), w, h, radius), w, h, radius);
	const base = new Float32Array(n * 3);
	for (let i = 0; i < n; i++) {
		const wsum = bW[i]!;
		if (wsum > 1e-6 && aW[i]! > 0) {
			base[i * 3] = bL[i]! / wsum;
			base[i * 3 + 1] = bA[i]! / wsum;
			base[i * 3 + 2] = bB[i]! / wsum;
		} else {
			// Outside teeth: fall back to the pixel's own Lab (unused by the
			// shader where alpha is 0, but keeps the texture well-defined).
			const lab = srgbToLab({
				r: image[i * 4]! / 255,
				g: image[i * 4 + 1]! / 255,
				b: image[i * 4 + 2]! / 255
			});
			base[i * 3] = lab.L;
			base[i * 3 + 1] = lab.a;
			base[i * 3 + 2] = lab.b;
		}
	}
	return base;
}

/** Statistics over the teeth region driving the whiteness targets (10.3). */
export interface WhitenessStats {
	lMean: number;
	aMean: number;
	bMean: number;
	/** 95th percentile of base L* (shading normaliser S, 10.2). */
	lMax: number;
}

/** Compute whiteness statistics from the base layer over alpha > 0.5. */
export function whitenessStats(
	baseLab: Float32Array,
	alpha: Float32Array,
	w: number,
	h: number
): WhitenessStats {
	const n = w * h;
	let lSum = 0;
	let aSum = 0;
	let bSum = 0;
	let count = 0;
	const ls: number[] = [];
	for (let i = 0; i < n; i++) {
		if (alpha[i]! > 0.5) {
			lSum += baseLab[i * 3]!;
			aSum += baseLab[i * 3 + 1]!;
			bSum += baseLab[i * 3 + 2]!;
			ls.push(baseLab[i * 3]!);
			count++;
		}
	}
	if (count === 0) return { lMean: 70, aMean: 0, bMean: 5, lMax: 80 };
	ls.sort((a, b) => a - b);
	return {
		lMean: lSum / count,
		aMean: aSum / count,
		bMean: bSum / count,
		lMax: Math.max(1, ls[Math.min(ls.length - 1, Math.floor(ls.length * 0.95))]!)
	};
}

/**
 * Estimate sensor noise sigma from the median absolute deviation of the
 * high-pass luminance in the ROI (pipeline 9.5 step 3), in sRGB 0..255.
 */
export function estimateNoiseSigma(image: Uint8ClampedArray, w: number, h: number): number {
	const n = w * h;
	const lum = new Float32Array(n);
	for (let i = 0; i < n; i++) {
		lum[i] = 0.2126 * image[i * 4]! + 0.7152 * image[i * 4 + 1]! + 0.0722 * image[i * 4 + 2]!;
	}
	// High-pass: pixel minus 3x3 mean, sampled on a stride to bound cost.
	const hp: number[] = [];
	const stride = Math.max(1, Math.floor(Math.sqrt(n / 20000)));
	for (let y = 1; y < h - 1; y += stride) {
		for (let x = 1; x < w - 1; x += stride) {
			const i = y * w + x;
			const mean =
				(lum[i - w - 1]! +
					lum[i - w]! +
					lum[i - w + 1]! +
					lum[i - 1]! +
					lum[i]! +
					lum[i + 1]! +
					lum[i + w - 1]! +
					lum[i + w]! +
					lum[i + w + 1]!) /
				9;
			hp.push(Math.abs(lum[i]! - mean));
		}
	}
	if (hp.length === 0) return 1.5;
	hp.sort((a, b) => a - b);
	const mad = hp[Math.floor(hp.length / 2)]!;
	// MAD -> sigma for Gaussian noise, scaled for the high-pass kernel gain.
	return Math.max(0.5, Math.min(6, (mad / 0.6745) * 0.7));
}

/** CPU reference for one whitened pixel (used by unit tests, SPEC-031).
 *
 * The optional `shade` shift mirrors the renderer's WP-13 uniform fold-in
 * (SPEC-071): it is added to the whiteness dL/da/db exactly as the colour
 * shader receives them.
 */
export function whitenPixelReference(
	srgb: { r: number; g: number; b: number },
	base: Lab,
	uniforms: WhitenessUniforms,
	lMax: number,
	shade?: ShadeShift
): { r: number; g: number; b: number } {
	const lab = srgbToLab({ r: srgb.r / 255, g: srgb.g / 255, b: srgb.b / 255 });
	const s = Math.max(0, Math.min(1, base.L / lMax));
	const dL = uniforms.dL + (shade?.dL ?? 0);
	const da = uniforms.da + (shade?.da ?? 0);
	const db = uniforms.db + (shade?.db ?? 0);
	const l1 = softKnee(base.L + dL * s);
	const out: Lab = {
		L: l1 + (lab.L - base.L) * uniforms.detailGain,
		a: base.a + da + (lab.a - base.a) * uniforms.detailGain,
		b: base.b + db + (lab.b - base.b) * uniforms.detailGain
	};
	const rgb = labToSrgb(out);
	return {
		r: Math.max(0, Math.min(255, Math.round(rgb.r * 255))),
		g: Math.max(0, Math.min(255, Math.round(rgb.g * 255))),
		b: Math.max(0, Math.min(255, Math.round(rgb.b * 255)))
	};
}

/**
 * Advanced colour controls, CPU reference (imaging-pipeline.md 10.4,
 * SPEC-060). Mirrors the colour shader's advanced branch exactly: the
 * whiteness-adjusted base is graded by translucency, warmth, hue and
 * saturation, then the detail is recombined with the contrast-scaled L
 * channel and the gloss lift. Unit tests assert per-control independence
 * and combination with the whiteness dial against this reference.
 */
export interface AdvancedColourReference {
	/** -20..20 degrees of (a*, b*) rotation. */
	hueDeg: number;
	/** -1..1 base chroma scale. */
	saturation: number;
	/** -1..1; adds brightness * 10 to base L*. */
	brightness: number;
	/** -1..1; scales detail L* by 1 + 0.5 * contrast. */
	contrast: number;
	/** 0..1 translucency blend at the biting edge. */
	translucency: number;
	/** -1..1 warmth near the gum line. */
	warmth: number;
	/** 0..1 specular lift on the brightest detail. */
	gloss: number;
}

export const NEUTRAL_ADVANCED_COLOUR: AdvancedColourReference = {
	hueDeg: 0,
	saturation: 0,
	brightness: 0,
	contrast: 0,
	translucency: 0,
	warmth: 0,
	gloss: 0
};

function smoothstep(edge0: number, edge1: number, x: number): number {
	const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
	return t * t * (3 - 2 * t);
}

/**
 * Apply whiteness + advanced colour to one tooth pixel.
 *
 * @param vFrac arch-local fraction from gum (0) to bite (1), for the
 *   translucency and warmth bands.
 * @param glossT 98th percentile of detail L*: gloss lifts pixels above it.
 */
export function advancedPixelReference(
	srgb: { r: number; g: number; b: number },
	base: Lab,
	uniforms: WhitenessUniforms,
	lMax: number,
	adv: AdvancedColourReference,
	vFrac: number,
	glossT: number,
	shade?: ShadeShift
): { r: number; g: number; b: number } {
	const lab = srgbToLab({ r: srgb.r / 255, g: srgb.g / 255, b: srgb.b / 255 });
	const s = Math.max(0, Math.min(1, base.L / lMax));
	const shiftL = uniforms.dL + (shade?.dL ?? 0);
	const shiftA = uniforms.da + (shade?.da ?? 0);
	const shiftB = uniforms.db + (shade?.db ?? 0);
	let bL = base.L + shiftL * s + adv.brightness * 10;
	let bA = base.a + shiftA;
	let bB = base.b + shiftB;
	// Translucency: incisal fifth toward a translucent tone (L-6, a-1, b-6).
	const tra = adv.translucency * smoothstep(0.8, 1.0, vFrac);
	bL = bL + (bL - 6 - bL) * tra;
	bA = bA + (bA - 1 - bA) * tra;
	bB = bB + (bB - 6 - bB) * tra;
	// Warmth: cervical third, smoothstep-faded from the gum line.
	const wf = 1 - smoothstep(0.0, 0.33, vFrac);
	bA += adv.warmth * 2 * wf;
	bB += adv.warmth * 6 * wf;
	// Hue rotate, then chroma scale.
	const hr = (adv.hueDeg * Math.PI) / 180;
	const ch = Math.cos(hr);
	const sh = Math.sin(hr);
	const rA = ch * bA - sh * bB;
	const rB = sh * bA + ch * bB;
	bA = rA * (1 + adv.saturation);
	bB = rB * (1 + adv.saturation);
	const baseAdj: Lab = { L: softKnee(bL), a: bA, b: bB };
	const dL = lab.L - base.L;
	const dA = lab.a - base.a;
	const dB = lab.b - base.b;
	const gain = uniforms.detailGain;
	let outL = baseAdj.L + dL * gain * (1 + 0.5 * adv.contrast);
	if (dL > glossT) outL += adv.gloss * 6;
	const out: Lab = {
		L: outL,
		a: baseAdj.a + dA * gain,
		b: baseAdj.b + dB * gain
	};
	const rgb = labToSrgb(out);
	return {
		r: Math.max(0, Math.min(255, Math.round(rgb.r * 255))),
		g: Math.max(0, Math.min(255, Math.round(rgb.g * 255))),
		b: Math.max(0, Math.min(255, Math.round(rgb.b * 255)))
	};
}

/**
 * Gum tint, CPU reference (imaging-pipeline.md 10.4, SPEC-060): LCh
 * shifts on gum-region pixels only, weighted by the soft gum weight.
 */
export function gumTintPixelReference(
	srgb: { r: number; g: number; b: number },
	tint: { hueDeg: number; saturation: number; lightness: number },
	weight: number
): { r: number; g: number; b: number } {
	const lab = srgbToLab({ r: srgb.r / 255, g: srgb.g / 255, b: srgb.b / 255 });
	const c = Math.hypot(lab.a, lab.b);
	const h = Math.atan2(lab.b, lab.a);
	const l2 = lab.L + tint.lightness * weight;
	const c2 = Math.max(0, c * (1 + tint.saturation * weight));
	const h2 = h + ((tint.hueDeg * Math.PI) / 180) * weight;
	const out: Lab = { L: l2, a: c2 * Math.cos(h2), b: c2 * Math.sin(h2) };
	const rgb = labToSrgb(out);
	return {
		r: Math.max(0, Math.min(255, Math.round(rgb.r * 255))),
		g: Math.max(0, Math.min(255, Math.round(rgb.g * 255))),
		b: Math.max(0, Math.min(255, Math.round(rgb.b * 255)))
	};
}

/**
 * 98th percentile of detail L* (pixel L* minus base L*) over the teeth
 * region (imaging-pipeline.md 10.4: the gloss control lifts pixels above
 * this value). Returns a very large value when there are no teeth, which
 * disables the gloss lift.
 */
export function glossDetailThreshold(
	image: Uint8ClampedArray,
	baseLab: Float32Array,
	alpha: Float32Array,
	w: number,
	h: number
): number {
	const n = w * h;
	const ds: number[] = [];
	for (let i = 0; i < n; i++) {
		if (alpha[i]! > 0.5) {
			const lab = srgbToLab({
				r: image[i * 4]! / 255,
				g: image[i * 4 + 1]! / 255,
				b: image[i * 4 + 2]! / 255
			});
			ds.push(lab.L - baseLab[i * 3]!);
		}
	}
	if (ds.length === 0) return 1e9;
	ds.sort((a, b) => a - b);
	return ds[Math.min(ds.length - 1, Math.floor(ds.length * 0.98))]!;
}
