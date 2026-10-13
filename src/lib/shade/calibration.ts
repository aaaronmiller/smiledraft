/**
 * Shade calibration math (WP-13).
 *
 * Implements the accuracy tiers from shade-calibration.md section 4:
 * - T0 Approximate: teeth Lab estimated from the base-layer mean; library
 *   L* differences mapped into the photo's range, a* and b* differences
 *   applied directly.
 * - T1 Light-corrected: diagonal von Kries correction in linear RGB that
 *   makes the marked grey card neutral, plus an exposure scale to the
 *   card's known L*.
 * - T2 Calibrated to tab: the marked physical tab is the in-photo known
 *   colour; any target renders as an offset from it:
 *   target_in_photo = tab_in_photo + (Lab_target - Lab_tab).
 *
 * SPEC-070 (library matching needs CIEDE2000), SPEC-071 (render toward a
 * target tab), SPEC-072 (nearest tab + accuracy label), SPEC-073 (grey
 * card), SPEC-074 (reference tab).
 *
 * Pure functions; no DOM, no network.
 */

import {
	ciede2000,
	labToXyz,
	linearToSrgb,
	linearToXyz,
	srgbToLinear,
	xyzToLab,
	xyzToLinear,
	type Lab,
	type LinearRgb,
	type Srgb
} from './color';
import { whitenessUniforms, type WhitenessUniforms } from '../render/whiteness';
import { nearestTab, tabByName, tabsByLightness } from './libraries';
import {
	GREY_CARD_L_STAR,
	type AccuracyTier,
	type ShadeLibrary,
	type ShadeShift,
	type ShadeTab,
	type TeethStats
} from './types';

/** T0: teeth Lab is the base-layer mean over the teeth (pipeline 10.3). */
export function teethLabT0(stats: TeethStats): Lab {
	return { L: stats.lMean, a: stats.aMean, b: stats.bMean };
}

/**
 * The mean shading normaliser the colour shader applies to dL:
 * s = base.L / lMax, so the rendered mean moves by dL * sBar.
 */
export function shadingMeanScale(stats: TeethStats): number {
	return Math.max(1e-3, Math.min(1, stats.lMean / Math.max(1e-3, stats.lMax)));
}

/** Diagonal von Kries gains plus an exposure scale (SPEC-073). */
export interface GreyCardCalibration {
	/** Per-channel chromatic gains that make the card neutral. */
	gains: LinearRgb;
	/** Exposure scale mapping the neutral card to its known L*. */
	exposure: number;
	/** The card's measured linear RGB in the photo (for reporting). */
	cardLin: LinearRgb;
}

/**
 * Calibrate from a marked grey card (SPEC-073, shade-calibration.md 4/T1).
 *
 * @param cardLin the card's mean linear-light RGB in the photo.
 * @param cardRefLStar the card's known L*; 18% grey defaults to 49.5.
 */
export function calibrateGreyCard(
	cardLin: LinearRgb,
	cardRefLStar: number = GREY_CARD_L_STAR
): GreyCardCalibration {
	const m = (cardLin.r + cardLin.g + cardLin.b) / 3;
	const mean = Math.max(1e-6, m);
	const gains: LinearRgb = {
		r: mean / Math.max(1e-6, cardLin.r),
		g: mean / Math.max(1e-6, cardLin.g),
		b: mean / Math.max(1e-6, cardLin.b)
	};
	// L* -> Y for the reference card (inverse CIE lightness).
	const fy = (cardRefLStar + 16) / 116;
	const yRef = fy * fy * fy;
	return { gains, exposure: yRef / mean, cardLin };
}

/** Apply a grey-card calibration to linear-light photo RGB. */
export function applyGreyCardCalibration(lin: LinearRgb, cal: GreyCardCalibration): LinearRgb {
	return {
		r: lin.r * cal.gains.r * cal.exposure,
		g: lin.g * cal.gains.g * cal.exposure,
		b: lin.b * cal.gains.b * cal.exposure
	};
}

/** Linear-light RGB -> CIELAB (D65). */
export function linearToLab(lin: LinearRgb): Lab {
	return xyzToLab(linearToXyz(lin));
}

/** CIELAB (D65) -> linear-light RGB (may exceed gamut). */
export function labToLinear(lab: Lab): LinearRgb {
	return xyzToLinear(labToXyz(lab));
}

/** sRGB 0..255 -> linear-light RGB. */
export function srgb255ToLinear(rgb: { r: number; g: number; b: number }): LinearRgb {
	return srgbToLinear({ r: rgb.r / 255, g: rgb.g / 255, b: rgb.b / 255 });
}

/**
 * Map a library target colour back into photo space under a grey-card
 * calibration (SPEC-071 + SPEC-073): the library Lab is converted to
 * linear RGB and run through the inverse of the calibration, so the
 * render targets the colour the tab would have in this photo.
 */
export function libraryTargetToPhoto(target: Lab, cal: GreyCardCalibration): Lab {
	const lin = labToLinear(target);
	const photoLin: LinearRgb = {
		r: lin.r / (cal.gains.r * cal.exposure),
		g: lin.g / (cal.gains.g * cal.exposure),
		b: lin.b / (cal.gains.b * cal.exposure)
	};
	return linearToLab(photoLin);
}

/**
 * T2 target in photo space (shade-calibration.md 4.2, SPEC-074):
 * the in-photo reference tab plus the library offset between the
 * reference tab and the target tab.
 */
export function referenceTargetToPhoto(
	tabPhotoLab: Lab,
	referenceTab: ShadeTab,
	targetTab: ShadeTab
): Lab {
	return {
		L: tabPhotoLab.L + (targetTab.lab.L - referenceTab.lab.L),
		a: tabPhotoLab.a + (targetTab.lab.a - referenceTab.lab.a),
		b: tabPhotoLab.b + (targetTab.lab.b - referenceTab.lab.b)
	};
}

/**
 * Teeth colour expressed in library space via a reference tab
 * (shade-calibration.md 4.2): teeth_in_library =
 * teeth_in_photo - tab_in_photo + Lab_tab.
 */
export function teethToLibraryViaReference(
	teethPhotoLab: Lab,
	tabPhotoLab: Lab,
	referenceTab: ShadeTab
): Lab {
	return {
		L: teethPhotoLab.L - tabPhotoLab.L + referenceTab.lab.L,
		a: teethPhotoLab.a - tabPhotoLab.a + referenceTab.lab.a,
		b: teethPhotoLab.b - tabPhotoLab.b + referenceTab.lab.b
	};
}

/**
 * The Lab shift to render so the teeth move toward a target tab
 * (SPEC-071). The shift is computed in photo space for the active tier:
 * - T0: library differences mapped around the current nearest tab
 *   (L* scaled by the exposure scale, a* and b* applied directly, 4.1).
 * - T1: library target mapped into photo space through the inverse
 *   grey-card calibration, minus the photo teeth colour.
 * - T2/T3: in-photo reference tab plus the library offset between the
 *   reference and target tabs, minus the photo teeth colour.
 */
export function shadeShiftForTarget(args: {
	tier: AccuracyTier;
	library: ShadeLibrary;
	/** Target tab name chosen by the user. */
	targetName: string;
	/** Teeth Lab in photo space (T0 estimate). */
	teethPhotoLab: Lab;
	/** Exposure scale for the T0 L* mapping (1 when unknown). */
	exposureScale?: number;
	/** T1 calibration, when the tier is T1. */
	greyCard?: GreyCardCalibration;
	/** T2/T3: the marked tab's name and its in-photo Lab. */
	reference?: { name: string; photoLab: Lab };
}): Lab {
	const { tier, library, targetName, teethPhotoLab } = args;
	const target = tabByName(library, targetName);
	if (!target) throw new Error(`shadeShiftForTarget: unknown target tab "${targetName}"`);

	if (tier === 'T1') {
		if (!args.greyCard) throw new Error('shadeShiftForTarget: T1 needs a grey-card calibration');
		const targetPhoto = libraryTargetToPhoto(target.lab, args.greyCard);
		return {
			L: targetPhoto.L - teethPhotoLab.L,
			a: targetPhoto.a - teethPhotoLab.a,
			b: targetPhoto.b - teethPhotoLab.b
		};
	}
	if (tier === 'T2' || tier === 'T3') {
		if (!args.reference) throw new Error('shadeShiftForTarget: T2/T3 needs a reference tab');
		const refTab = tabByName(library, args.reference.name);
		if (!refTab)
			throw new Error(`shadeShiftForTarget: unknown reference tab "${args.reference.name}"`);
		const targetPhoto = referenceTargetToPhoto(args.reference.photoLab, refTab, target);
		return {
			L: targetPhoto.L - teethPhotoLab.L,
			a: targetPhoto.a - teethPhotoLab.a,
			b: targetPhoto.b - teethPhotoLab.b
		};
	}
	// T0: map library differences around the current nearest tab.
	const anchor = nearestTab(teethPhotoLab, library).tab;
	const s = args.exposureScale ?? 1;
	return {
		L: s * (target.lab.L - anchor.lab.L),
		a: target.lab.a - anchor.lab.a,
		b: target.lab.b - anchor.lab.b
	};
}

/**
 * Convert a photo-space Lab shift into renderer uniforms (SPEC-071).
 * The colour shader scales dL by the per-pixel shading normaliser
 * s = base.L / lMax, so pre-dividing by the mean scale makes the
 * rendered teeth mean move by exactly the requested shift.
 */
export function shadeUniforms(shift: Lab, sBar: number): ShadeShift {
	const scale = Math.max(1e-3, Math.min(1, sBar));
	return { dL: shift.L / scale, da: shift.a, db: shift.b };
}

/** True when a shade shift changes the render (renderer gate, SPEC-030). */
export function shadeShiftActive(shift: ShadeShift | null | undefined): boolean {
	if (!shift) return false;
	return Math.abs(shift.dL) + Math.abs(shift.da) + Math.abs(shift.db) > 1e-9;
}

/**
 * Estimated teeth Lab of the current render: base estimate plus the
 * whiteness shift and the shade shift, honouring the shader's dL
 * scaling (SPEC-072: "nearest tab name for the current render").
 */
export function renderedTeethLab(stats: TeethStats, w: number, shade: ShadeShift | null): Lab {
	const base = teethLabT0(stats);
	const sBar = shadingMeanScale(stats);
	const u: WhitenessUniforms = whitenessUniforms(w, stats.lMean, stats.bMean, stats.aMean);
	return {
		L: base.L + (u.dL + (shade?.dL ?? 0)) * sBar,
		a: base.a + u.da + (shade?.da ?? 0),
		b: base.b + u.db + (shade?.db ?? 0)
	};
}

/**
 * Nearest-tab estimate for the current render at each tier (SPEC-072).
 * T0 uses the photo estimate directly (the mapping is anchored at the
 * nearest tab, so plain CIEDE2000 gives the same answer); T1 corrects
 * the teeth colour first; T2/T3 express the teeth in library space via
 * the reference tab.
 */
export function nearestTabForRender(args: {
	tier: AccuracyTier;
	library: ShadeLibrary;
	/** Teeth Lab of the current render in photo space. */
	renderLab: Lab;
	greyCard?: GreyCardCalibration;
	reference?: { name: string; photoLab: Lab };
}): { tab: ShadeTab; distance: number } {
	const { tier, library, renderLab } = args;
	if (tier === 'T1') {
		if (!args.greyCard) throw new Error('nearestTabForRender: T1 needs a grey-card calibration');
		const corrected = linearToLab(applyGreyCardCalibration(labToLinear(renderLab), args.greyCard));
		return nearestTab(corrected, library);
	}
	if (tier === 'T2' || tier === 'T3') {
		if (!args.reference) throw new Error('nearestTabForRender: T2/T3 needs a reference tab');
		const refTab = tabByName(library, args.reference.name);
		if (!refTab)
			throw new Error(`nearestTabForRender: unknown reference tab "${args.reference.name}"`);
		const inLibrary = teethToLibraryViaReference(renderLab, args.reference.photoLab, refTab);
		return nearestTab(inLibrary, library);
	}
	return nearestTab(renderLab, library);
}

/**
 * Plain-words "between X and Y" for the current teeth (shade-calibration
 * 4.2, patient wording): the two nearest distinct tabs by CIEDE2000,
 * ordered lightest to darkest.
 */
export function betweenTabs(lab: Lab, library: ShadeLibrary): [string, string] | null {
	const ranked = library.tabs
		.map((tab) => ({ tab, d: ciede2000(lab, tab.lab) }))
		.sort((a, b) => a.d - b.d || a.tab.valueRank - b.tab.valueRank);
	const first = ranked[0]?.tab;
	const second = ranked.find((r) => r.tab.name !== first?.name)?.tab;
	if (!first || !second) return null;
	return first.valueRank <= second.valueRank
		? [first.name, second.name]
		: [second.name, first.name];
}

/** Tab names in lightness order for the picker grid (SPEC-070/071). */
export function tabNamesByLightness(library: ShadeLibrary): string[] {
	return tabsByLightness(library).map((t) => t.name);
}

/** sRGB swatch colour (0..255) for a tab, for the picker grid. */
export function tabSwatch(tab: ShadeTab): { r: number; g: number; b: number } {
	const c: Srgb = linearToSrgb(labToLinear(tab.lab));
	return {
		r: Math.round(c.r * 255),
		g: Math.round(c.g * 255),
		b: Math.round(c.b * 255)
	};
}

/** sRGB 0..1 -> CSS rgb() string for a swatch. */
export function swatchCss(tab: ShadeTab): string {
	const { r, g, b } = tabSwatch(tab);
	return `rgb(${r}, ${g}, ${b})`;
}
