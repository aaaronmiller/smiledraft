/**
 * WP-15 (`bun run trace`): the SPEC traceability script must accept the real
 * spec pack and must reject fixtures with a missing eval tag, a missing Eval
 * line, an unmapped clause, or a success criterion not mapped to WP-15.
 */
import { expect, test } from 'vitest';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';

const TRACE = new URL('../../scripts/spec-trace.ts', import.meta.url).pathname;

async function runTrace(args: string[]): Promise<{ code: number; out: string }> {
	return new Promise((resolve) => {
		execFile('bun', [TRACE, ...args], { cwd: process.cwd() }, (error, stdout, stderr) => {
			resolve({ code: error ? ((error as { code?: number }).code ?? 1) : 0, out: stdout + stderr });
		});
	});
}

test('trace passes on the real spec pack', async () => {
	const { code, out } = await runTrace([]);
	expect(out).toContain('TRACE OK');
	expect(code).toBe(0);
}, 30000);

function writeFixture(files: Record<string, string>): string {
	const dir = mkdtempSync(join(tmpdir(), 'spec-trace-'));
	for (const [name, content] of Object.entries(files)) writeFileSync(join(dir, name), content);
	return dir;
}

test('trace rejects a missing eval tag, missing Eval line, unmapped clause and unmapped SC', async () => {
	const dir = writeFixture({
		'spec.md': [
			'**SPEC-900** The widget shall frobnicate.',
			'- Eval: the frobnicator frobnicates.',
			'',
			'**SPEC-901** [EVAL-901] The widget shall also wobble.',
			'- Traces to: intent section 9',
			'',
			'| EVAL-901 | wobbles | SPEC-901 | held-out store |',
			''
		].join('\n'),
		'tasks.md': '### WP-90 Test package\n- Requirements: SPEC-900 to SPEC-901\n',
		'intent.md': '- SC-001: something.\n'
	});
	const { code, out } = await runTrace([
		`--spec=${join(dir, 'spec.md')}`,
		`--tasks=${join(dir, 'tasks.md')}`,
		`--intent=${join(dir, 'intent.md')}`
	]);
	expect(code).toBe(1);
	expect(out).toContain('SPEC-900: missing [EVAL-nnn] tag');
	expect(out).toContain('SPEC-901: missing "- Eval:" line');
	expect(out).toContain('SC-001: not mapped to WP-15');
}, 30000);

test('trace accepts a clean fixture', async () => {
	const dir = writeFixture({
		'spec.md': [
			'**SPEC-900** [EVAL-900] The widget shall frobnicate.',
			'- Eval: the frobnicator frobnicates.',
			'',
			'| EVAL-900 | frobnicates | SPEC-900 | held-out store |',
			''
		].join('\n'),
		'tasks.md': '### WP-15 Test package\n- Requirements: SPEC-900, SC-001 to SC-007\n',
		'intent.md': '- SC-001: something.\n'
	});
	const { code, out } = await runTrace([
		`--spec=${join(dir, 'spec.md')}`,
		`--tasks=${join(dir, 'tasks.md')}`,
		`--intent=${join(dir, 'intent.md')}`
	]);
	expect(out).toContain('TRACE OK');
	expect(code).toBe(0);
}, 30000);
