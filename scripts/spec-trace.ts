#!/usr/bin/env bun
/**
 * `bun run trace`: SPEC traceability check (WP-15, tasks.md).
 *
 * Re-checks that every SPEC clause in docs/specs/smiledraft/spec.md:
 *   1. maps to at least one work package (via the `- Requirements:` lines in
 *      docs/specs/smiledraft/tasks.md),
 *   2. carries an eval tag (`[EVAL-nnn]`),
 *   3. carries an Eval line (`- Eval:`) under the clause.
 * It also checks the success criteria SC-001 to SC-007 (defined in
 * intent.md) map to WP-15 and that every eval tag has a row in the
 * spec's eval index.
 *
 * Exit code 1 on any failure; prints a summary otherwise.
 */
import { readFileSync } from 'node:fs';

const SPEC_MD = 'docs/specs/smiledraft/spec.md';
const TASKS_MD = 'docs/specs/smiledraft/tasks.md';
const INTENT_MD = 'docs/specs/smiledraft/intent.md';

/** Test hook: `bun scripts/spec-trace.ts --spec=<path> --tasks=<path> --intent=<path>` */
const argv = Object.fromEntries(
	Bun.argv
		.slice(2)
		.filter((a) => a.startsWith('--'))
		.map((a) => a.slice(2).split('='))
);
const specPath = (argv['spec'] as string | undefined) ?? SPEC_MD;
const tasksPath = (argv['tasks'] as string | undefined) ?? TASKS_MD;
const intentPath = (argv['intent'] as string | undefined) ?? INTENT_MD;

interface Clause {
	id: string; // "SPEC-201"
	eval: string | null; // "EVAL-201"
	hasEvalLine: boolean;
}

function parseSpecClauses(text: string): Clause[] {
	const clauses: Clause[] = [];
	const header = /^\*\*(SPEC-\d+)\*\*(?:\s*\[(EVAL-\d+)\])?/gm;
	const matches = [...text.matchAll(header)];
	for (let i = 0; i < matches.length; i++) {
		const id = matches[i][1];
		const evalTag = matches[i][2] ?? null;
		const bodyStart = (matches[i].index ?? 0) + matches[i][0].length;
		const bodyEnd = i + 1 < matches.length ? (matches[i + 1].index ?? text.length) : text.length;
		const body = text.slice(bodyStart, bodyEnd);
		const hasEvalLine = /^-\s*Eval:/m.test(body);
		clauses.push({ id, eval: evalTag, hasEvalLine });
	}
	return clauses;
}

/** Expand a tasks.md "Requirements:" fragment into SPEC/SC ids. */
function expandRequirements(fragment: string): string[] {
	const ids: string[] = [];
	// Ranges: "SPEC-201 to SPEC-205", "SC-001 to SC-007".
	for (const m of fragment.matchAll(/(SPEC|SC)-(\d+)\s+to\s+(?:SPEC|SC)-(\d+)/g)) {
		const [prefix, lo, hi] = [m[1], parseInt(m[2], 10), parseInt(m[3], 10)];
		for (let n = lo; n <= hi; n++) ids.push(`${prefix}-${String(n).padStart(3, '0')}`);
	}
	// Singles: "SPEC-091", "SPEC-100 (banned-term copy check wired into lint)", "SC-001".
	const withoutRanges = fragment.replace(/(SPEC|SC)-\d+\s+to\s+(?:SPEC|SC)-\d+/g, '');
	for (const m of withoutRanges.matchAll(/((?:SPEC|SC)-\d+)/g)) ids.push(m[1]);
	return [...new Set(ids)];
}

function parseWpRequirements(text: string): Map<string, string[]> {
	const map = new Map<string, string[]>();
	// Split on WP headings; the capture group keeps the WP id interleaved.
	const parts = text.split(/^### (WP-\d+)\b[^\n]*$/gm);
	for (let i = 1; i + 1 < parts.length; i += 2) {
		const wp = parts[i];
		const body = parts[i + 1];
		const reqLine = body.match(/^-\s*Requirements:\s*(.+)$/m);
		map.set(wp, reqLine ? expandRequirements(reqLine[1]) : []);
	}
	return map;
}

function parseScIds(text: string): string[] {
	return [...new Set([...text.matchAll(/\b(SC-\d+)\b/g)].map((m) => m[1]))].sort();
}

function parseEvalIndexTags(text: string): Set<string> {
	return new Set([...text.matchAll(/^\|\s*(EVAL-\d+)\s*\|/gm)].map((m) => m[1]));
}

const specText = readFileSync(specPath, 'utf8');
const tasksText = readFileSync(tasksPath, 'utf8');
const intentText = readFileSync(intentPath, 'utf8');

const clauses = parseSpecClauses(specText);
const wpReqs = parseWpRequirements(tasksText);
const scIds = parseScIds(intentText).filter((id) => /^SC-00[1-7]$/.test(id));
const evalIndex = parseEvalIndexTags(specText);

// SPEC id -> WPs that claim it.
const specToWp = new Map<string, string[]>();
for (const [wp, ids] of wpReqs) {
	for (const id of ids) {
		if (id.startsWith('SPEC-')) {
			if (!specToWp.has(id)) specToWp.set(id, []);
			specToWp.get(id)!.push(wp);
		}
	}
}

const failures: string[] = [];
const warnings: string[] = [];

for (const c of clauses) {
	if (!specToWp.has(c.id))
		failures.push(`${c.id}: no work package claims it (tasks.md Requirements)`);
	if (!c.eval) failures.push(`${c.id}: missing [EVAL-nnn] tag`);
	if (!c.hasEvalLine) failures.push(`${c.id}: missing "- Eval:" line`);
	if (c.eval && !evalIndex.has(c.eval))
		warnings.push(`${c.id}: ${c.eval} has no row in the spec eval index`);
}

// Clauses claimed by a WP but not present in spec.md (stale Requirements).
for (const [id, wps] of specToWp) {
	if (!clauses.some((c) => c.id === id))
		warnings.push(`${id}: claimed by ${wps.join(', ')} but not in spec.md`);
}

for (const sc of scIds) {
	const claimed = [...wpReqs.entries()].filter(([, ids]) => ids.includes(sc)).map(([wp]) => wp);
	if (!claimed.includes('WP-15')) failures.push(`${sc}: not mapped to WP-15`);
}

console.log(`SPEC clauses checked: ${clauses.length}`);
console.log(`Work packages with Requirements: ${[...wpReqs.keys()].join(', ')}`);
console.log(`Success criteria checked: ${scIds.join(', ') || '(none found)'}`);
const multi = [...specToWp.entries()].filter(([, wps]) => wps.length > 1);
if (multi.length > 0)
	console.log(
		`Clauses claimed by more than one WP: ${multi.map(([id, wps]) => `${id}(${wps.join('/')})`).join(', ')}`
	);
for (const w of warnings) console.log(`warning: ${w}`);

if (failures.length > 0) {
	console.error(`\nTRACE FAILED: ${failures.length} problem(s)`);
	for (const f of failures) console.error(`  - ${f}`);
	process.exit(1);
}
console.log(
	'\nTRACE OK: every SPEC clause maps to a WP, carries an eval tag and an Eval line; SC-001..007 map to WP-15.'
);
