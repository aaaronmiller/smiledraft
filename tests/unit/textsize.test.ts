/**
 * SPEC-093 text size: the user can choose a larger text size, persisted and
 * applied as a data attribute so the --fs multiplier scales every control.
 */
// @vitest-environment happy-dom
import { beforeEach, expect, test, vi } from 'vitest';
import { get } from 'svelte/store';

let textSizeModule: typeof import('../../src/lib/stores/textsize');

beforeEach(async () => {
	vi.resetModules();
	localStorage.clear();
	document.documentElement.removeAttribute('data-textsize');
	textSizeModule = await import('../../src/lib/stores/textsize');
});

test('SPEC-093 default text size is normal', () => {
	expect(get(textSizeModule.textSize)).toBe('normal');
});

test('SPEC-093 toggle switches to larger and remembers the choice', () => {
	textSizeModule.toggleTextSize();
	expect(get(textSizeModule.textSize)).toBe('large');
	expect(localStorage.getItem('smiledraft.textsize')).toBe('large');
	expect(document.documentElement.dataset.textsize).toBe('large');
});
