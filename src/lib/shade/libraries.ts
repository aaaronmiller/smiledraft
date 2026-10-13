/**
 * Shade library loading and queries (WP-13).
 *
 * SPEC-070: selectable shade libraries. Bundled libraries are JSON files
 * under `./data/`; every tab carries a source id and the loader rejects
 * files with uncited values. SPEC-071: tabs in lightness (valueRank)
 * order. SPEC-072: nearest-tab search by CIEDE2000.
 *
 * Pure functions; no DOM, no network. The JSON files are imported at
 * build time, so the libraries are bundled with the app.
 */

import { ciede2000, type Lab } from './color';
import type { ShadeLibrary, ShadeSource, ShadeTab } from './types';
import vitaClassicalJson from './data/vita-classical.json';
import vitaBleachJson from './data/vita-bleach.json';

interface RawTab {
	name: unknown;
	lab: unknown;
	valueRank: unknown;
	source: unknown;
}

interface RawSource {
	id: unknown;
	citation: unknown;
	device: unknown;
	illuminant: unknown;
	method?: unknown;
}

interface RawLibrary {
	id: unknown;
	name: unknown;
	manufacturer?: unknown;
	illuminant: unknown;
	observer: unknown;
	tabs: unknown;
	sources: unknown;
	orderingOnly?: unknown;
	valueRankNote?: unknown;
}

function isRecord(v: unknown): v is Record<string, unknown> {
	return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function checkLab(lab: unknown, where: string): [number, number, number] {
	if (!Array.isArray(lab) || lab.length !== 3 || !lab.every((v) => typeof v === 'number')) {
		throw new Error(`${where}: lab must be [L, a, b] numbers`);
	}
	const [L, a, b] = lab as [number, number, number];
	if (!(L >= 0 && L <= 100)) throw new Error(`${where}: L* ${L} out of range 0..100`);
	if (!(a >= -128 && a <= 127 && b >= -128 && b <= 127))
		throw new Error(`${where}: a*/b* out of range`);
	return [L, a, b];
}

/**
 * Validate and normalise a raw library object (bundled JSON or the
 * parsed result of a clinic import). Throws with a specific message on
 * the first problem found.
 */
export function parseShadeLibrary(raw: unknown, clinic = false): ShadeLibrary {
	if (!isRecord(raw)) throw new Error('Shade library: expected a JSON object');
	const r = raw as unknown as RawLibrary;
	const id = r.id;
	const name = r.name;
	if (typeof id !== 'string' || id.length === 0) throw new Error('Shade library: missing id');
	if (typeof name !== 'string' || name.length === 0) throw new Error('Shade library: missing name');
	if (!Array.isArray(r.tabs) || r.tabs.length === 0)
		throw new Error(`Shade library "${name}": needs at least one tab`);
	if (!Array.isArray(r.sources) || r.sources.length === 0)
		throw new Error(`Shade library "${name}": needs at least one source`);

	const sources: ShadeSource[] = r.sources.map((s, i) => {
		if (!isRecord(s)) throw new Error(`Shade library "${name}": source ${i + 1} is not an object`);
		const rs: RawSource = s as unknown as RawSource;
		const sid: unknown = rs.id;
		const citation: unknown = rs.citation;
		const device: unknown = rs.device;
		if (typeof sid !== 'string' || sid.length === 0)
			throw new Error(`Shade library "${name}": source ${i + 1} is missing id`);
		if (typeof citation !== 'string' || citation.length === 0)
			throw new Error(`Shade library "${name}": source ${i + 1} is missing citation`);
		if (typeof device !== 'string' || device.length === 0)
			throw new Error(`Shade library "${name}": source ${i + 1} is missing device`);
		// Illuminant lives at the library level in the documented format
		// (design.md 5.3); a per-source value overrides it.
		const illuminant =
			typeof rs.illuminant === 'string' && rs.illuminant.length > 0
				? rs.illuminant
				: typeof r.illuminant === 'string' && r.illuminant.length > 0
					? r.illuminant
					: 'not stated';
		return {
			id: sid,
			citation,
			device,
			illuminant,
			method: typeof rs.method === 'string' ? rs.method : undefined
		};
	});
	const sourceIds = new Set(sources.map((s) => s.id));

	const tabs: ShadeTab[] = (r.tabs as RawTab[]).map((t, i) => {
		const where = `Shade library "${name}", tab ${i + 1}`;
		if (!isRecord(t)) throw new Error(`${where}: not an object`);
		if (typeof t.name !== 'string' || t.name.length === 0)
			throw new Error(`${where}: missing tab name`);
		const [L, a, b] = checkLab(t.lab, `${where} "${t.name}"`);
		if (typeof t.valueRank !== 'number' || !Number.isInteger(t.valueRank) || t.valueRank < 1)
			throw new Error(`${where} "${t.name}": valueRank must be a positive integer`);
		// SPEC-070: every bundled Lab value has a citation.
		if (typeof t.source !== 'string' || !sourceIds.has(t.source))
			throw new Error(`${where} "${t.name}": missing or unknown source citation`);
		return { name: t.name, lab: { L, a, b }, valueRank: t.valueRank, source: t.source };
	});

	const names = tabs.map((t) => t.name);
	const dup = names.find((n, i) => names.indexOf(n) !== i);
	if (dup) throw new Error(`Shade library "${name}": two tabs are named "${dup}"`);
	const ranks = [...tabs.map((t) => t.valueRank)].sort((a, b) => a - b);
	if (!ranks.every((v, i) => v === i + 1))
		throw new Error(`Shade library "${name}": valueRank must be 1..${tabs.length} with no gaps`);

	return {
		id,
		name,
		manufacturer: typeof r.manufacturer === 'string' ? r.manufacturer : null,
		illuminant: typeof r.illuminant === 'string' ? r.illuminant : 'not stated',
		observer: typeof r.observer === 'string' ? r.observer : 'not stated',
		tabs,
		sources,
		orderingOnly: r.orderingOnly === true,
		clinic,
		valueRankNote: typeof r.valueRankNote === 'string' ? r.valueRankNote : undefined
	};
}

/** The bundled libraries, validated at import time (SPEC-070). */
export const BUNDLED_LIBRARIES: ShadeLibrary[] = [
	parseShadeLibrary(vitaClassicalJson),
	parseShadeLibrary(vitaBleachJson)
];

/** Tabs sorted lightest to darkest (valueRank 1 first). */
export function tabsByLightness(library: ShadeLibrary): ShadeTab[] {
	return [...library.tabs].sort((a, b) => a.valueRank - b.valueRank);
}

/** Find a library by id among bundled + clinic libraries. */
export function libraryById(id: string, clinic: ShadeLibrary[]): ShadeLibrary | null {
	return BUNDLED_LIBRARIES.find((l) => l.id === id) ?? clinic.find((l) => l.id === id) ?? null;
}

/** Find a tab by name within a library. */
export function tabByName(library: ShadeLibrary, name: string): ShadeTab | null {
	return library.tabs.find((t) => t.name === name) ?? null;
}

/**
 * Nearest tab to a Lab colour by CIEDE2000 (SPEC-072). Ties resolve to
 * the lighter tab (lower valueRank).
 */
export function nearestTab(lab: Lab, library: ShadeLibrary): { tab: ShadeTab; distance: number } {
	let best: ShadeTab | null = null;
	let bestD = Infinity;
	for (const tab of library.tabs) {
		const d = ciede2000(lab, tab.lab);
		if (
			d < bestD - 1e-9 ||
			(Math.abs(d - bestD) <= 1e-9 && best !== null && tab.valueRank < best.valueRank)
		) {
			best = tab;
			bestD = d;
		}
	}
	if (!best) throw new Error(`nearestTab: library "${library.name}" has no tabs`);
	return { tab: best, distance: bestD };
}
