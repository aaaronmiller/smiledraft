/**
 * WP-12 advanced colour CPU reference tests. Every test names the SPEC
 * clause it covers: SPEC-060 (each advanced control works independently
 * and combines with the primary dials; each has a reset), SPEC-061
 * (brightness is shown on the Whiteness dial).
 *
 * The reference mirrors the colour shader's advanced branch; the e2e
 * suite asserts the same behaviours on the real GPU path.
 */
import { describe, expect, test } from 'vitest';
import { labToSrgb, srgbToLab, type Lab } from '$lib/shade/color';
import {
	advancedPixelReference,
	glossDetailThreshold,
	gumTintPixelReference,
	NEUTRAL_ADVANCED_COLOUR,
	softKnee,
	whitenessUniforms,
	whitenPixelReference,
	type AdvancedColourReference
} from '../whiteness';

const BASE: Lab = { L: 70, a: 2, b: 14 };
const SRGB = { r: 200, g: 180, b: 150 };
const LMAX = 80;
const UNI = whitenessUniforms(0.5, BASE.L, BASE.b, BASE.a);

function ref(adv: Partial<AdvancedColourReference>, vFrac = 0.5, glossT = 1e9) {
	return advancedPixelReference(
		SRGB,
		BASE,
		UNI,
		LMAX,
		{ ...NEUTRAL_ADVANCED_COLOUR, ...adv },
		vFrac,
		glossT
	);
}

function labOf(rgb: { r: number; g: number; b: number }): Lab {
	return srgbToLab({ r: rgb.r / 255, g: rgb.g / 255, b: rgb.b / 255 });
}

describe('SPEC-060 advanced controls combine with the whiteness dial', () => {
	test('SPEC-060 neutral advanced matches the whiteness-only reference', () => {
		const a = ref({});
		const b = whitenPixelReference(SRGB, BASE, UNI, LMAX);
		expect(a).toEqual(b);
	});

	test('SPEC-060 brightness adds ten L* units per unit', () => {
		const off = ref({});
		const on = ref({ brightness: 0.5 });
		expect(labOf(on).L).toBeGreaterThan(labOf(off).L + 4);
	});

	test('SPEC-060 hue rotates the (a*, b*) plane', () => {
		const off = labOf(ref({}));
		const on = labOf(ref({ hueDeg: 20 }));
		// A 20-degree rotation must move chroma angle, not just scale it.
		const angOff = Math.atan2(off.b, off.a);
		const angOn = Math.atan2(on.b, on.a);
		expect(Math.abs(angOn - angOff)).toBeGreaterThan(0.2);
	});

	test('SPEC-060 saturation scales chroma', () => {
		const off = labOf(ref({}));
		const down = labOf(ref({ saturation: -0.5 }));
		const up = labOf(ref({ saturation: 0.5 }));
		const c = (l: Lab): number => Math.hypot(l.a, l.b);
		expect(c(down)).toBeLessThan(c(off));
		expect(c(up)).toBeGreaterThan(c(off));
	});

	test('SPEC-060 contrast scales the detail L* channel', () => {
		// Detail L* = pixel L* minus base L*; a pixel brighter than its
		// base gains more with positive contrast.
		const bright = { r: 235, g: 220, b: 195 };
		const lo = advancedPixelReference(
			bright,
			BASE,
			UNI,
			LMAX,
			{ ...NEUTRAL_ADVANCED_COLOUR, contrast: -0.5 },
			0.5,
			1e9
		);
		const hi = advancedPixelReference(
			bright,
			BASE,
			UNI,
			LMAX,
			{ ...NEUTRAL_ADVANCED_COLOUR, contrast: 0.5 },
			0.5,
			1e9
		);
		expect(labOf(hi).L).toBeGreaterThan(labOf(lo).L + 0.5);
	});

	test('SPEC-060 translucency only bites at the incisal edge', () => {
		const mid = ref({ translucency: 1 }, 0.5);
		const edge = ref({ translucency: 1 }, 0.95);
		const plain = ref({}, 0.95);
		expect(mid).toEqual(ref({}, 0.5));
		expect(labOf(edge).L).toBeLessThan(labOf(plain).L - 2);
	});

	test('SPEC-060 warmth only bites near the gum line', () => {
		const mid = ref({ warmth: 1 }, 0.5);
		const gum = ref({ warmth: 1 }, 0.1);
		const plain = ref({}, 0.1);
		expect(mid).toEqual(ref({}, 0.5));
		expect(labOf(gum).b).toBeGreaterThan(labOf(plain).b + 2);
	});

	test('SPEC-060 gloss lifts detail above the 98th percentile only', () => {
		const probe = { r: 205, g: 195, b: 180 };
		const dL = labOf(probe).L - BASE.L;
		const lifted = advancedPixelReference(
			probe,
			BASE,
			UNI,
			LMAX,
			{ ...NEUTRAL_ADVANCED_COLOUR, gloss: 1 },
			0.5,
			dL - 1
		);
		const flat = advancedPixelReference(
			probe,
			BASE,
			UNI,
			LMAX,
			{ ...NEUTRAL_ADVANCED_COLOUR, gloss: 1 },
			0.5,
			dL + 1
		);
		expect(labOf(lifted).L).toBeGreaterThan(labOf(flat).L + 4);
	});
});

describe('SPEC-060 gum tint', () => {
	test('SPEC-060 zero weight leaves the gum colour alone', () => {
		const out = gumTintPixelReference(SRGB, { hueDeg: 10, saturation: 0.5, lightness: 8 }, 0);
		expect(out).toEqual(SRGB);
	});

	test('SPEC-060 lightness shifts L* by the weighted amount', () => {
		const out = gumTintPixelReference(SRGB, { hueDeg: 0, saturation: 0, lightness: 10 }, 1);
		expect(labOf(out).L).toBeCloseTo(labOf(SRGB).L + 10, 0);
	});

	test('SPEC-060 the weight scales the shift', () => {
		const half = gumTintPixelReference(SRGB, { hueDeg: 0, saturation: 0, lightness: 10 }, 0.5);
		expect(labOf(half).L).toBeCloseTo(labOf(SRGB).L + 5, 0);
	});
});

describe('SPEC-060 gloss threshold statistic', () => {
	test('SPEC-060 empty teeth region disables the gloss lift', () => {
		const img = new Uint8ClampedArray(4 * 4 * 4).fill(128);
		const base = new Float32Array(4 * 4 * 3).fill(70);
		const alpha = new Float32Array(4 * 4);
		expect(glossDetailThreshold(img, base, alpha, 4, 4)).toBe(1e9);
	});

	test('SPEC-060 the threshold is the 98th percentile of detail L*', () => {
		const w = 10;
		const h = 10;
		const img = new Uint8ClampedArray(w * h * 4);
		const base = new Float32Array(w * h * 3);
		const alpha = new Float32Array(w * h).fill(1);
		for (let i = 0; i < w * h; i++) {
			const l = 60 + (i % 50);
			const rgb = labToSrgb({ L: l, a: 0, b: 0 });
			img[i * 4] = Math.round(rgb.r * 255);
			img[i * 4 + 1] = Math.round(rgb.g * 255);
			img[i * 4 + 2] = Math.round(rgb.b * 255);
			img[i * 4 + 3] = 255;
			base[i * 3] = 60;
		}
		const t = glossDetailThreshold(img, base, alpha, w, h);
		// Detail L* runs 0..49; the 98th percentile sits near the top.
		expect(t).toBeGreaterThan(40);
		expect(t).toBeLessThan(55);
	});
});

describe('SPEC-061 soft knee still protects highlights with advanced colour', () => {
	test('SPEC-061 extreme brightness compresses above L* 97', () => {
		expect(softKnee(110)).toBeLessThan(110);
		expect(softKnee(97)).toBe(97);
	});
});
