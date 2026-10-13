/**
 * Shade store tests (WP-13).
 *
 * SPEC-070 (library selection), SPEC-071 (target tab -> renderer shift),
 * SPEC-072 (nearest-tab readout + accuracy label always present),
 * SPEC-073/074 (tier derivation from calibrations), SPEC-075 (clinic
 * library in the picker).
 */
import { beforeEach, describe, expect, test } from 'vitest';
import { get } from 'svelte/store';
import {
	accuracyTier,
	activeLibrary,
	addClinicLibrary,
	allLibraries,
	clearGreyCard,
	clearReferenceTab,
	resetShade,
	setGreyCard,
	setReferenceTab,
	setShadeLibrary,
	setTargetTab,
	shadeActive,
	shadeReadout,
	shadeShift,
	shadeState,
	teethStats
} from '../shade';
import { importClinicLibrary } from '$lib/shade/import';
import { calibrateGreyCard, srgb255ToLinear } from '$lib/shade/calibration';

const STATS = { lMean: 74, aMean: 1.2, bMean: 18, lMax: 82 };

beforeEach(() => {
	resetShade();
});

describe('SPEC-070 library selection', () => {
	test('no library active by default', () => {
		expect(get(activeLibrary)).toBeNull();
		expect(get(shadeReadout)).toBeNull();
		expect(get(shadeShift)).toBeNull();
	});

	test('selecting the VITA Classical library activates T0', () => {
		setShadeLibrary('vita-classical-dias2023');
		expect(get(activeLibrary)?.name).toBe('VITA Classical');
		expect(get(accuracyTier)).toBe('T0');
	});

	test('switching libraries clears the target and reference tab', () => {
		setShadeLibrary('vita-classical-dias2023');
		setTargetTab('A2');
		setReferenceTab({ name: 'A2', photoLab: { L: 74, a: 1, b: 18 } });
		setShadeLibrary('vita-bleach-dias2023');
		expect(get(shadeState).targetTab).toBeNull();
		expect(get(shadeState).referenceTab).toBeNull();
	});

	test('SPEC-075: an imported clinic library appears in the picker', () => {
		const lib = importClinicLibrary(
			JSON.stringify({
				format: 'smiledraft-shade-library',
				version: 1,
				id: 'clinic-test',
				name: 'Clinic test',
				tabs: [{ name: 'A1', lab: [72, 1, 18] }]
			})
		);
		addClinicLibrary(lib);
		const ids = get(allLibraries).map((l) => l.id);
		expect(ids).toContain('clinic-test');
		setShadeLibrary('clinic-test');
		expect(get(activeLibrary)?.clinic).toBe(true);
	});
});

describe('SPEC-071 target tab renders a shift', () => {
	test('no shift without teeth stats or target', () => {
		setShadeLibrary('vita-classical-dias2023');
		expect(get(shadeShift)).toBeNull();
		teethStats.set(STATS);
		expect(get(shadeShift)).toBeNull();
		expect(get(shadeActive)).toBe(false);
	});

	test('picking a tab produces an active shift', () => {
		setShadeLibrary('vita-classical-dias2023');
		teethStats.set(STATS);
		setTargetTab('B1');
		const shift = get(shadeShift);
		expect(shift).not.toBeNull();
		expect(get(shadeActive)).toBe(true);
		// B1 is lighter and less yellow than A2-like teeth.
		expect(shift!.dL).toBeGreaterThan(0);
		expect(shift!.db).toBeLessThan(0);
	});

	test('clearing the target clears the shift', () => {
		setShadeLibrary('vita-classical-dias2023');
		teethStats.set(STATS);
		setTargetTab('B1');
		setTargetTab(null);
		expect(get(shadeShift)).toBeNull();
	});
});

describe('SPEC-072 readout always shows the accuracy level', () => {
	test('T0 readout names the nearest tab with the approximate label', () => {
		setShadeLibrary('vita-classical-dias2023');
		teethStats.set(STATS);
		const readout = get(shadeReadout)!;
		expect(readout).not.toBeNull();
		expect(readout.tabName).toBe('A2');
		expect(readout.accuracy).toBe('Approximate (no calibration)');
		expect(readout.between).toBeNull();
	});

	test('SPEC-073 grey card moves the tier to T1 with the light-corrected label', () => {
		setShadeLibrary('vita-classical-dias2023');
		teethStats.set(STATS);
		const cal = calibrateGreyCard(srgb255ToLinear({ r: 128, g: 120, b: 110 }));
		setGreyCard({ ...cal, cardPhotoLab: { L: 50, a: 1, b: 2 } });
		expect(get(accuracyTier)).toBe('T1');
		expect(get(shadeReadout)!.accuracy).toBe('Light-corrected (grey card)');
		clearGreyCard();
		expect(get(accuracyTier)).toBe('T0');
	});

	test('SPEC-074 reference tab moves the tier to T2 and reports between', () => {
		setShadeLibrary('vita-classical-dias2023');
		teethStats.set(STATS);
		setReferenceTab({ name: 'A2', photoLab: { L: 74, a: 1.2, b: 18 } });
		expect(get(accuracyTier)).toBe('T2');
		const readout = get(shadeReadout)!;
		expect(readout.accuracy).toBe('Calibrated to tab');
		expect(readout.between).toMatch(/^between \S+ and \S+$/);
		clearReferenceTab();
		expect(get(accuracyTier)).toBe('T0');
	});

	test('clinic library + reference tab is T3', () => {
		const lib = importClinicLibrary(
			JSON.stringify({
				format: 'smiledraft-shade-library',
				version: 1,
				id: 'clinic-t3',
				name: 'Clinic T3',
				tabs: [
					{ name: 'A1', lab: [76, 0, 14] },
					{ name: 'A2', lab: [73, 1, 18] }
				]
			})
		);
		addClinicLibrary(lib);
		setShadeLibrary('clinic-t3');
		teethStats.set(STATS);
		setReferenceTab({ name: 'A1', photoLab: { L: 76, a: 0, b: 14 } });
		expect(get(accuracyTier)).toBe('T3');
		expect(get(shadeReadout)!.accuracy).toBe('Calibrated to tab (clinic library)');
	});

	test('resetShade clears everything', () => {
		setShadeLibrary('vita-classical-dias2023');
		teethStats.set(STATS);
		setTargetTab('B1');
		resetShade();
		expect(get(activeLibrary)).toBeNull();
		expect(get(shadeShift)).toBeNull();
		expect(get(shadeReadout)).toBeNull();
		expect(get(teethStats)).toBeNull();
	});
});
