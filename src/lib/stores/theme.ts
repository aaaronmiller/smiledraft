/**
 * Theme preference (SPEC-090): dark by default, light toggle, choice
 * remembered across visits in localStorage. Applied to <html> as
 * data-theme so the correct theme renders before hydration paints.
 */
import { writable } from 'svelte/store';

export type Theme = 'dark' | 'light';

const STORAGE_KEY = 'smiledraft.theme';

function initialTheme(): Theme {
	if (typeof localStorage === 'undefined') return 'dark';
	return localStorage.getItem(STORAGE_KEY) === 'light' ? 'light' : 'dark';
}

function applyTheme(theme: Theme): void {
	document.documentElement.dataset.theme = theme;
}

export const theme = writable<Theme>(initialTheme());

theme.subscribe((value) => {
	if (typeof localStorage !== 'undefined') localStorage.setItem(STORAGE_KEY, value);
	if (typeof document !== 'undefined') applyTheme(value);
});

export function toggleTheme(): void {
	theme.update((t) => (t === 'dark' ? 'light' : 'dark'));
}
