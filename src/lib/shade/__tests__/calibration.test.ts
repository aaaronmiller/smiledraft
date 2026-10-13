/**
 * Shade calibration tests (WP-13).
 *
 * SPEC-071: render toward a target tab. SPEC-072: nearest tab + accuracy
 * label. SPEC-073: grey-card calibration under two white balances.
 * SPEC-074: reference-tab relative rendering.
 *
 * All scenes are synthetic; no photos.
 */

import { describe, expect, test } from 'vitest';
import {
	applyGreyCardCalibration,
	betweenTabs,
	calibrateGreyCard,
	libraryTargetToPhoto,
	linearToLab,
	labToLinear,
	nearestTabForRender,
	referenceTargetToPhoto,
	renderedTeethLab,
	shadeShiftActive,
	shadeShiftForTarget,
	shadeUniforms,
	shadingMeanScale,
	teethToLibraryViaReference
} from '../calibration';
import { BUNDLED_LIBRARIES, nearestTab, tabByName, tabsByLightness } from '../libraries';
import { ciede2000, labToSrgb, type Lab, type LinearRgb } from '../color';
import { TIER_LABELS } from '../types';
import { whitenessUniforms, whitenPixelReference } from '../../render/whiteness';
import { srgbToLab } from '../color';

const VC = BUNDLED_LIBRARIES[0]!;
const BLEACH = BUNDLED_LIBRARIES[1]!;

/** Synthetic teeth: near A2. */
const TEETH: Lab = { L: 74, a: 1.2, b: 18 };
const STATS = { lMean: 74, aMean: 1.2, bMean: 18, lMax: 82 };

describe('SPEC-071 shade shift math', () => {
	test('T0 shift is the mapped library difference around the nearest tab', () => {
		const shift = shadeShiftForTarget({
			tier: 'T0',
			library: VC,
			targetName: 'B1',
			teethPhotoLab: TEETH
		});
		const anchor = nearestTab(TEETH, VC).tab;
		expect(anchor.name).toBe('A2');
		const b1 = tabByName(VC, 'B1')!;
		expect(shift.L).toBeCloseTo(b1.lab.L - anchor.lab.L, 9);
		expect(shift.a).toBeCloseTo(b1.lab.a - anchor.lab.a, 9);
		expect(shift.b).toBeCloseTo(b1.lab.b - anchor.lab.b, 9);
	});

	test('T0 shift toward the nearest tab is ~zero', () => {
		const shift = shadeShiftForTarget({
			tier: 'T0',
			library: VC,
			targetName: 'A2',
			teethPhotoLab: TEETH
		});
		expect(Math.abs(shift.L) + Math.abs(shift.a) + Math.abs(shift.b)).toBeLessThan(0.5);
	});

	test('shadeUniforms pre-scales dL so the rendered mean moves by the shift', () => {
		const shift: Lab = { L: 4, a: -1, b: -3 };
		const sBar = shadingMeanScale(STATS);
		const u = shadeUniforms(shift, sBar);
		expect(u.dL * sBar).toBeCloseTo(4, 9);
		expect(u.da).toBeCloseTo(-1, 9);
		expect(u.db).toBeCloseTo(-3, 9);
	});

	test('shadeShiftActive gates the renderer colour pass', () => {
		expect(shadeShiftActive(null)).toBe(false);
		expect(shadeShiftActive(undefined)).toBe(false);
		expect(shadeShiftActive({ dL: 0, da: 0, db: 0 })).toBe(false);
		expect(shadeShiftActive({ dL: 0.5, da: 0, db: 0 })).toBe(true);
	});

	test('renderedTeethLab honours the whiteness + shade shifts', () => {
		const rendered = renderedTeethLab(STATS, 0, { dL: 2, da: 0.5, db: -1 });
		const sBar = shadingMeanScale(STATS);
		expect(rendered.L).toBeCloseTo(74 + 2 * sBar, 9);
		expect(rendered.a).toBeCloseTo(1.2 + 0.5, 9);
		expect(rendered.b).toBeCloseTo(18 - 1, 9);
	});

	test('unknown target tab throws', () => {
		expect(() =>
			shadeShiftForTarget({ tier: 'T0', library: VC, targetName: 'Z9', teethPhotoLab: TEETH })
		).toThrow(/unknown target tab/);
	});
});

describe('SPEC-071 monotonic renders in lightness order (CPU mirror of the shader)', () => {
	/** Render one uniform teeth patch toward a tab; return the mean L*. */
	function renderMeanL(library: typeof VC, targetName: string): number {
		const shift = shadeShiftForTarget({
			tier: 'T0',
			library,
			targetName,
			teethPhotoLab: TEETH
		});
		const sBar = shadingMeanScale(STATS);
		const uniforms = whitenessUniforms(0, STATS.lMean, STATS.bMean, STATS.aMean);
		const shade = shadeUniforms(shift, sBar);
		// 8x8 patch with slight per-pixel variation, like real enamel.
		let lSum = 0;
		let n = 0;
		for (let i = 0; i < 64; i++) {
			const base: Lab = {
				L: TEETH.L + ((i * 37) % 7) - 3,
				a: TEETH.a + ((i * 53) % 5) * 0.2 - 0.5,
				b: TEETH.b + ((i * 29) % 5) * 0.4 - 1
			};
			const px = whitenPixelReference(
				{ r: 190, g: 170, b: 140 },
				base,
				uniforms,
				STATS.lMax,
				shade
			);
			lSum += srgbToLab({ r: px.r / 255, g: px.g / 255, b: px.b / 255 }).L;
			n++;
		}
		return lSum / n;
	}

	for (const lib of [VC, BLEACH]) {
		test(`lightness order renders monotonically (${lib.name})`, () => {
			const means = tabsByLightness(lib).map((t) => ({
				name: t.name,
				l: renderMeanL(lib, t.name)
			}));
			for (let i = 1; i < means.length; i++) {
				expect(means[i]!.l, `${means[i - 1]!.name} -> ${means[i]!.name}`).toBeLessThanOrEqual(
					means[i - 1]!.l + 0.5
				);
			}
		});
	}
});

describe('SPEC-072 accuracy labels', () => {
	test('tier labels are the specified strings', () => {
		expect(TIER_LABELS.T0).toBe('Approximate (no calibration)');
		expect(TIER_LABELS.T1).toBe('Light-corrected (grey card)');
		expect(TIER_LABELS.T2).toBe('Calibrated to tab');
		expect(TIER_LABELS.T3).toBe('Calibrated to tab (clinic library)');
	});

	test('nearestTabForRender T0 names the tab the render moved toward', () => {
		// Render toward B1 from A2-like teeth: the readout should name B1.
		const shift = shadeShiftForTarget({
			tier: 'T0',
			library: VC,
			targetName: 'B1',
			teethPhotoLab: TEETH
		});
		const sBar = shadingMeanScale(STATS);
		const renderLab = renderedTeethLab(STATS, 0, shadeUniforms(shift, sBar));
		const { tab } = nearestTabForRender({ tier: 'T0', library: VC, renderLab });
		expect(tab.name).toBe('B1');
	});

	test('betweenTabs names the two nearest tabs lightest-first', () => {
		const pair = betweenTabs({ L: 73, a: 0.5, b: 16 }, VC);
		expect(pair).not.toBeNull();
		const [a, b] = pair!;
		const ta = tabByName(VC, a)!;
		const tb = tabByName(VC, b)!;
		expect(ta.valueRank).toBeLessThan(tb.valueRank);
	});
});

describe('SPEC-073 grey card under two white balances', () => {
	const TRUE_TEETH: Lab = { L: 73.8, a: 1.1, b: 18.2 }; // A2
	const CARD_LAB: Lab = { L: 49.5, a: 0, b: 0 }; // 18% grey

	/** Diagonal white-balance gains in linear RGB, as a camera applies. */
	function applyWB(lin: LinearRgb, gains: LinearRgb): LinearRgb {
		return { r: lin.r * gains.r, g: lin.g * gains.g, b: lin.b * gains.b };
	}

	/** Deterministic ±0.5% measurement noise on the card reading. */
	function noisy(lin: LinearRgb, seed: number): LinearRgb {
		const n = (c: number): number => {
			const s = Math.sin(seed * 12.9898 + c * 78.233) * 43758.5453;
			return 1 + 0.005 * (s - Math.floor(s) - 0.5) * 2;
		};
		return { r: lin.r * n(1), g: lin.g * n(2), b: lin.b * n(3) };
	}

	function estimateNearestTab(wb: LinearRgb, seed: number): string {
		const teethLin = labToLinear(TRUE_TEETH);
		const cardLin = labToLinear(CARD_LAB);
		const teethPhoto = applyWB(teethLin, wb);
		const cardPhoto = noisy(applyWB(cardLin, wb), seed);
		const cal = calibrateGreyCard(cardPhoto);
		// The calibration recovers the neutral card: gains neutralise,
		// exposure maps to the known L*.
		const correctedCard = linearToLab(applyGreyCardCalibration(cardPhoto, cal));
		expect(correctedCard.L).toBeCloseTo(49.5, 0);
		expect(Math.hypot(correctedCard.a, correctedCard.b)).toBeLessThan(1.5);
		const correctedTeeth = linearToLab(applyGreyCardCalibration(teethPhoto, cal));
		return nearestTab(correctedTeeth, VC).tab.name;
	}

	test('warm and cool white balances land within one tab', () => {
		const warm: LinearRgb = { r: 1.35, g: 1.0, b: 0.62 };
		const cool: LinearRgb = { r: 0.68, g: 1.0, b: 1.38 };
		const warmTab = estimateNearestTab(warm, 1);
		const coolTab = estimateNearestTab(cool, 2);
		const warmRank = tabByName(VC, warmTab)!.valueRank;
		const coolRank = tabByName(VC, coolTab)!.valueRank;
		expect(Math.abs(warmRank - coolRank)).toBeLessThanOrEqual(1);
	});

	test('the corrected teeth land near the true colour', () => {
		const wb: LinearRgb = { r: 1.35, g: 1.0, b: 0.62 };
		const teethLin = labToLinear(TRUE_TEETH);
		const cardLin = labToLinear(CARD_LAB);
		const cal = calibrateGreyCard(noisy(applyWB(cardLin, wb), 7));
		const corrected = linearToLab(applyGreyCardCalibration(applyWB(teethLin, wb), cal));
		expect(ciede2000(corrected, TRUE_TEETH)).toBeLessThan(1.5);
	});

	test('libraryTargetToPhoto inverts the calibration', () => {
		const wb: LinearRgb = { r: 1.35, g: 1.0, b: 0.62 };
		const cardLin = labToLinear(CARD_LAB);
		const cal = calibrateGreyCard(applyWB(cardLin, wb));
		const target = tabByName(VC, 'B1')!.lab;
		const inPhoto = libraryTargetToPhoto(target, cal);
		// Correcting the in-photo target recovers the library colour.
		const back = linearToLab(applyGreyCardCalibration(labToLinear(inPhoto), cal));
		expect(ciede2000(back, target)).toBeLessThan(0.5);
	});
});

describe('SPEC-074 reference tab relative rendering', () => {
	test('target = the reference tab renders the in-photo tab colour', () => {
		const refName = 'A2';
		const refLib = tabByName(VC, refName)!;
		// In-photo tab measurement: close to the library value, shifted by the light.
		const tabPhoto: Lab = { L: 74.5, a: 1.5, b: 19.0 };
		const teethPhoto: Lab = { L: 70, a: 2, b: 20 };
		const targetPhoto = referenceTargetToPhoto(tabPhoto, refLib, refLib);
		expect(targetPhoto).toEqual(tabPhoto);

		const shift = shadeShiftForTarget({
			tier: 'T2',
			library: VC,
			targetName: refName,
			teethPhotoLab: teethPhoto,
			reference: { name: refName, photoLab: tabPhoto }
		});
		expect(shift.L).toBeCloseTo(4.5, 9);

		// Render a uniform teeth patch; the mean must match the in-photo
		// tab within the perceptibility threshold (0.8 CIEDE2000).
		const stats = { lMean: 70, aMean: 2, bMean: 20, lMax: 78 };
		const sBar = shadingMeanScale(stats);
		const uniforms = whitenessUniforms(0, stats.lMean, stats.bMean, stats.aMean);
		const shade = shadeUniforms(shift, sBar);
		// Zero-detail patch: the pixel's own Lab equals the base Lab.
		const srgb = labToSrgb(teethPhoto);
		const px = whitenPixelReference(
			{ r: srgb.r * 255, g: srgb.g * 255, b: srgb.b * 255 },
			teethPhoto,
			uniforms,
			stats.lMax,
			shade
		);
		const rendered = srgbToLab({ r: px.r / 255, g: px.g / 255, b: px.b / 255 });
		expect(ciede2000(rendered, tabPhoto)).toBeLessThan(0.8);
	});

	test('teeth expressed in library space via the reference tab', () => {
		const refLib = tabByName(VC, 'A2')!;
		const tabPhoto: Lab = { L: 74.5, a: 1.5, b: 19.0 };
		const teethPhoto: Lab = { L: 74.5, a: 1.5, b: 19.0 }; // teeth match the tab exactly
		const inLibrary = teethToLibraryViaReference(teethPhoto, tabPhoto, refLib);
		expect(inLibrary.L).toBeCloseTo(refLib.lab.L, 9);
		const { tab } = nearestTab(inLibrary, VC);
		expect(tab.name).toBe('A2');
	});

	test('T2 nearest-tab uses the relative method', () => {
		const refLib = tabByName(VC, 'A2')!;
		const tabPhoto: Lab = { L: 74.5, a: 1.5, b: 19.0 };
		const renderLab: Lab = { L: 72, a: 1.8, b: 20.5 };
		const { tab } = nearestTabForRender({
			tier: 'T2',
			library: VC,
			renderLab,
			reference: { name: 'A2', photoLab: tabPhoto }
		});
		// In library space: 72-74.5+73.8 = 71.3, 1.8-1.5+1.1 = 1.4, 20.5-19+18.2 = 19.7.
		const expected = nearestTab({ L: 71.3, a: 1.4, b: 19.7 }, VC).tab.name;
		expect(tab.name).toBe(expected);
		expect(refLib.name).toBe('A2');
	});
});
