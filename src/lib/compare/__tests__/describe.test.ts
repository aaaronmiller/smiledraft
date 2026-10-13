/**
 * WP-09 dial description unit tests (SPEC-035 label tables, SPEC-038
 * history labels, SPEC-041 variant names).
 */
import { describe, expect, it } from 'vitest';
import {
	describeDials,
	describeDialsLong,
	dialStepLabel,
	isNeutral,
	positionLabel
} from '$lib/compare/describe';

describe('SPEC-035 position labels', () => {
	it('SPEC-035 matches the dial tables at thresholds and midpoints', () => {
		expect(positionLabel('w', -1)).toBe('Natural');
		expect(positionLabel('w', -0.75)).toBe('Natural');
		expect(positionLabel('w', -0.25)).toBe('Subtle');
		expect(positionLabel('w', 0)).toBe('Original');
		expect(positionLabel('w', 0.75)).toBe('Bright');
		expect(positionLabel('w', 1)).toBe('Brilliant');
		expect(positionLabel('s', 0.5)).toBe('Slightly larger');
		expect(positionLabel('g', -0.5)).toBe('Slightly closer');
	});
});

describe('SPEC-038 history step labels', () => {
	it('SPEC-038 names the dial and its plain-language position', () => {
		expect(dialStepLabel('w', 1)).toBe('Whiteness: Brilliant');
		expect(dialStepLabel('s', -0.5)).toBe('Size: Slightly smaller');
		expect(dialStepLabel('g', 0)).toBe('Spacing: Original');
	});
});

describe('SPEC-041 variant descriptions', () => {
	it('SPEC-041 suggests a short name from the non-neutral dials', () => {
		expect(describeDials({ w: 0.75, s: -0.5, g: 0 })).toBe('Bright, Slightly smaller');
		expect(describeDials({ w: 0, s: 0, g: 0 })).toBe('Original');
	});

	it('SPEC-041 summarises settings in plain language for the grid', () => {
		expect(describeDialsLong({ w: 0.75, s: 0, g: 0.5 })).toBe(
			'whiteness bright, spacing slightly wider'
		);
		expect(describeDialsLong({ w: 0, s: 0, g: 0 })).toBe('Original settings');
	});

	it('SPEC-041 detects the neutral setting', () => {
		expect(isNeutral({ w: 0, s: 0, g: 0 })).toBe(true);
		expect(isNeutral({ w: 0.01, s: 0, g: 0 })).toBe(false);
	});
});
