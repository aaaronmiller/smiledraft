/**
 * Storage gate (WP-14, SPEC-094).
 *
 * SPEC-094 offers "Don't keep my photo on this device" for shared
 * computers: with the option on, nothing is stored beyond the current tab.
 * All localStorage access in the app (theme, text size, the SPEC-101
 * visual-aid dismissal) routes through here, and the gate no-ops every
 * read/write while memory-only mode is active. IndexedDB writes are gated
 * separately in session.ts, which simply never calls the db layer when the
 * session is memory-only.
 */

const PREFIX = 'smiledraft.';

let memoryOnly = false;

/** SPEC-094: true while "don't keep my photo on this device" is on. */
export function isMemoryOnly(): boolean {
	return memoryOnly;
}

export function setMemoryOnly(value: boolean): void {
	memoryOnly = value;
}

function storageAvailable(): boolean {
	return typeof localStorage !== 'undefined' && !memoryOnly;
}

export function prefGet(key: string): string | null {
	if (!storageAvailable()) return null;
	try {
		return localStorage.getItem(key);
	} catch {
		return null;
	}
}

export function prefSet(key: string, value: string): void {
	if (!storageAvailable()) return;
	try {
		localStorage.setItem(key, value);
	} catch {
		/* private mode etc: the preference simply does not persist */
	}
}

/**
 * Explicit removal (the "delete all my stored data" action) bypasses the
 * memory-only gate: with the option on there is nothing to remove, and
 * with it off the user asked for removal.
 */
export function prefRemove(key: string): void {
	if (typeof localStorage === 'undefined') return;
	try {
		localStorage.removeItem(key);
	} catch {
		/* nothing to do */
	}
}

/** Every smiledraft.* key currently in localStorage. */
export function prefKeys(): string[] {
	if (typeof localStorage === 'undefined') return [];
	const keys: string[] = [];
	try {
		for (let i = 0; i < localStorage.length; i++) {
			const key = localStorage.key(i);
			if (key && key.startsWith(PREFIX)) keys.push(key);
		}
	} catch {
		/* unreadable storage: report none */
	}
	return keys;
}
