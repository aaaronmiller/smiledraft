/**
 * SPEC-090 theme stores: default dark, toggle remembered in localStorage,
 * data-theme attribute applied before paint.
 */
// @vitest-environment happy-dom
import { beforeEach, expect, test, vi } from 'vitest';
import { get } from 'svelte/store';

let themeModule: typeof import('../../src/lib/stores/theme');

beforeEach(async () => {
	vi.resetModules();
	localStorage.clear();
	document.documentElement.removeAttribute('data-theme');
	themeModule = await import('../../src/lib/stores/theme');
});

test('SPEC-090 first visit defaults to dark theme', () => {
	expect(get(themeModule.theme)).toBe('dark');
});

test('SPEC-090 toggle switches to light and remembers the choice', async () => {
	themeModule.toggleTheme();
	expect(get(themeModule.theme)).toBe('light');
	expect(localStorage.getItem('smiledraft.theme')).toBe('light');
	expect(document.documentElement.dataset.theme).toBe('light');
});

test('SPEC-090 a stored light choice is honoured on load', async () => {
	vi.resetModules();
	localStorage.setItem('smiledraft.theme', 'light');
	const fresh = await import('../../src/lib/stores/theme');
	expect(get(fresh.theme)).toBe('light');
});
