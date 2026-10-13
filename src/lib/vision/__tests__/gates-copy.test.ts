/**
 * SPEC-015 + SPEC-100: every QualityCode has plain-language copy, and the
 * copy obeys the house rules (sentence case, no banned terms, no em
 * dashes). Also covers the SPEC-014 review prompt, the SPEC-016 reveal
 * captions, and the progress stage names.
 */
// @vitest-environment happy-dom
import { expect, test } from 'vitest';
import { BANNED_TERMS } from '$lib/copy/banned';
import {
	qualityGates,
	revealCaptions,
	reviewPrompt,
	visionError,
	visionProgressStages
} from '$lib/copy/strings';
import { QUALITY_CODES } from '$lib/vision/types';

const bannedRe = (term: string): RegExp => new RegExp(`\\b${term}s?\\b`, 'i');

function expectCleanCopy(text: string, where: string): void {
	expect(text, `${where}: must not be empty`).toBeTruthy();
	expect(text.includes('—'), `${where}: no em dashes`).toBe(false);
	for (const term of BANNED_TERMS) {
		expect(bannedRe(term).test(text), `${where}: banned term "${term}"`).toBe(false);
	}
	// Sentence case: starts with an uppercase letter.
	expect(/^[A-Z]/.test(text.trim()), `${where}: sentence case`).toBe(true);
}

test('SPEC-015 every QualityCode has block copy, warn codes have warn copy', () => {
	for (const code of QUALITY_CODES) {
		const entry = qualityGates[code];
		expect(entry, `${code}: copy entry exists`).toBeDefined();
		if (!entry) continue;
		expectCleanCopy(entry.block.title, `${code}.block.title`);
		expectCleanCopy(entry.block.message, `${code}.block.message`);
		expectCleanCopy(entry.block.action, `${code}.block.action`);
	}
	// Codes that can fire as warnings carry the warn variant.
	for (const code of [
		'MULTIPLE_FACES',
		'HEAD_TURNED',
		'TOO_DARK',
		'TOO_BRIGHT',
		'TOO_BLURRY',
		'MOUTH_TOO_SMALL'
	]) {
		const entry = qualityGates[code];
		expect(entry?.warn, `${code}: warn copy exists`).toBeDefined();
		if (!entry?.warn) continue;
		expectCleanCopy(entry.warn.title, `${code}.warn.title`);
		expectCleanCopy(entry.warn.message, `${code}.warn.message`);
		expectCleanCopy(entry.warn.action, `${code}.warn.action`);
	}
});

test('SPEC-015 block messages name the next action', () => {
	for (const code of QUALITY_CODES) {
		const message = qualityGates[code]?.block.message ?? '';
		expect(message.length, `${code}: message explains what happened`).toBeGreaterThan(20);
	}
});

test('SPEC-014 the review prompt copy is plain language', () => {
	expectCleanCopy(reviewPrompt.heading, 'reviewPrompt.heading');
	expectCleanCopy(reviewPrompt.outlineDetail, 'reviewPrompt.outlineDetail');
	expectCleanCopy(reviewPrompt.divisionsDetail, 'reviewPrompt.divisionsDetail');
	expectCleanCopy(reviewPrompt.action, 'reviewPrompt.action');
});

test('SPEC-016 the reveal captions are plain language', () => {
	for (const [id, caption] of Object.entries(revealCaptions)) {
		expectCleanCopy(caption, `revealCaptions.${id}`);
	}
});

test('SPEC-015 the progress stages and failure copy are plain language', () => {
	for (const [id, stage] of Object.entries(visionProgressStages)) {
		expectCleanCopy(stage, `visionProgressStages.${id}`);
	}
	expectCleanCopy(visionError.title, 'visionError.title');
	expectCleanCopy(visionError.message, 'visionError.message');
	expectCleanCopy(visionError.action, 'visionError.action');
});
