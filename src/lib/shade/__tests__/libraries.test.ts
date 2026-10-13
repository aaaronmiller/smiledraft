/**
 * Shade library tests (WP-13).
 *
 * SPEC-070: selectable shade libraries with named tabs, reference colour
 * values, the source of those values, and a lightest-to-darkest ordering.
 */

import { describe, expect, test } from 'vitest';
import {
	BUNDLED_LIBRARIES,
	libraryById,
	nearestTab,
	parseShadeLibrary,
	tabByName,
	tabsByLightness
} from '../libraries';

describe('SPEC-070 bundled libraries', () => {
	test('VITA Classical and a bleach library ship', () => {
		const ids = BUNDLED_LIBRARIES.map((l) => l.id);
		expect(ids).toContain('vita-classical-dias2023');
		expect(ids).toContain('vita-bleach-dias2023');
		expect(BUNDLED_LIBRARIES[0]!.tabs).toHaveLength(16);
		expect(BUNDLED_LIBRARIES[1]!.tabs.length).toBeGreaterThanOrEqual(3);
	});

	test('every tab has a cited source', () => {
		for (const lib of BUNDLED_LIBRARIES) {
			expect(lib.sources.length).toBeGreaterThan(0);
			const sourceIds = new Set(lib.sources.map((s) => s.id));
			for (const tab of lib.tabs) {
				expect(sourceIds.has(tab.source)).toBe(true);
				const src = lib.sources.find((s) => s.id === tab.source)!;
				expect(src.citation.length).toBeGreaterThan(10);
				expect(src.device.length).toBeGreaterThan(0);
			}
		}
	});

	test('valueRank is 1..n with no gaps and orders by descending measured L*', () => {
		for (const lib of BUNDLED_LIBRARIES) {
			const ordered = tabsByLightness(lib);
			expect(ordered).toHaveLength(lib.tabs.length);
			ordered.forEach((t, i) => expect(t.valueRank).toBe(i + 1));
			for (let i = 1; i < ordered.length; i++) {
				expect(ordered[i]!.lab.L).toBeLessThanOrEqual(ordered[i - 1]!.lab.L + 1e-9);
			}
		}
	});

	test('tab names match the guide (16 VITA Classical tabs)', () => {
		const lib = libraryById('vita-classical-dias2023', [])!;
		const names = new Set(lib.tabs.map((t) => t.name));
		for (const n of [
			'A1',
			'A2',
			'A3',
			'A3.5',
			'A4',
			'B1',
			'B2',
			'B3',
			'B4',
			'C1',
			'C2',
			'C3',
			'C4',
			'D2',
			'D3',
			'D4'
		]) {
			expect(names.has(n)).toBe(true);
		}
	});

	test('libraryById finds bundled and clinic libraries', () => {
		expect(libraryById('vita-classical-dias2023', [])?.name).toBe('VITA Classical');
		expect(libraryById('nope', [])).toBeNull();
	});

	test('tabByName resolves tabs', () => {
		const lib = BUNDLED_LIBRARIES[0]!;
		expect(tabByName(lib, 'A2')?.lab.L).toBeCloseTo(73.8, 5);
		expect(tabByName(lib, 'nope')).toBeNull();
	});
});

describe('SPEC-072 nearestTab', () => {
	test('exact tab colour returns that tab at distance 0', () => {
		const lib = BUNDLED_LIBRARIES[0]!;
		const tab = tabByName(lib, 'B3')!;
		const { tab: found, distance } = nearestTab(tab.lab, lib);
		expect(found.name).toBe('B3');
		expect(distance).toBeCloseTo(0, 9);
	});

	test('a colour between tabs picks the closer one', () => {
		const lib = BUNDLED_LIBRARIES[0]!;
		// Just lighter than A2's L*, same chroma: still A2.
		const { tab } = nearestTab({ L: 74.5, a: 1.1, b: 18.2 }, lib);
		expect(tab.name).toBe('A2');
	});
});

describe('parseShadeLibrary', () => {
	test('rejects an uncited tab', () => {
		expect(() =>
			parseShadeLibrary({
				id: 'x',
				name: 'X',
				tabs: [{ name: 'A1', lab: [70, 1, 15], valueRank: 1 }],
				sources: [{ id: 's', citation: 'c', device: 'd', illuminant: 'i' }]
			})
		).toThrow(/citation/);
	});

	test('rejects duplicate tab names', () => {
		expect(() =>
			parseShadeLibrary({
				id: 'x',
				name: 'X',
				tabs: [
					{ name: 'A1', lab: [70, 1, 15], valueRank: 1, source: 's' },
					{ name: 'A1', lab: [71, 1, 15], valueRank: 2, source: 's' }
				],
				sources: [{ id: 's', citation: 'c', device: 'd', illuminant: 'i' }]
			})
		).toThrow(/two tabs are named "A1"/);
	});
});
