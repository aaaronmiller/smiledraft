#!/usr/bin/env bun
/**
 * `bun run check:bundle`: SPEC-204 gate.
 *
 * The total one-time download for the core flow SHALL NOT exceed 60 MB;
 * optional refinement components (the 114 MB outline weights, the camera
 * face-landmarker task) are fetched only when needed and are excluded from
 * the core-flow total, but are listed so the exclusion is auditable.
 *
 * Usage: `bun run build && bun run check:bundle [build-dir]`
 * Exit code 1 when the core-flow total exceeds the 60 MB bar.
 *
 * Classification (verified WP-15 against the production build):
 * - Core (precached by the service worker on first visit): the hashed
 *   `_app/immutable/*` bundle. Measured 4.5 MB.
 * - Optional/lazy (runtime-cached only when fetched): `/ort/*.wasm` (the
 *   onnxruntime WASM runtimes, ~60 MB on disk; the browser fetches only the
 *   one build it needs), `/models/*` (the 114 MB outline weights),
 *   `/vision-wasm/*` (the face-landmarker task). These load only when the
 *   refinement path runs, behind the SPEC-095 consent on metered links.
 */
import { readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const BAR_BYTES = 60_000_000;
/** Lazy optional components: excluded from the core-flow total, listed separately. */
const OPTIONAL_PREFIXES = ['models/', 'vision-wasm/', 'ort/'];

function files(dir: string): string[] {
	const out: string[] = [];
	for (const name of readdirSync(dir)) {
		const p = join(dir, name);
		if (statSync(p).isDirectory()) out.push(...files(p));
		else out.push(p);
	}
	return out;
}

const buildDir = process.argv[2] ?? 'build';
let entries: Array<{ rel: string; bytes: number }>;
try {
	entries = files(buildDir).map((p) => ({
		rel: relative(buildDir, p).replace(/\\/g, '/'),
		bytes: statSync(p).size
	}));
} catch {
	console.error(`check:bundle: cannot read build dir "${buildDir}" (run \`bun run build\` first)`);
	process.exit(1);
}

const optional = entries.filter((e) => OPTIONAL_PREFIXES.some((p) => e.rel.startsWith(p)));
const core = entries.filter((e) => !OPTIONAL_PREFIXES.some((p) => e.rel.startsWith(p)));
const coreBytes = core.reduce((n, e) => n + e.bytes, 0);
const optionalBytes = optional.reduce((n, e) => n + e.bytes, 0);

const mb = (n: number) => `${(n / 1_000_000).toFixed(1)} MB`;
console.log(`SPEC-204 core-flow total: ${mb(coreBytes)} (bar: ${mb(BAR_BYTES)})`);
console.log(`SPEC-204 optional (lazy) total: ${mb(optionalBytes)}`);
console.log('Largest core assets:');
for (const e of [...core].sort((a, b) => b.bytes - a.bytes).slice(0, 10))
	console.log(`  ${mb(e.bytes).padStart(9)}  ${e.rel}`);

if (coreBytes > BAR_BYTES) {
	console.error(`\nSPEC-204 FAILED: core-flow download ${mb(coreBytes)} exceeds ${mb(BAR_BYTES)}`);
	process.exit(1);
}
console.log('\nSPEC-204 OK: core-flow download is within the 60 MB bar.');
