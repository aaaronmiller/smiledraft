/**
 * Renderer types (WP-07).
 *
 * The renderer implements imaging-pipeline.md sections 9 (geometry warp),
 * 10 (colour model) and 11 (composite) as a three-pass WebGL2 pipeline over
 * the levelled mouth ROI. SPEC-030, SPEC-031, SPEC-032, SPEC-033, SPEC-034,
 * SPEC-037, SPEC-202, SPEC-251.
 *
 * Coordinate convention: everything is in ROI-render pixels (the levelled
 * mouth crop at working resolution), origin top left, x right, y down.
 * `prepare.ts` builds these inputs from the photo + vision + segment
 * results; the shaders never see any other coordinate space.
 */

import type { Lab } from '$lib/shade/color';
import type { ShadeShift } from '$lib/shade/types';
import type { AdvancedSettings } from '$lib/adjust/advanced';

/** Dial values, each in [-1, 1]; 0 is neutral (SPEC-030). */
export interface RenderParams {
	/** Whiteness: -1 darker/warmer, +1 whiter (SPEC-031, pipeline 10.3). */
	w: number;
	/** Size: -1 smaller, +1 larger (SPEC-032, pipeline 9.1). */
	s: number;
	/** Spacing: -1 closed, +1 opened (SPEC-033, pipeline 9.2). */
	g: number;
	/**
	 * Advanced fine tune (SPEC-060, pipeline 9.1/10.4). Optional: absent
	 * means every advanced control is neutral. The neutral short-circuit
	 * (SPEC-030) requires all advanced controls neutral too.
	 */
	advanced?: AdvancedSettings;
	/**
	 * Shade-target shift (WP-13, SPEC-071): added to the whiteness
	 * uniforms so the teeth render toward the chosen shade tab's colour.
	 * Optional: absent means no shade target. Part of the SPEC-030
	 * neutral short-circuit and the colour-pass gate.
	 */
	shade?: ShadeShift;
}

/** Quadratic curve y = a*x^2 + b*x + c in ROI-render coordinates. */
export interface RenderCurve {
	a: number;
	b: number;
	c: number;
}

/** One arch's geometry in ROI-render coordinates (pipeline 9). */
export interface RenderArch {
	/** Gum-line curve. Upper arch: gum at top; lower arch: gum at bottom. */
	gum: RenderCurve;
	/**
	 * Bite-edge column positions (one per ROI column), alpha-derived when
	 * the vision bite curve is null (spike fix 0017). Length = roiW.
	 */
	biteY: Float32Array;
	/** True for the upper arch (gum at top, bite below). */
	isUpper: boolean;
	/** Division x positions in ROI-render coords, ordered left to right. */
	divisions: number[];
}

/** All inputs the renderer needs for one photo (built once per photo). */
export interface RenderInputs {
	/** Levelled mouth ROI source pixels (sRGB, opaque). */
	source: ImageData;
	/** Soft teeth alpha 0..1 at ROI resolution (WP-06 matte, resampled). */
	alpha: Float32Array;
	/** Mouth-opening region 0/1 at ROI resolution (WP-05 M_open, resampled). */
	mOpen: Uint8Array;
	arches: RenderArch[];
	/** Facial midline x in ROI-render coords. */
	midX: number;
	/** Mouth width in ROI-render px. */
	mouthW: number;
	/** Gum Lab near the gum line (vision stats, pipeline 9.5). */
	gumLab: Lab;
	/** Cavity Lab deeper in the mouth (vision stats, pipeline 9.5). */
	cavityLab: Lab;
	/** Estimated sensor noise sigma in sRGB units 0..255 (pipeline 9.5). */
	noiseSigma: number;
	/** Base-layer Lab per pixel (pipeline 10.2), length roiW*roiH*3. */
	baseLab: Float32Array;
	/** Mean base L* over teeth (pipeline 10.3). */
	baseLMean: number;
	/** Mean base b* over teeth (pipeline 10.3). */
	baseBMean: number;
	/** Mean base a* over teeth (pipeline 10.3). */
	baseAMean: number;
	/** 95th percentile of base L* over teeth (shading normaliser, 10.2). */
	baseLMax: number;
	/** Measured gap width per arch per division, in ROI-render px (9.2). */
	gapWidths: number[][];
	/**
	 * Soft gum-region weights 0..1 at ROI resolution (SPEC-060, pipeline
	 * 10.4): inside the mouth opening, adjacent to the gum curve, outside
	 * the teeth. The gum tint touches these weights only.
	 */
	gumMask: Float32Array;
	/**
	 * 98th percentile of detail L* over teeth (pipeline 10.4): the gloss
	 * control lifts pixels above this value. A very large value disables
	 * the gloss lift when the statistic is unavailable.
	 */
	glossThreshold: number;
	/**
	 * Fraction of warped teeth area hidden behind the lips at a given size;
	 * computed on demand by `hiddenFractionAtSize` in maps.ts (SPEC-103).
	 */
}

/** Per-frame timings in milliseconds (SPEC-202). */
export interface RenderTimings {
	/** Wall time of the geometry pass incl. gl.finish. */
	geomMs: number;
	/** Wall time of the colour pass incl. gl.finish. */
	colourMs: number;
	/** Wall time of the composite pass incl. gl.finish. */
	compositeMs: number;
	/** Sum of the three passes. */
	totalMs: number;
}

/** Sentinel-free result of one render call. */
export interface RenderOutput {
	/** Rendered ROI pixels (sRGB, opaque), same size as inputs.source. */
	image: ImageData;
	timings: RenderTimings;
}
