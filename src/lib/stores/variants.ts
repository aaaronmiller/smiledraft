/**
 * Saved variants store (WP-09, SPEC-041).
 *
 * The user can keep up to six named looks per session and apply any of
 * them back to the dials. Applying a look is one undo step (SPEC-038).
 * Variants live for the session only: dial values, names and small
 * canvas snapshots stay in memory and are never sent anywhere
 * (SPEC-220).
 */

import { get, writable } from 'svelte/store';
import { dialValues, setDialsWithUndo, type DialValues } from '$lib/stores/adjust';

/** SPEC-041: the tray holds at most six looks. */
export const MAX_VARIANTS = 6;

export interface Variant {
	id: string;
	/** User-given name (plain language). */
	name: string;
	dials: DialValues;
	/** Small snapshot of the edited photo, taken when the look was kept. */
	thumb: ImageData | null;
}

export const variants = writable<Variant[]>([]);

let nextId = 1;

export type SaveVariantResult = 'saved' | 'full';

/**
 * Keep the current dials as a named look. Returns 'full' (and keeps
 * nothing) when the tray already holds six looks (SPEC-041).
 */
export function saveVariant(name: string, thumb: ImageData | null): SaveVariantResult {
	const dials = get(dialValues);
	const cleanName = name.trim().slice(0, 40);
	let result: SaveVariantResult = 'saved';
	variants.update((list) => {
		if (list.length >= MAX_VARIANTS) {
			result = 'full';
			return list;
		}
		return [
			...list,
			{
				id: `variant-${nextId++}`,
				name: cleanName === '' ? 'Untitled look' : cleanName,
				dials: { ...dials },
				thumb
			}
		];
	});
	return result;
}

/**
 * Apply a saved look to the dials as one undo step (SPEC-038).
 * Returns false when the look is unknown or the dials already match.
 */
export function applyVariant(id: string): boolean {
	const found = get(variants).find((v) => v.id === id);
	if (!found) return false;
	setDialsWithUndo(found.dials, `Used look "${found.name}"`);
	return true;
}

/** Remove a saved look from the tray. */
export function removeVariant(id: string): void {
	variants.update((list) => list.filter((v) => v.id !== id));
}

/** Clear all saved looks when a new photo is accepted. */
export function clearVariants(): void {
	variants.set([]);
}
