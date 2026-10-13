#!/usr/bin/env bun
/**
 * Copy onnxruntime-web WASM assets into static/ort/ so the dev server and the
 * static build serve them same-origin (SPEC-220: no CDN fetches).
 *
 * Needed files:
 *   ort-wasm-simd.wasm + ort-wasm-simd-threaded.wasm  (CPU fallback / default)
 *   ort-wasm-simd.jsep.wasm + ort-wasm-simd-threaded.jsep.wasm (WebGPU EP)
 * The non-SIMD builds are skipped: every target browser supports SIMD.
 *
 * Runs on postinstall; safe to re-run (idempotent). WASM files are
 * git-ignored build inputs, never committed.
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const SRC = join(import.meta.dir, '..', 'node_modules', 'onnxruntime-web', 'dist');
const DST = join(import.meta.dir, '..', 'static', 'ort');

const WANTED = new Set([
	'ort-wasm-simd.wasm',
	'ort-wasm-simd-threaded.wasm',
	'ort-wasm-simd.jsep.wasm',
	'ort-wasm-simd-threaded.jsep.wasm'
]);

if (!existsSync(SRC)) {
	console.error(`copy-ort-assets: onnxruntime-web dist not found at ${SRC}; run bun install first`);
	process.exit(1);
}
mkdirSync(DST, { recursive: true });
let copied = 0;
for (const name of readdirSync(SRC)) {
	if (!WANTED.has(name)) continue;
	copyFileSync(join(SRC, name), join(DST, name));
	copied++;
}
console.log(`copy-ort-assets: ${copied}/${WANTED.size} WASM files in static/ort/`);
if (copied !== WANTED.size) {
	console.error('copy-ort-assets: missing files!');
	process.exit(1);
}

// Pinned weights for the segment worker (SPEC-011). The 114 MB file lives in
// git-ignored eval/models/ and is copied to git-ignored static/models/ so the
// dev server and static build serve it same-origin (SPEC-220). Never committed.
const MODEL_SRC = join(import.meta.dir, '..', 'eval', 'models', 'easyportrait-fpn-fp-512.onnx');
const MODEL_DST_DIR = join(import.meta.dir, '..', 'static', 'models');
if (existsSync(MODEL_SRC)) {
	mkdirSync(MODEL_DST_DIR, { recursive: true });
	copyFileSync(MODEL_SRC, join(MODEL_DST_DIR, 'easyportrait-fpn-fp-512.onnx'));
	console.log('copy-ort-assets: weights copied to static/models/');
} else {
	console.warn(
		`copy-ort-assets: weights not found at ${MODEL_SRC}; segment worker will fail until copied`
	);
}
