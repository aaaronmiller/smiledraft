/**
 * Clinic library import tests (WP-13).
 *
 * SPEC-075: a library file in the documented format loads, validates
 * and appears in the picker; invalid files are rejected with a specific
 * message.
 */

import { describe, expect, test } from 'vitest';
import { importClinicLibrary } from '../import';

const VALID = JSON.stringify({
	format: 'smiledraft-shade-library',
	version: 1,
	id: 'clinic-easyshade-2026',
	name: 'Our clinic, measured',
	manufacturer: 'VITA',
	illuminant: 'D65',
	observer: '2deg',
	tabs: [
		{ name: 'A1', lab: [72.5, 1.2, 18.3], valueRank: 1 },
		{ name: 'A2', lab: [70.1, 1.8, 20.5], valueRank: 2 },
		{ name: 'A3', lab: [68.0, 2.4, 22.1], valueRank: 3 }
	],
	sources: [{ citation: 'Measured in-clinic', device: 'VITA Easyshade V' }]
});

describe('SPEC-075 clinic library import', () => {
	test('a valid file loads and is marked as a clinic library', () => {
		const lib = importClinicLibrary(VALID);
		expect(lib.id).toBe('clinic-easyshade-2026');
		expect(lib.name).toBe('Our clinic, measured');
		expect(lib.clinic).toBe(true);
		expect(lib.tabs).toHaveLength(3);
		expect(lib.tabs[0]).toMatchObject({ name: 'A1', valueRank: 1 });
		expect(lib.tabs[0]!.lab.L).toBeCloseTo(72.5, 9);
	});

	test('valueRank is derived lightest-to-darkest when omitted', () => {
		const lib = importClinicLibrary(
			JSON.stringify({
				format: 'smiledraft-shade-library',
				version: 1,
				id: 'c2',
				name: 'C2',
				tabs: [
					{ name: 'Dark', lab: [60, 2, 20] },
					{ name: 'Light', lab: [80, 0, 10] }
				]
			})
		);
		expect(lib.tabs.find((t) => t.name === 'Light')!.valueRank).toBe(1);
		expect(lib.tabs.find((t) => t.name === 'Dark')!.valueRank).toBe(2);
	});

	test('not JSON is rejected with a specific message', () => {
		expect(() => importClinicLibrary('nope{')).toThrow(/not valid JSON/);
	});

	test('wrong format tag is rejected with a specific message', () => {
		expect(() =>
			importClinicLibrary(JSON.stringify({ format: 'something-else', version: 1 }))
		).toThrow(/not a SmileDraft shade library/);
	});

	test('wrong version is rejected with a specific message', () => {
		expect(() =>
			importClinicLibrary(
				JSON.stringify({ format: 'smiledraft-shade-library', version: 2, id: 'x', name: 'y' })
			)
		).toThrow(/version 2/);
	});

	test('missing id is rejected with a specific message', () => {
		expect(() =>
			importClinicLibrary(
				JSON.stringify({ format: 'smiledraft-shade-library', version: 1, name: 'y' })
			)
		).toThrow(/needs an "id"/);
	});

	test('empty tabs are rejected with a specific message', () => {
		expect(() =>
			importClinicLibrary(
				JSON.stringify({
					format: 'smiledraft-shade-library',
					version: 1,
					id: 'x',
					name: 'y',
					tabs: []
				})
			)
		).toThrow(/at least one tab/);
	});

	test('a tab without lab is rejected with a specific message', () => {
		expect(() =>
			importClinicLibrary(
				JSON.stringify({
					format: 'smiledraft-shade-library',
					version: 1,
					id: 'x',
					name: 'y',
					tabs: [{ name: 'A1' }]
				})
			)
		).toThrow(/Tab "A1": "lab" should be three numbers/);
	});

	test('out-of-range L* is rejected with a specific message', () => {
		expect(() =>
			importClinicLibrary(
				JSON.stringify({
					format: 'smiledraft-shade-library',
					version: 1,
					id: 'x',
					name: 'y',
					tabs: [{ name: 'A1', lab: [140, 0, 0] }]
				})
			)
		).toThrow(/outside 0 to 100/);
	});

	test('duplicate tab names are rejected with a specific message', () => {
		expect(() =>
			importClinicLibrary(
				JSON.stringify({
					format: 'smiledraft-shade-library',
					version: 1,
					id: 'x',
					name: 'y',
					tabs: [
						{ name: 'A1', lab: [70, 1, 15] },
						{ name: 'A1', lab: [71, 1, 15] }
					]
				})
			)
		).toThrow(/Two tabs are named "A1"/);
	});

	test('gappy valueRank is rejected with a specific message', () => {
		expect(() =>
			importClinicLibrary(
				JSON.stringify({
					format: 'smiledraft-shade-library',
					version: 1,
					id: 'x',
					name: 'y',
					tabs: [
						{ name: 'A1', lab: [70, 1, 15], valueRank: 1 },
						{ name: 'A2', lab: [69, 1, 15], valueRank: 3 }
					]
				})
			)
		).toThrow(/no gaps/);
	});
});
