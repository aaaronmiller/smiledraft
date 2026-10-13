/**
 * Text size preference (SPEC-093): normal or larger. The larger size scales
 * all text and controls through the --fs multiplier (html font-size) without
 * overlap, because layout is built on rem units.
 */
import { writable } from 'svelte/store';

export type TextSize = 'normal' | 'large';

const STORAGE_KEY = 'smiledraft.textsize';

function initialSize(): TextSize {
	if (typeof localStorage === 'undefined') return 'normal';
	return localStorage.getItem(STORAGE_KEY) === 'large' ? 'large' : 'normal';
}

export const textSize = writable<TextSize>(initialSize());

textSize.subscribe((value) => {
	if (typeof localStorage !== 'undefined') localStorage.setItem(STORAGE_KEY, value);
	if (typeof document !== 'undefined') document.documentElement.dataset.textsize = value;
});

export function toggleTextSize(): void {
	textSize.update((s) => (s === 'normal' ? 'large' : 'normal'));
}
