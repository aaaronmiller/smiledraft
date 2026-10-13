#!/usr/bin/env bun
/**
 * SPEC-100 copy check. Scans user-facing copy and Svelte markup for banned
 * technical terms and em dashes. Runs in `bun run check` and the pre-commit
 * hook, so banned copy cannot be merged.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { BANNED_TERMS } from '../src/lib/copy/banned.ts';

const ROOTS = ['src/lib/copy', 'src/routes', 'src/lib/components'];
const EM_DASH = '—';

interface Hit {
	file: string;
	line: number;
	term: string;
}

function files(dir: string): string[] {
	const out: string[] = [];
	for (const name of readdirSync(dir)) {
		const p = join(dir, name);
		if (statSync(p).isDirectory()) out.push(...files(p));
		else if (/\.(ts|svelte)$/.test(name)) out.push(p);
	}
	return out;
}

const hits: Hit[] = [];
for (const root of ROOTS) {
	for (const file of files(root)) {
		// The definition file itself lists the terms; it is not user-facing copy.
		if (file.endsWith('/banned.ts')) continue;
		const lines = readFileSync(file, 'utf8').split('\n');
		lines.forEach((text, i) => {
			const line = i + 1;
			if (text.includes(EM_DASH)) hits.push({ file, line, term: 'em dash' });
			for (const term of BANNED_TERMS) {
				const re = new RegExp(`\\b${term}s?\\b`, 'i');
				if (re.test(text)) hits.push({ file, line, term });
			}
		});
	}
}

if (hits.length > 0) {
	for (const h of hits)
		console.error(`SPEC-100 copy violation: ${h.file}:${h.line} contains "${h.term}"`);
	process.exit(1);
}
console.log('SPEC-100 copy check: no banned terms or em dashes found.');
