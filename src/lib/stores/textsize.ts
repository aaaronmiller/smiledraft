/**
 * Text size preference (SPEC-093): normal or larger. The larger size scales
 * all text and controls through the --fs multiplier (html font-size) without
 * overlap, because layout is built on rem units.
 *
 * WP-14 (SPEC-094): reads/writes go through the persist prefs gate, so
 * "don't keep my photo on this device" also keeps the text size in memory
 * only.
 */
import { writable } from 'svelte/store';
import { prefGet, prefSet } from '$lib/persist/prefs';

export type TextSize = 'normal' | 'large';

const STORAGE_KEY = 'smiledraft.textsize';

function initialSize(): TextSize {
	return prefGet(STORAGE_KEY) === 'large' ? 'large' : 'normal';
}

export const textSize = writable<TextSize>(initialSize());

{
	// Skip the initial subscribe fire: it is not a user change, and
	// writing it back would store a value before initPersistence has had
	// a chance to engage SPEC-094 memory-only mode.
	let first = true;
	textSize.subscribe((value) => {
		if (first) first = false;
		else prefSet(STORAGE_KEY, value);
		if (typeof document !== 'undefined') document.documentElement.dataset.textsize = value;
	});
}

export function toggleTextSize(): void {
	textSize.update((s) => (s === 'normal' ? 'large' : 'normal'));
}
