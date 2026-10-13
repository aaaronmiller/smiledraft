/**
 * Advanced controls and presets (WP-12).
 *
 * Pure module: no DOM, no Svelte. SPEC-060 (advanced mode control set),
 * SPEC-061 (brightness reflected on the Whiteness dial), SPEC-062 (named
 * presets). Implements imaging-pipeline.md section 9.1 (length/width
 * override the size dial on each axis) and section 10.4 (advanced colour
 * controls) at the settings level; the renderer consumes these values.
 *
 * The `AdvancedSettings` shape mirrors design.md section 3.1 exactly.
 */

/** Gum-region colour shifts (pipeline 10.4: hue, saturation, lightness in LCh). */
export interface GumTintSettings {
	/** -20..20 degrees. */
	hueDeg: number;
	/** -1..1 chroma scale. */
	saturation: number;
	/** -20..20 L* units. */
	lightness: number;
}

/** Advanced fine-tune controls (SPEC-060). `null` length/width follow the size dial. */
export interface AdvancedSettings {
	/** -20..20 degrees of (a*, b*) rotation. */
	hueDeg: number;
	/** -1..1 base chroma scale. */
	saturation: number;
	/** -1..1; adds brightness * 10 to base L* (shown on the whiteness dial, SPEC-061). */
	brightness: number;
	/** -1..1; scales detail L* by 1 + 0.5 * contrast. */
	contrast: number;
	/** 0..1 translucency blend at the biting edge. */
	translucency: number;
	/** -1..1 warmth near the gum line. */
	warmth: number;
	/** 0..1 specular lift on the brightest detail. */
	gloss: number;
	/** 0.8..1.2 scale override on the vertical axis when set. */
	length: number | null;
	/** 0.8..1.2 scale override on the horizontal axis when set. */
	width: number | null;
	gumTint: GumTintSettings;
}

export const NEUTRAL_GUM_TINT: GumTintSettings = { hueDeg: 0, saturation: 0, lightness: 0 };

/** Neutral fine tune: renders exactly like the three primary dials alone. */
export const NEUTRAL_ADVANCED: AdvancedSettings = {
	hueDeg: 0,
	saturation: 0,
	brightness: 0,
	contrast: 0,
	translucency: 0,
	warmth: 0,
	gloss: 0,
	length: null,
	width: null,
	gumTint: { ...NEUTRAL_GUM_TINT }
};

function clamp(v: number, lo: number, hi: number): number {
	return Math.max(lo, Math.min(hi, v));
}

/** Clamp a raw advanced settings object into its valid ranges (SPEC-060). */
export function clampAdvanced(a: AdvancedSettings): AdvancedSettings {
	const g = a.gumTint;
	return {
		hueDeg: clamp(a.hueDeg, -20, 20),
		saturation: clamp(a.saturation, -1, 1),
		brightness: clamp(a.brightness, -1, 1),
		contrast: clamp(a.contrast, -1, 1),
		translucency: clamp(a.translucency, 0, 1),
		warmth: clamp(a.warmth, -1, 1),
		gloss: clamp(a.gloss, 0, 1),
		length: a.length == null ? null : clamp(a.length, 0.8, 1.2),
		width: a.width == null ? null : clamp(a.width, 0.8, 1.2),
		gumTint: {
			hueDeg: clamp(g.hueDeg, -20, 20),
			saturation: clamp(g.saturation, -1, 1),
			lightness: clamp(g.lightness, -20, 20)
		}
	};
}

/** True when every advanced control sits at its neutral value. */
export function isAdvancedNeutral(a: AdvancedSettings): boolean {
	return (
		a.hueDeg === 0 &&
		a.saturation === 0 &&
		a.brightness === 0 &&
		a.contrast === 0 &&
		a.translucency === 0 &&
		a.warmth === 0 &&
		a.gloss === 0 &&
		a.length === null &&
		a.width === null &&
		isGumTintNeutral(a.gumTint)
	);
}

/** True when the gum tint shifts nothing. */
export function isGumTintNeutral(t: GumTintSettings): boolean {
	return t.hueDeg === 0 && t.saturation === 0 && t.lightness === 0;
}

/** True when any advanced colour control (teeth) is non-neutral. */
export function advancedColourActive(a: AdvancedSettings): boolean {
	return (
		a.hueDeg !== 0 ||
		a.saturation !== 0 ||
		a.brightness !== 0 ||
		a.contrast !== 0 ||
		a.translucency !== 0 ||
		a.warmth !== 0 ||
		a.gloss !== 0
	);
}

/**
 * Horizontal scale for the geometry warp (pipeline 9.1): the advanced
 * width overrides the size dial when set, range 0.8 to 1.2.
 */
export function effectiveScaleW(width: number | null, s: number): number {
	if (width != null) return clamp(width, 0.8, 1.2);
	return 1 + 0.12 * clamp(s, -1, 1);
}

/**
 * Vertical scale for the geometry warp (pipeline 9.1): the advanced
 * length overrides the size dial when set, range 0.8 to 1.2.
 */
export function effectiveScaleL(length: number | null, s: number): number {
	if (length != null) return clamp(length, 0.8, 1.2);
	return 1 + 0.12 * clamp(s, -1, 1);
}

/**
 * SPEC-061: the Whiteness dial's displayed value. Brightness adds
 * brightness * 10 L* units on top of the dial (pipeline 10.4), so the
 * displayed dial value moves by the equivalent whiteness fraction:
 * the same L* shift expressed in whiteness-dial units for this photo's
 * mean base lightness.
 *
 * @param w whiteness dial value in -1..1
 * @param brightness advanced brightness in -1..1
 * @param lMean mean base L* over the teeth for this photo
 */
export function displayWhiteness(w: number, brightness: number, lMean: number): number {
	const span = Math.max(1, 88 - lMean);
	return clamp(w + (brightness * 10) / span, -1, 1);
}

/** The three primary dial values, -1..1 each. */
export interface DialSettings {
	w: number;
	s: number;
	g: number;
}

/** A curated named look (SPEC-062): defined dial + advanced values. */
export interface Preset {
	/** Stable id, also used for aria-pressed matching. */
	id: string;
	/** Plain-language name shown on the button. */
	name: string;
	/** One-line plain-language description. */
	tagline: string;
	dials: DialSettings;
	advanced: Partial<AdvancedSettings>;
}

/**
 * Curated looks (SPEC-062). Names are plain language; values were chosen
 * to read as a natural progression from subtle to dramatic on the
 * analytic test scene and are asserted by tests, not measured on photos.
 */
export const PRESETS: Preset[] = [
	{
		id: 'natural',
		name: 'Natural',
		tagline: 'A subtle, everyday look',
		dials: { w: 0.2, s: 0, g: -0.2 },
		advanced: { saturation: -0.1, translucency: 0.4, warmth: 0.1 }
	},
	{
		id: 'bright-natural',
		name: 'Bright natural',
		tagline: 'Brighter teeth, still natural',
		dials: { w: 0.55, s: 0.1, g: -0.5 },
		advanced: { saturation: -0.25, translucency: 0.3 }
	},
	{
		id: 'hollywood',
		name: 'Hollywood',
		tagline: 'Maximum brightness for photos',
		dials: { w: 0.95, s: 0.35, g: -1 },
		advanced: { saturation: -0.6, translucency: 0.1, gloss: 0.3 }
	}
];

/** Look up a preset by id. */
export function presetById(id: string): Preset | undefined {
	return PRESETS.find((p) => p.id === id);
}

/**
 * Expand a preset into full dial + advanced settings (SPEC-062):
 * every control gets a defined value, advanced fields the preset does
 * not name fall back to neutral.
 */
export function applyPresetValues(preset: Preset): {
	dials: DialSettings;
	advanced: AdvancedSettings;
} {
	return {
		dials: { ...preset.dials },
		advanced: { ...NEUTRAL_ADVANCED, ...preset.advanced, gumTint: { ...NEUTRAL_GUM_TINT } }
	};
}
