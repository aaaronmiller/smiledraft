#!/usr/bin/env bun
/**
 * `bun run trace:deps`: dependency provenance trace. Writes eval/trace.json with
 * the pinned version of every dependency and devDependency, so a later audit
 * can reproduce exactly what shipped.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const deps: Record<string, string> = {};
for (const section of ['dependencies', 'devDependencies'] as const) {
	for (const name of Object.keys(pkg[section] ?? {})) {
		try {
			const depPkg = JSON.parse(readFileSync(`node_modules/${name}/package.json`, 'utf8'));
			deps[name] = depPkg.version;
		} catch {
			deps[name] = 'unresolved';
		}
	}
}

mkdirSync('eval', { recursive: true });
const trace = {
	date: new Date().toISOString(),
	node: process.version,
	bun: Bun.version,
	dependencies: deps
};
writeFileSync('eval/trace.json', JSON.stringify(trace, null, 2) + '\n');
console.log(`trace: ${Object.keys(deps).length} dependencies recorded in eval/trace.json`);
