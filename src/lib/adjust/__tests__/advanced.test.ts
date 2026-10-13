/**
 * WP-12 advanced settings unit tests. Every test names the SPEC clause it
 * covers: SPEC-060 (advanced control set), SPEC-061 (brightness reflected
 * on the Whiteness dial), SPEC-062 (named presets).
 */
import { describe, expect, test } from 'vitest';
import {
	advancedColourActive,
	applyPresetValues,
	clampAdvanced,
	displayWhiteness,
	effectiveScaleL,
	effectiveScaleW,
	isAdvancedNeutral,
	isGumTintNeutral,
	NEUTRAL_ADVANCED,
	NEUTRAL_GUM_TINT,
	presetById,
	PRESETS,
	type AdvancedSettings
} from '../advanced';

function withPatch(patch: Partial<AdvancedSettings>): AdvancedSettings {
	return { ...NEUTRAL_ADVANCED, ...patch, gumTint: { ...NEUTRAL_GUM_TINT } };
}

describe('SPEC-060 advanced neutrality', () => {
	test('SPEC-060 neutral settings report neutral', () => {
		expect(isAdvancedNeutral(NEUTRAL_ADVANCED)).toBe(true);
		expect(isGumTintNeutral(NEUTRAL_GUM_TINT)).toBe(true);
		expect(advancedColourActive(NEUTRAL_ADVANCED)).toBe(false);
	});

	test('SPEC-060 each control breaks neutrality on its own', () => {
		const singles: Partial<AdvancedSettings>[] = [
			{ hueDeg: 5 },
			{ saturation: 0.1 },
			{ brightness: 0.1 },
			{ contrast: 0.1 },
			{ translucency: 0.1 },
			{ warmth: 0.1 },
			{ gloss: 0.1 },
			{ length: 1.1 },
			{ width: 0.9 }
		];
		for (const patch of singles) {
			expect(isAdvancedNeutral(withPatch(patch))).toBe(false);
		}
		expect(isGumTintNeutral({ hueDeg: 5, saturation: 0, lightness: 0 })).toBe(false);
		expect(isGumTintNeutral({ hueDeg: 0, saturation: 0.1, lightness: 0 })).toBe(false);
		expect(isGumTintNeutral({ hueDeg: 0, saturation: 0, lightness: 5 })).toBe(false);
	});

	test('SPEC-060 clampAdvanced keeps every control in range', () => {
		const clamped = clampAdvanced({
			hueDeg: 90,
			saturation: -5,
			brightness: 3,
			contrast: -3,
			translucency: 2,
			warmth: 9,
			gloss: -1,
			length: 4,
			width: 0.1,
			gumTint: { hueDeg: -90, saturation: 7, lightness: 100 }
		});
		expect(clamped.hueDeg).toBe(20);
		expect(clamped.saturation).toBe(-1);
		expect(clamped.brightness).toBe(1);
		expect(clamped.contrast).toBe(-1);
		expect(clamped.translucency).toBe(1);
		expect(clamped.warmth).toBe(1);
		expect(clamped.gloss).toBe(0);
		expect(clamped.length).toBe(1.2);
		expect(clamped.width).toBe(0.8);
		expect(clamped.gumTint.hueDeg).toBe(-20);
		expect(clamped.gumTint.saturation).toBe(1);
		expect(clamped.gumTint.lightness).toBe(20);
	});

	test('SPEC-060 null length/width keep the null state through clamping', () => {
		const clamped = clampAdvanced(NEUTRAL_ADVANCED);
		expect(clamped.length).toBeNull();
		expect(clamped.width).toBeNull();
	});
});

describe('SPEC-060 length/width override the size dial per axis', () => {
	test('SPEC-060 unset length/width follow the size dial', () => {
		expect(effectiveScaleW(null, 0.5)).toBeCloseTo(1.06, 10);
		expect(effectiveScaleL(null, -0.5)).toBeCloseTo(0.94, 10);
	});

	test('SPEC-060 set width overrides the size dial horizontally only', () => {
		expect(effectiveScaleW(1.1, 0.5)).toBe(1.1);
		expect(effectiveScaleL(null, 0.5)).toBeCloseTo(1.06, 10);
	});

	test('SPEC-060 set length overrides the size dial vertically only', () => {
		expect(effectiveScaleL(0.9, 0.5)).toBe(0.9);
		expect(effectiveScaleW(null, 0.5)).toBeCloseTo(1.06, 10);
	});

	test('SPEC-060 width/length clamp to the 0.8 to 1.2 range', () => {
		expect(effectiveScaleW(2, 0)).toBe(1.2);
		expect(effectiveScaleL(0.1, 0)).toBe(0.8);
	});
});

describe('SPEC-061 brightness moves the Whiteness dial display', () => {
	test('SPEC-061 zero brightness leaves the dial value alone', () => {
		expect(displayWhiteness(0.4, 0, 70)).toBeCloseTo(0.4, 10);
	});

	test('SPEC-061 positive brightness moves the displayed value up', () => {
		// brightness +1 adds 10 L*; with mean 70 the whiteness span is 18.
		expect(displayWhiteness(0.2, 0.5, 70)).toBeCloseTo(0.2 + 5 / 18, 10);
	});

	test('SPEC-061 negative brightness moves the displayed value down', () => {
		expect(displayWhiteness(0.2, -0.5, 70)).toBeCloseTo(0.2 - 5 / 18, 10);
	});

	test('SPEC-061 the displayed value clamps to the dial range', () => {
		expect(displayWhiteness(0.9, 1, 70)).toBe(1);
		expect(displayWhiteness(-0.9, -1, 70)).toBe(-1);
	});
});

describe('SPEC-062 named presets', () => {
	test('SPEC-062 three curated looks exist with plain-language names', () => {
		expect(PRESETS.map((p) => p.id)).toEqual(['natural', 'bright-natural', 'hollywood']);
		for (const p of PRESETS) {
			expect(p.name.length).toBeGreaterThan(0);
			expect(p.tagline.length).toBeGreaterThan(0);
			expect(presetById(p.id)).toBe(p);
		}
		expect(presetById('nope')).toBeUndefined();
	});

	test('SPEC-062 applying a preset defines every control', () => {
		for (const p of PRESETS) {
			const { dials, advanced } = applyPresetValues(p);
			expect(dials).toEqual(p.dials);
			expect(isAdvancedNeutral(advanced)).toBe(false);
			// Fields the preset does not name fall back to neutral.
			expect(advanced.hueDeg).toBe(0);
			expect(advanced.contrast).toBe(0);
			expect(advanced.length).toBeNull();
			expect(advanced.width).toBeNull();
			expect(isGumTintNeutral(advanced.gumTint)).toBe(true);
		}
	});

	test('SPEC-062 the natural preset matches its defined values', () => {
		const { dials, advanced } = applyPresetValues(presetById('natural')!);
		expect(dials).toEqual({ w: 0.2, s: 0, g: -0.2 });
		expect(advanced.saturation).toBe(-0.1);
		expect(advanced.translucency).toBe(0.4);
		expect(advanced.warmth).toBe(0.1);
	});

	test('SPEC-062 the hollywood preset matches its defined values', () => {
		const { dials, advanced } = applyPresetValues(presetById('hollywood')!);
		expect(dials).toEqual({ w: 0.95, s: 0.35, g: -1 });
		expect(advanced.saturation).toBe(-0.6);
		expect(advanced.translucency).toBe(0.1);
		expect(advanced.gloss).toBe(0.3);
	});
});
