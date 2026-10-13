#!/usr/bin/env bun
/**
 * SPEC-223: Content-Security-Policy for the production build.
 * Runs as part of `bun run build` (after `vite build`).
 *
 * Two outputs, one policy:
 * 1. A `<meta http-equiv="Content-Security-Policy">` tag injected into
 *    `build/index.html` — enforced on any static host.
 * 2. `build/_headers` (Cloudflare Pages/Workers format, picked up by
 *    `wrangler deploy`) — the same policy as a response header, plus
 *    `frame-ancestors 'none'` (which a meta tag cannot express) and the
 *    usual hardening headers.
 *
 * The SvelteKit bootstrap is an inline script whose content changes per
 * build, so its sha256 is computed here at build time and allow-listed.
 * Everything else the app needs is same-origin: module scripts, module
 * workers (`worker-src 'self'`), self-hosted fonts, WASM runtimes compiled
 * under `'wasm-unsafe-eval'`. No remote hosts appear anywhere in the
 * bundle (the SPEC-220 privacy e2e proves it), so `connect-src` stays
 * `'self'`.
 *
 * Deliberate allowances:
 * - `style-src-attr 'unsafe-inline'`: Svelte sets presentation via the
 *   `style` attribute (e.g. the stage zoom transform); `<style>` elements
 *   stay restricted to `'self'`.
 * - `img-src 'self' data: blob:`: the detection reveal snapshots stages
 *   via canvas.toDataURL (WP-05), and export downloads go through object
 *   URLs. Data: URLs never leave the document, so SPEC-220 is unaffected.
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const BUILD_DIR = process.argv[2] ?? 'build';
const INDEX = `${BUILD_DIR}/index.html`;

function sha256Base64(text: string): string {
	return createHash('sha256').update(text, 'utf8').digest('base64');
}

let html: string;
try {
	html = readFileSync(INDEX, 'utf8');
} catch {
	console.error(`gen-csp: cannot read ${INDEX} (run \`vite build\` first)`);
	process.exit(1);
}

// Hash every inline <script> (the SvelteKit bootstrap). External scripts
// stay under 'self'.
const hashes: string[] = [];
for (const m of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) {
	hashes.push(`'sha256-${sha256Base64(m[1])}'`);
}
if (hashes.length === 0) {
	console.error('gen-csp: no inline bootstrap script found in index.html; refusing to guess');
	process.exit(1);
}

const scriptSrc = `'self' 'wasm-unsafe-eval' ${hashes.join(' ')}`;
const metaPolicy = [
	`default-src 'self'`,
	`script-src ${scriptSrc}`,
	`worker-src 'self'`,
	`style-src 'self'`,
	`style-src-attr 'unsafe-inline'`,
	`img-src 'self' data: blob:`,
	`font-src 'self'`,
	`connect-src 'self'`,
	`object-src 'none'`,
	`base-uri 'self'`,
	`form-action 'none'`
].join('; ');

const meta = `<meta http-equiv="Content-Security-Policy" content="${metaPolicy}">`;
if (html.includes('http-equiv="Content-Security-Policy"')) {
	html = html.replace(/<meta http-equiv="Content-Security-Policy" content="[^"]*">/, () => meta);
} else {
	html = html.replace('</head>', `\t${meta}\n\t</head>`);
}
writeFileSync(INDEX, html);

const headerPolicy = `${metaPolicy}; frame-ancestors 'none'`;
const headers = `/*
  Content-Security-Policy: ${headerPolicy}
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
  Permissions-Policy: camera=(self), microphone=()
`;
writeFileSync(`${BUILD_DIR}/_headers`, headers);

console.log(
	`gen-csp: SPEC-223 policy injected into ${INDEX} (${hashes.length} inline script hash(es))`
);
console.log(`gen-csp: ${BUILD_DIR}/_headers written (adds frame-ancestors 'none')`);
