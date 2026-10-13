/**
 * Theme preference (SPEC-090): dark by default, light toggle, choice
 * remembered across visits in localStorage. Applied to <html> as
 * data-theme so the correct theme renders before hydration paints.
 *
 * WP-14 (SPEC-094): reads/writes go through the persist prefs gate, so
 * "don't keep my photo on this device" also keeps the theme in memory
 * only.
 */
import { writable } from 'svelte/store';
import { prefGet, prefSet } from '$lib/persist/prefs';

export type Theme = 'dark' | 'light';

const STORAGE_KEY = 'smiledraft.theme';

function initialTheme(): Theme {
	return prefGet(STORAGE_KEY) === 'light' ? 'light' : 'dark';
}

function applyTheme(theme: Theme): void {
	document.documentElement.dataset.theme = theme;
}

export const theme = writable<Theme>(initialTheme());

{
	// Skip the initial subscribe fire: it is not a user change, and
	// writing it back would store a value before initPersistence has had
	// a chance to engage SPEC-094 memory-only mode.
	let first = true;
	theme.subscribe((value) => {
		if (first) first = false;
		else prefSet(STORAGE_KEY, value);
		if (typeof document !== 'undefined') applyTheme(value);
	});
}

export function toggleTheme(): void {
	theme.update((t) => (t === 'dark' ? 'light' : 'dark'));
}
