/**
 * Dial labels and plain-language descriptions (WP-09).
 *
 * The three label tables are the product dial tables from the adjust
 * screen (SPEC-035); they live here so the history list, variant names
 * and the variant grid describe dial positions with exactly the words
 * the dials show. Unit-tested in
 * src/lib/compare/__tests__/describe.test.ts.
 */

import { labelFor, type LabelStep } from '$lib/components/dial';
import type { DialValues } from '$lib/stores/adjust';

/** Dial keys in display order. */
export const DIAL_KEYS = ['w', 's', 'g'] as const;

export type DialKey = (typeof DIAL_KEYS)[number];

/** Plain-language dial names, matching the dial headings. */
export const DIAL_NAMES: Record<DialKey, string> = {
	w: 'Whiteness',
	s: 'Size',
	g: 'Spacing'
};

/** Ascending [threshold, text] tables (SPEC-035). */
export const WHITENESS_LABELS: readonly LabelStep[] = [
	[-1, 'Natural'],
	[-0.5, 'Subtle'],
	[0, 'Original'],
	[0.5, 'Bright'],
	[1, 'Brilliant']
];

export const SIZE_LABELS: readonly LabelStep[] = [
	[-1, 'Smaller'],
	[-0.5, 'Slightly smaller'],
	[0, 'Original'],
	[0.5, 'Slightly larger'],
	[1, 'Larger']
];

export const SPACING_LABELS: readonly LabelStep[] = [
	[-1, 'Closer'],
	[-0.5, 'Slightly closer'],
	[0, 'Original'],
	[0.5, 'Slightly wider'],
	[1, 'Wider']
];

const LABEL_TABLES: Record<DialKey, readonly LabelStep[]> = {
	w: WHITENESS_LABELS,
	s: SIZE_LABELS,
	g: SPACING_LABELS
};

/** The plain-language position label for one dial, e.g. "Bright". */
export function positionLabel(key: DialKey, value: number): string {
	return labelFor(LABEL_TABLES[key], value);
}

/**
 * History/variant label for one dial, e.g. "Whiteness: Bright"
 * (SPEC-038: the history list names what changed).
 */
export function dialStepLabel(key: DialKey, value: number): string {
	return `${DIAL_NAMES[key]}: ${positionLabel(key, value)}`;
}

/** True when every dial sits at neutral. */
export function isNeutral(v: DialValues): boolean {
	return v.w === 0 && v.s === 0 && v.g === 0;
}

/**
 * Short plain-language summary of a dial setting, used as the suggested
 * variant name, e.g. "Bright, slightly larger". Returns "Original"
 * when every dial is neutral (SPEC-041).
 */
export function describeDials(v: DialValues): string {
	const parts: string[] = [];
	for (const key of DIAL_KEYS) {
		if (v[key] !== 0) parts.push(positionLabel(key, v[key]));
	}
	return parts.length > 0 ? parts.join(', ') : 'Original';
}

/**
 * Long plain-language summary for the variant grid cards, e.g.
 * "Whiteness bright, size slightly larger". Returns "Original settings"
 * when every dial is neutral.
 */
export function describeDialsLong(v: DialValues): string {
	const parts: string[] = [];
	for (const key of DIAL_KEYS) {
		if (v[key] !== 0)
			parts.push(`${DIAL_NAMES[key].toLowerCase()} ${positionLabel(key, v[key]).toLowerCase()}`);
	}
	return parts.length > 0 ? parts.join(', ') : 'Original settings';
}
