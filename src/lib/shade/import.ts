/**
 * Clinic shade library import (WP-13).
 *
 * SPEC-075: a clinic loads its own measured shade library. The file
 * format is design.md section 5.3:
 *
 *   {
 *     "format": "smiledraft-shade-library",
 *     "version": 1,
 *     "id": "clinic-easyshade-2026",
 *     "name": "Our clinic, measured",
 *     "manufacturer": "VITA",
 *     "illuminant": "D65",
 *     "observer": "2deg",
 *     "tabs": [{ "name": "A1", "lab": [0, 0, 0], "valueRank": 2 }],
 *     "sources": [{ "citation": "Measured in-clinic", "device": "VITA Easyshade V" }]
 *   }
 *
 * Validation is a hand-rolled schema (no new dependency): every
 * rejection carries a specific, plain-language message naming the
 * problem. valueRank may be omitted per tab and is then derived from
 * descending L*; sources may be omitted and default to an explicit
 * "not stated in file" entry.
 *
 * Pure functions; no DOM, no network.
 */

import { parseShadeLibrary } from './libraries';
import type { ShadeLibrary } from './types';

export const CLINIC_LIBRARY_FORMAT = 'smiledraft-shade-library';
export const CLINIC_LIBRARY_VERSION = 1;

/** Maximum tabs a clinic file may declare (sanity bound). */
export const MAX_CLINIC_TABS = 64;

function isRecord(v: unknown): v is Record<string, unknown> {
	return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/**
 * Parse and validate one clinic library file's text.
 *
 * @throws Error with a specific message for every invalid file.
 */
export function importClinicLibrary(text: string): ShadeLibrary {
	let parsed: unknown;
	try {
		parsed = JSON.parse(text);
	} catch {
		throw new Error('That file is not valid JSON. Export the library again and try once more.');
	}
	if (!isRecord(parsed))
		throw new Error('That file is not a shade library. It should be a JSON object.');
	if (parsed.format !== CLINIC_LIBRARY_FORMAT) {
		throw new Error(
			'That file is not a SmileDraft shade library. It needs "format": "smiledraft-shade-library".'
		);
	}
	if (parsed.version !== CLINIC_LIBRARY_VERSION) {
		throw new Error(
			`That library uses version ${String(parsed.version)}; this app reads version ${CLINIC_LIBRARY_VERSION}.`
		);
	}
	const id = parsed.id;
	if (typeof id !== 'string' || id.trim().length === 0)
		throw new Error('The library needs an "id", for example "clinic-easyshade-2026".');
	if (!/^[a-z0-9][a-z0-9-_]*$/i.test(id))
		throw new Error('The library "id" may only use letters, numbers, dashes and underscores.');
	const name = parsed.name;
	if (typeof name !== 'string' || name.trim().length === 0)
		throw new Error('The library needs a "name", for example "Our clinic, measured".');

	const rawTabs = parsed.tabs;
	if (!Array.isArray(rawTabs) || rawTabs.length === 0)
		throw new Error('The library needs at least one tab in "tabs".');
	if (rawTabs.length > MAX_CLINIC_TABS)
		throw new Error(
			`The library has ${rawTabs.length} tabs; the most allowed is ${MAX_CLINIC_TABS}.`
		);

	// Normalise tabs: require name + lab; derive valueRank when absent.
	const tabs = rawTabs.map((t, i) => {
		const where = `Tab ${i + 1}`;
		if (!isRecord(t))
			throw new Error(`${where}: each tab should be an object with "name" and "lab".`);
		const tabName = t.name;
		if (typeof tabName !== 'string' || tabName.trim().length === 0)
			throw new Error(`${where}: every tab needs a "name", for example "A1".`);
		const lab = t.lab;
		if (
			!Array.isArray(lab) ||
			lab.length !== 3 ||
			!lab.every((v) => typeof v === 'number' && Number.isFinite(v))
		) {
			throw new Error(
				`Tab "${tabName}": "lab" should be three numbers [L, a, b], for example [72.5, 1.2, 18.3].`
			);
		}
		const [L, a, b] = lab as [number, number, number];
		if (!(L >= 0 && L <= 100)) throw new Error(`Tab "${tabName}": L* of ${L} is outside 0 to 100.`);
		if (!(a >= -128 && a <= 127 && b >= -128 && b <= 127))
			throw new Error(`Tab "${tabName}": a* and b* should stay inside -128 to 127.`);
		return { name: tabName, lab: [L, a, b] as [number, number, number], rank: t.valueRank };
	});

	const names = tabs.map((t) => t.name);
	const dup = names.find((n, i) => names.indexOf(n) !== i);
	if (dup) throw new Error(`Two tabs are named "${dup}". Tab names need to be unique.`);

	// valueRank: honour explicit ranks when every tab has one, else
	// derive lightest-to-darkest from the measured L*.
	const explicit = tabs.every(
		(t) => typeof t.rank === 'number' && Number.isInteger(t.rank) && t.rank >= 1
	);
	const byLightness = [...tabs].sort((a, b) => b.lab[0] - a.lab[0]);
	const rankOf = new Map<string, number>();
	byLightness.forEach((t, i) => rankOf.set(t.name, i + 1));
	if (explicit) {
		const ranks = [...tabs.map((t) => t.rank as number)].sort((a, b) => a - b);
		if (!ranks.every((v, i) => v === i + 1))
			throw new Error('The "valueRank" numbers should run 1 to the number of tabs with no gaps.');
		tabs.forEach((t) => rankOf.set(t.name, t.rank as number));
	}

	// Sources: optional; default to an explicit not-stated entry.
	const rawSources = parsed.sources;
	let sources: Array<{ id: string; citation: string; device: string; illuminant: string }>;
	if (rawSources === undefined) {
		sources = [
			{
				id: 'clinic-unstated',
				citation: 'Measured in-clinic (source not stated in the file)',
				device: 'Not stated in the file',
				illuminant: typeof parsed.illuminant === 'string' ? parsed.illuminant : 'not stated'
			}
		];
	} else {
		if (!Array.isArray(rawSources) || rawSources.length === 0)
			throw new Error('The "sources" list needs at least one entry, or leave it out.');
		sources = rawSources.map((s, i) => {
			if (!isRecord(s) || typeof s.citation !== 'string' || s.citation.trim().length === 0)
				throw new Error(
					`Source ${i + 1}: every source needs a "citation" describing what was measured.`
				);
			return {
				id: typeof s.id === 'string' && s.id.length > 0 ? s.id : `clinic-source-${i + 1}`,
				citation: s.citation,
				device: typeof s.device === 'string' ? s.device : 'Not stated in the file',
				illuminant:
					typeof s.illuminant === 'string'
						? s.illuminant
						: typeof parsed.illuminant === 'string'
							? parsed.illuminant
							: 'not stated'
			};
		});
	}

	return parseShadeLibrary(
		{
			id,
			name,
			manufacturer: typeof parsed.manufacturer === 'string' ? parsed.manufacturer : null,
			illuminant: typeof parsed.illuminant === 'string' ? parsed.illuminant : 'not stated',
			observer: typeof parsed.observer === 'string' ? parsed.observer : 'not stated',
			tabs: tabs.map((t) => ({
				name: t.name,
				lab: t.lab,
				valueRank: rankOf.get(t.name) ?? 1,
				source: sources[0]!.id
			})),
			sources,
			valueRankNote: explicit
				? 'valueRank as given in the imported file.'
				: 'valueRank derived lightest-to-darkest from the imported L* values.'
		},
		true
	);
}
