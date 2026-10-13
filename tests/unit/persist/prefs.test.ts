/**
 * SPEC-094: with "don't keep my photo on this device" on, nothing is
 * stored beyond the current tab. The prefs gate no-ops every localStorage
 * read/write while memory-only mode is active.
 */
import { afterEach, describe, expect, test } from 'vitest';
import {
	isMemoryOnly,
	prefGet,
	prefKeys,
	prefRemove,
	prefSet,
	setMemoryOnly
} from '$lib/persist/prefs';

function mockLocalStorage(): void {
	const map = new Map<string, string>();
	Object.defineProperty(globalThis, 'localStorage', {
		value: {
			getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
			setItem: (k: string, v: string) => void map.set(k, String(v)),
			removeItem: (k: string) => void map.delete(k),
			key: (i: number) => [...map.keys()][i] ?? null,
			get length() {
				return map.size;
			},
			clear: () => map.clear()
		},
		configurable: true,
		writable: true
	});
}
mockLocalStorage();

afterEach(() => {
	setMemoryOnly(false);
	localStorage.clear();
});

describe('SPEC-094 prefs storage gate', () => {
	test('reads and writes pass through when memory-only is off', () => {
		expect(isMemoryOnly()).toBe(false);
		prefSet('smiledraft.theme', 'light');
		expect(prefGet('smiledraft.theme')).toBe('light');
		expect(localStorage.getItem('smiledraft.theme')).toBe('light');
	});

	test('memory-only mode no-ops writes and hides reads', () => {
		prefSet('smiledraft.theme', 'light');
		setMemoryOnly(true);
		prefSet('smiledraft.theme', 'dark');
		expect(prefGet('smiledraft.theme')).toBeNull();
		// The earlier stored value is untouched but invisible.
		expect(localStorage.getItem('smiledraft.theme')).toBe('light');
		setMemoryOnly(false);
		expect(prefGet('smiledraft.theme')).toBe('light');
	});

	test('explicit removal bypasses the gate (delete-my-data action)', () => {
		prefSet('smiledraft.theme', 'light');
		setMemoryOnly(true);
		prefRemove('smiledraft.theme');
		setMemoryOnly(false);
		expect(prefGet('smiledraft.theme')).toBeNull();
	});

	test('prefKeys lists only smiledraft.* keys', () => {
		prefSet('smiledraft.theme', 'dark');
		localStorage.setItem('other.key', 'x');
		expect(prefKeys()).toEqual(['smiledraft.theme']);
	});
});
