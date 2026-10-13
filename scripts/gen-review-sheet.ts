#!/usr/bin/env bun
/**
 * WP-07 blind review sheet generator (SPEC-250).
 *
 * Drives headless Chromium against the /dev/render harness's analytic
 * teeth scene (deterministic, synthetic, no models) and emits a
 * randomized blind review sheet plus a separate answer key under
 * eval/review-sheet/ (git-ignored).
 *
 * Each row shows one rendered variant (random dial combination) without
 * revealing the parameters; the key maps row -> params. The owner rates
 * each blind, then unblinds with the key.
 *
 * Usage: bun scripts/gen-review-sheet.ts [--rows N] [--out dir]
 */
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
const rowsIdx = args.indexOf('--rows');
const outIdx = args.indexOf('--out');
const ROWS = rowsIdx >= 0 ? parseInt(args[rowsIdx + 1] ?? '12', 10) : 12;
const OUT_DIR = outIdx >= 0 ? (args[outIdx + 1] ?? 'eval/review-sheet') : 'eval/review-sheet';
const BASE_URL = process.env.RENDER_URL ?? 'http://127.0.0.1:5178';

interface Variant {
	w: number;
	s: number;
	g: number;
}

// Deterministic PRNG (mulberry32) so the sheet is reproducible.
function prng(seed: number): () => number {
	let a = seed >>> 0;
	return () => {
		a |= 0;
		a = (a + 0x6d2b79f5) | 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

async function main(): Promise<void> {
	const rand = prng(20261013);
	const variants: Variant[] = [];
	for (let i = 0; i < ROWS; i++) {
		variants.push({
			w: Math.round((rand() * 2 - 1) * 100) / 100,
			s: Math.round((rand() * 2 - 1) * 100) / 100,
			g: Math.round((rand() * 2 - 1) * 100) / 100
		});
	}
	// Shuffle display order.
	for (let i = variants.length - 1; i > 0; i--) {
		const j = Math.floor(rand() * (i + 1));
		const tmp = variants[i]!;
		variants[i] = variants[j]!;
		variants[j] = tmp;
	}

	const browser = await chromium.launch({
		args: ['--use-gl=angle', '--use-angle=swiftshader']
	});
	const page = await browser.newPage();
	page.on('pageerror', (e) => console.error('PAGEERROR:', e.message.slice(0, 200)));
	await page.goto(`${BASE_URL}/dev/render`, { waitUntil: 'networkidle' });
	await page.waitForFunction(
		() => (window as unknown as { __render?: { ready: boolean } }).__render?.ready === true,
		null,
		{
			timeout: 30000
		}
	);

	mkdirSync(OUT_DIR, { recursive: true });
	const key: Array<{ row: number; w: number; s: number; g: number; file: string }> = [];

	for (let i = 0; i < variants.length; i++) {
		const v = variants[i]!;
		await page.evaluate(({ w, s, g }) => {
			const R = (
				window as unknown as { __render: { render: (w: number, s: number, g: number) => void } }
			).__render;
			R.render(w, s, g);
		}, v);
		// Screenshot the canvas.
		const file = `row-${String(i + 1).padStart(2, '0')}.png`;
		const canvas = page.locator('[data-testid="render-canvas"]');
		await canvas.screenshot({ path: join(OUT_DIR, file) });
		key.push({ row: i + 1, w: v.w, s: v.s, g: v.g, file });
		console.log(`row ${i + 1}/${variants.length}: w=${v.w} s=${v.s} g=${v.g}`);
	}
	await browser.close();

	// Blind sheet (no params).
	const sheetRows = key
		.map((k) => `| ${k.row} | ![row ${k.row}](${k.file}) | ___ | ___ |`)
		.join('\n');
	const sheet = `# SmileDraft WP-07 blind review sheet

Generated ${new Date().toISOString()}. Synthetic analytic scene; no photos.

Rate each row blind (1-5 naturalness, notes), then unblind with \`key.json\`.

| Row | Image | Naturalness (1-5) | Notes |
|-----|-------|-------------------|-------|
${sheetRows}
`;
	writeFileSync(join(OUT_DIR, 'sheet.md'), sheet);
	writeFileSync(join(OUT_DIR, 'key.json'), JSON.stringify(key, null, 2));
	console.log(`wrote ${OUT_DIR}/sheet.md + key.json (${ROWS} rows)`);
}

main().catch((e) => {
	console.error(e);
	process.exit(1);
});
