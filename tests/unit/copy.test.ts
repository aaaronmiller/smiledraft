/**
 * SPEC-100: all user-facing messages use plain language; banned technical
 * terms (mask, segmentation, model, inference, landmark, pixel, tensor) and
 * em dashes must not appear. This test scans the compiled copy module itself.
 */
import { expect, test } from 'vitest';
import { BANNED_TERMS } from '../../src/lib/copy/banned';
import * as strings from '../../src/lib/copy/strings';

function collectText(value: unknown, out: string[] = []): string[] {
	if (typeof value === 'string') out.push(value);
	else if (Array.isArray(value)) value.forEach((v) => collectText(v, out));
	else if (value && typeof value === 'object')
		Object.values(value).forEach((v) => collectText(v, out));
	return out;
}

const EM_DASH = '—';

test('SPEC-100 no user-facing string contains a banned technical term', () => {
	const texts = collectText(strings);
	expect(texts.length).toBeGreaterThan(0);
	for (const text of texts) {
		for (const term of BANNED_TERMS) {
			const re = new RegExp(`\\b${term}s?\\b`, 'i');
			expect(re.test(text), `"${text}" contains banned term "${term}"`).toBe(false);
		}
	}
});

test('SPEC-100 no user-facing string contains an em dash', () => {
	const texts = collectText(strings);
	for (const text of texts) {
		expect(text.includes(EM_DASH), `"${text}" contains an em dash`).toBe(false);
	}
});

test('SPEC-100 the banned-term list matches the spec', () => {
	expect([...BANNED_TERMS].sort()).toEqual(
		['inference', 'landmark', 'mask', 'model', 'pixel', 'segmentation', 'tensor'].sort()
	);
});
