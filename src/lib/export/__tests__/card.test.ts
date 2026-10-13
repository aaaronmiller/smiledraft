/**
 * SPEC-051/SPEC-054/SPEC-101: dentist card layout and copy.
 *
 * The card carries before/after full face + mouth close-up, plain-language
 * settings, the shade name when a library is active, the date and the
 * visual-aid statement. The mouth-only variant omits the face rows.
 */
import { describe, expect, test } from 'vitest';
import { CARD_H, CARD_W, describeSettings, layoutCard, shadeLine, wrapText } from '../card';
import { dentistCard } from '$lib/copy/strings';

describe('SPEC-051 layoutCard', () => {
	test('SPEC-051 full card has four image slots within bounds', () => {
		const layout = layoutCard({ mouthOnly: false, shade: null, date: '13 Oct 2026' });
		expect(layout.width).toBe(CARD_W);
		expect(layout.height).toBe(CARD_H);
		expect(layout.images).toHaveLength(4);
		for (const slot of layout.images) {
			expect(slot.x).toBeGreaterThanOrEqual(0);
			expect(slot.y).toBeGreaterThanOrEqual(0);
			expect(slot.x + slot.w).toBeLessThanOrEqual(CARD_W);
			expect(slot.y + slot.h).toBeLessThanOrEqual(CARD_H);
		}
		const kinds = layout.images.map((s) => `${s.column}-${s.kind}`);
		expect(kinds).toContain('before-face');
		expect(kinds).toContain('after-face');
		expect(kinds).toContain('before-mouth');
		expect(kinds).toContain('after-mouth');
	});

	test('SPEC-054 mouth-only card has no face slots', () => {
		const layout = layoutCard({ mouthOnly: true, shade: null, date: '13 Oct 2026' });
		expect(layout.images).toHaveLength(2);
		expect(layout.images.every((s) => s.kind === 'mouth')).toBe(true);
		expect(layout.mouthOnly).toBe(true);
		// The mouth row moves up to fill the freed space.
		const full = layoutCard({ mouthOnly: false, shade: null, date: '13 Oct 2026' });
		const mouthFull = full.images.find((s) => s.kind === 'mouth' && s.column === 'before')!;
		const mouthOnlySlot = layout.images.find((s) => s.column === 'before')!;
		expect(mouthOnlySlot.y).toBeLessThan(mouthFull.y);
	});

	test('SPEC-101 disclaimer block sits inside the card', () => {
		for (const mouthOnly of [false, true]) {
			const layout = layoutCard({ mouthOnly, shade: null, date: '13 Oct 2026' });
			expect(layout.disclaimer.y).toBeGreaterThan(0);
			expect(layout.disclaimer.y).toBeLessThan(CARD_H - 60);
			expect(layout.disclaimer.x + layout.disclaimer.maxWidth).toBeLessThanOrEqual(CARD_W);
		}
	});

	test('SPEC-051 shade block appears only when a shade is given', () => {
		const withShade = layoutCard({
			mouthOnly: false,
			shade: { name: 'A2', accuracy: 'approximate' },
			date: '13 Oct 2026'
		});
		const withoutShade = layoutCard({ mouthOnly: false, shade: null, date: '13 Oct 2026' });
		expect(withShade.shade).not.toBeNull();
		expect(withoutShade.shade).toBeNull();
		// The disclaimer moves down to make room for the shade line.
		expect(withShade.disclaimer.y).toBeGreaterThan(withoutShade.disclaimer.y);
	});
});

describe('SPEC-051 describeSettings', () => {
	test('SPEC-051 settings render in plain language with labels', () => {
		const lines = describeSettings({ w: 0.4, s: -0.2, g: 0 });
		expect(lines).toHaveLength(3);
		// 0.4 whiteness -> 'Bright' per the mockup label table.
		expect(lines[0]).toBe('Whiteness: Bright');
		expect(lines[1]).toBe('Size: Slightly smaller');
		expect(lines[2]).toBe('Spacing: Original');
	});

	test('SPEC-051 neutral dials read as the original', () => {
		const lines = describeSettings({ w: 0, s: 0, g: 0 });
		expect(lines).toEqual(['Whiteness: Original', 'Size: Original', 'Spacing: Original']);
	});
});

describe('SPEC-051 shadeLine', () => {
	test('SPEC-051 shade line names the tab and its accuracy', () => {
		const line = shadeLine({ name: 'A2', accuracy: 'approximate' });
		expect(line).toContain('A2');
		expect(line).toContain('approximate');
	});

	test('SPEC-051 no shade line when no library is active', () => {
		expect(shadeLine(null)).toBeNull();
	});
});

describe('SPEC-051 wrapText', () => {
	const measure = (s: string): number => s.length * 10;

	test('SPEC-051 wraps at word boundaries within the width', () => {
		const lines = wrapText('one two three four five', 90, measure);
		expect(lines.length).toBeGreaterThan(1);
		for (const line of lines) expect(measure(line)).toBeLessThanOrEqual(90);
		expect(lines.join(' ')).toBe('one two three four five');
	});

	test('SPEC-051 the disclaimer wraps to a few short lines', () => {
		const lines = wrapText(dentistCard.disclaimer, 1620, measure);
		expect(lines.length).toBeGreaterThanOrEqual(1);
		expect(lines.length).toBeLessThanOrEqual(4);
	});
});
