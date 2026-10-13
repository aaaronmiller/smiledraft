/**
 * Shade library types (WP-13).
 *
 * SPEC-070: selectable shade libraries of named tabs with reference
 * colour values, the source of those values, and a lightest-to-darkest
 * ordering (valueRank). SPEC-072/073/074: accuracy tiers. SPEC-075:
 * clinic-imported libraries (design.md 5.3).
 *
 * Per shade-calibration.md section 5, bundled values are never invented:
 * each tab cites a source id from the library's `sources` list.
 */

import type { Lab } from './color';

/** One published measurement backing a tab's Lab value. */
export interface ShadeSource {
	/** Stable id referenced by tabs. */
	id: string;
	/** Full citation: publication, table, and what was measured. */
	citation: string;
	/** Measuring device, e.g. "SpectroShade Micro (MHT, Bologna, Italy)". */
	device: string;
	/** Illuminant the values are reported under (or "not stated"). */
	illuminant: string;
	/** How the numbers were obtained, when the source says. */
	method?: string;
}

/** One named shade tab with its reference colour. */
export interface ShadeTab {
	/** Tab name as printed on the guide, e.g. "A2". */
	name: string;
	/** Reference CIELAB (D65) from the cited source. */
	lab: Lab;
	/**
	 * Lightness order, 1 = lightest. Derived from the library's own
	 * measured L* (descending) so that selecting tabs in this order
	 * renders monotonically lighter (SPEC-071).
	 */
	valueRank: number;
	/** Id into the library's `sources` list (SPEC-070: every value cited). */
	source: string;
}

/**
 * A selectable shade library (SPEC-070). Bundled libraries ship as JSON
 * under `src/lib/shade/data/`; clinic libraries arrive via SPEC-075
 * import and carry `clinic: true`.
 */
export interface ShadeLibrary {
	/** Stable id, e.g. "vita-classical-dias2023". */
	id: string;
	/** Display name, e.g. "VITA Classical". */
	name: string;
	/** Guide manufacturer, or null when unknown. */
	manufacturer: string | null;
	illuminant: string;
	observer: string;
	tabs: ShadeTab[];
	sources: ShadeSource[];
	/**
	 * True when the library ships ordering only (no citable Lab table
	 * found): T2 relative rendering still works, T0 nearest-tab does not.
	 * Neither bundled library uses this; it exists for future guides.
	 */
	orderingOnly?: boolean;
	/** True for SPEC-075 clinic-imported libraries. */
	clinic?: boolean;
	/** Why the valueRank order is what it is (shown in the picker). */
	valueRankNote?: string;
}

/**
 * Per-frame shade shift added to the whiteness uniforms by the renderer
 * (SPEC-071). dL is pre-scaled for the colour shader's shading
 * normaliser: rendered mean L* moves by dL * (baseLMean / baseLMax).
 */
export interface ShadeShift {
	dL: number;
	da: number;
	db: number;
}

/** Accuracy tiers from shade-calibration.md section 4. */
export type AccuracyTier = 'T0' | 'T1' | 'T2' | 'T3';

/** User-facing accuracy labels (SPEC-072, shade-calibration.md 4). */
export const TIER_LABELS: Record<AccuracyTier, string> = {
	T0: 'Approximate (no calibration)',
	T1: 'Light-corrected (grey card)',
	T2: 'Calibrated to tab',
	T3: 'Calibrated to tab (clinic library)'
};

/**
 * CIEDE2000 thresholds used across the shade feature, from the dental
 * colour literature (shade-calibration.md section 3; Dias et al. 2023).
 */
export const PERCEPTIBILITY_DE00 = 0.8;
export const ACCEPTABILITY_DE00 = 1.8;

/** Reference L* of a neutral 18% grey card (CIE L* of Y = 0.18). */
export const GREY_CARD_L_STAR = 49.5;

/** Mean teeth Lab estimated from the render inputs (base layer, T0). */
export interface TeethStats {
	lMean: number;
	aMean: number;
	bMean: number;
	lMax: number;
}
