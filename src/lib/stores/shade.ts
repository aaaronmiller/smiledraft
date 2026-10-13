/**
 * Shade state store (WP-13).
 *
 * SPEC-070 (selectable libraries), SPEC-071 (target tab + render shift),
 * SPEC-072 (nearest-tab readout + accuracy label), SPEC-073 (grey card),
 * SPEC-074 (reference tab), SPEC-075 (clinic libraries).
 *
 * The store holds the user's shade choices per photo; the teeth
 * statistics come from the prepared render inputs (set by the adjust
 * screen). Derived stores expose the renderer shift, the accuracy tier
 * and the readout the UI and the dentist card consume.
 */

import { derived, get, writable } from 'svelte/store';
import { BUNDLED_LIBRARIES, libraryById, nearestTab, tabByName } from '$lib/shade/libraries';
import {
	betweenTabs,
	nearestTabForRender,
	renderedTeethLab,
	shadeShiftActive,
	shadeShiftForTarget,
	shadeUniforms,
	shadingMeanScale,
	teethLabT0,
	teethToLibraryViaReference,
	type GreyCardCalibration
} from '$lib/shade/calibration';
import { type Lab } from '$lib/shade/color';
import {
	TIER_LABELS,
	type AccuracyTier,
	type ShadeLibrary,
	type ShadeShift,
	type TeethStats
} from '$lib/shade/types';
import { dialValues } from './adjust';

/** Grey-card calibration kept per photo (SPEC-073). */
export interface GreyCardState extends GreyCardCalibration {
	/** The card's measured Lab in the photo (for the confirmation UI). */
	cardPhotoLab: Lab;
}

/** Marked physical shade tab kept per photo (SPEC-074). */
export interface ReferenceTabState {
	/** Tab name in the active library. */
	name: string;
	/** The tab's measured Lab in the photo. */
	photoLab: Lab;
}

interface ShadeState {
	/** Active library id, or null when no library is selected. */
	libraryId: string | null;
	/** Target tab name, or null when the user picked none. */
	targetTab: string | null;
	greyCard: GreyCardState | null;
	referenceTab: ReferenceTabState | null;
}

const NEUTRAL_SHADE: ShadeState = {
	libraryId: null,
	targetTab: null,
	greyCard: null,
	referenceTab: null
};

export const shadeState = writable<ShadeState>({ ...NEUTRAL_SHADE });

/** SPEC-075: clinic-imported libraries for this session. */
export const clinicLibraries = writable<ShadeLibrary[]>([]);

/** Teeth statistics from the prepared render inputs (set per photo). */
export const teethStats = writable<TeethStats | null>(null);

/** All selectable libraries: bundled first, then clinic imports. */
export const allLibraries = derived(clinicLibraries, ($clinic) => [
	...BUNDLED_LIBRARIES,
	...$clinic
]);

/** The active library, or null when none is selected. */
export const activeLibrary = derived(
	[shadeState, allLibraries],
	([$state, $libs]): ShadeLibrary | null => {
		if (!$state.libraryId) return null;
		return (
			libraryById(
				$state.libraryId,
				$libs.filter((l) => l.clinic)
			) ?? null
		);
	}
);

/** Accuracy tier from the calibrations present (shade-calibration.md 4). */
export const accuracyTier = derived(
	[shadeState, activeLibrary],
	([$state, $lib]): AccuracyTier | null => {
		if (!$lib) return null;
		if ($state.referenceTab) return $lib.clinic ? 'T3' : 'T2';
		if ($state.greyCard) return 'T1';
		return 'T0';
	}
);

/** Photo-space teeth Lab (T0 estimate) for the shift computation. */
const teethPhotoLab = derived(teethStats, ($stats): Lab | null =>
	$stats ? teethLabT0($stats) : null
);

/**
 * Renderer shade shift for the current target tab (SPEC-071), or null
 * when no library/target is active. Pre-scaled for the colour shader's
 * shading normaliser.
 */
export const shadeShift = derived(
	[shadeState, activeLibrary, accuracyTier, teethPhotoLab, teethStats],
	([$state, $lib, $tier, $teeth, $stats]): ShadeShift | null => {
		if (!$lib || !$tier || !$teeth || !$stats) return null;
		if ($lib.orderingOnly) return null;
		if (!$state.targetTab || !tabByName($lib, $state.targetTab)) return null;
		const shift = shadeShiftForTarget({
			tier: $tier,
			library: $lib,
			targetName: $state.targetTab,
			teethPhotoLab: $teeth,
			greyCard: $state.greyCard ?? undefined,
			reference: $state.referenceTab
				? { name: $state.referenceTab.name, photoLab: $state.referenceTab.photoLab }
				: undefined
		});
		return shadeUniforms(shift, shadingMeanScale($stats));
	}
);

/** True when the renderer should apply a shade shift. */
export const shadeActive = derived(shadeShift, ($shift) => shadeShiftActive($shift));

/** Nearest-tab readout for the current render (SPEC-072). */
export interface ShadeReadout {
	/** Nearest tab name, e.g. "A2". */
	tabName: string;
	/** CIEDE2000 distance to the nearest tab. */
	distance: number;
	/** Accuracy label, always present when a library is active. */
	accuracy: string;
	/** Plain-words "between X and Y" for T2/T3, else null. */
	between: string | null;
	/** The active target tab name, or null. */
	targetTab: string | null;
}

export const shadeReadout = derived(
	[shadeState, activeLibrary, accuracyTier, teethStats, dialValues, shadeShift],
	([$state, $lib, $tier, $stats, $dials, $shift]): ShadeReadout | null => {
		if (!$lib || !$tier || !$stats || $lib.orderingOnly) return null;
		const renderLab = renderedTeethLab($stats, $dials.w, $shift);
		const args = {
			tier: $tier,
			library: $lib,
			renderLab,
			greyCard: $state.greyCard ?? undefined,
			reference: $state.referenceTab
				? { name: $state.referenceTab.name, photoLab: $state.referenceTab.photoLab }
				: undefined
		};
		const { tab, distance } = nearestTabForRender(args);
		let between: string | null = null;
		if (($tier === 'T2' || $tier === 'T3') && $state.referenceTab) {
			// "Between X and Y" in library space via the reference tab (4.2).
			const refTab = tabByName($lib, $state.referenceTab.name);
			if (refTab) {
				const inLibrary = teethToLibraryViaReference(
					renderLab,
					$state.referenceTab.photoLab,
					refTab
				);
				const pair = betweenTabs(inLibrary, $lib);
				if (pair) between = `between ${pair[0]} and ${pair[1]}`;
			}
		}
		return {
			tabName: tab.name,
			distance,
			accuracy: TIER_LABELS[$tier],
			between,
			targetTab: $state.targetTab
		};
	}
);

/** SPEC-070: choose the active shade library (null clears the feature). */
export function setShadeLibrary(id: string | null): void {
	shadeState.update((s) => ({
		...s,
		libraryId: id,
		// The target tab and reference tab belong to the old library.
		targetTab: null,
		referenceTab: null
	}));
}

/** SPEC-071: choose the target tab to render toward (null clears). */
export function setTargetTab(name: string | null): void {
	shadeState.update((s) => ({ ...s, targetTab: name }));
}

/** SPEC-073: store a grey-card calibration (replaces any previous one). */
export function setGreyCard(cal: GreyCardState): void {
	shadeState.update((s) => ({ ...s, greyCard: cal }));
}

/** SPEC-073: remove the grey-card calibration. */
export function clearGreyCard(): void {
	shadeState.update((s) => ({ ...s, greyCard: null }));
}

/** SPEC-074: store a marked reference tab (replaces any previous one). */
export function setReferenceTab(ref: ReferenceTabState): void {
	shadeState.update((s) => ({ ...s, referenceTab: ref }));
}

/** SPEC-074: remove the reference-tab calibration. */
export function clearReferenceTab(): void {
	shadeState.update((s) => ({ ...s, referenceTab: null }));
}

/** SPEC-075: add a validated clinic library to the picker. */
export function addClinicLibrary(library: ShadeLibrary): void {
	clinicLibraries.update((libs) => {
		if (libs.some((l) => l.id === library.id)) {
			return libs.map((l) => (l.id === library.id ? library : l));
		}
		return [...libs, library];
	});
}

/** T0 nearest tab without a render (used by the calibration UI). */
export function nearestTabT0(lab: Lab, library: ShadeLibrary): string {
	return nearestTab(lab, library).tab.name;
}

/** Clear all shade state when a new photo is accepted. */
export function resetShade(): void {
	shadeState.set({ ...NEUTRAL_SHADE });
	teethStats.set(null);
}

export function getShadeState(): ShadeState {
	return get(shadeState);
}
