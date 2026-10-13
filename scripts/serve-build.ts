#!/usr/bin/env bun
/**
 * Test-only static server for the production `build/` directory
 * (WP-15 hardening).
 *
 * `vite preview` serves `.svelte-kit/output/` (client output +
 * prerendered pages), not the adapter-static `build/` dir that
 * `wrangler deploy` ships — so build-time artifacts like the CSP meta
 * tag (scripts/gen-csp.ts) and `build/_headers` are invisible under
 * preview. This server serves exactly the deployment artifact, with an
 * SPA fallback to index.html like the production host.
 *
 * Usage: `bun scripts/serve-build.ts [build-dir] [port]`
 */
import { existsSync, statSync } from 'node:fs';
import { extname, join, normalize, sep } from 'node:path';

const ROOT = normalize(process.argv[2] ?? 'build');
const PORT = parseInt(process.argv[3] ?? '5186', 10);

const MIME: Record<string, string> = {
	'.html': 'text/html; charset=utf-8',
	'.js': 'text/javascript; charset=utf-8',
	'.mjs': 'text/javascript; charset=utf-8',
	'.css': 'text/css; charset=utf-8',
	'.json': 'application/json',
	'.wasm': 'application/wasm',
	'.png': 'image/png',
	'.jpg': 'image/jpeg',
	'.jpeg': 'image/jpeg',
	'.svg': 'image/svg+xml',
	'.ico': 'image/x-icon',
	'.webmanifest': 'application/manifest+json',
	'.txt': 'text/plain; charset=utf-8'
};

Bun.serve({
	port: PORT,
	hostname: '127.0.0.1',
	fetch(req) {
		const url = new URL(req.url);
		const rel = decodeURIComponent(url.pathname).replace(/^\/+/, '');
		let file = normalize(join(ROOT, rel));
		// Path traversal guard: the resolved file must stay under ROOT.
		if (!file.startsWith(ROOT + sep) && file !== ROOT) {
			return new Response('forbidden', { status: 403 });
		}
		if (!existsSync(file) || statSync(file).isDirectory()) {
			file = join(ROOT, 'index.html'); // SPA fallback
		}
		const type = MIME[extname(file)] ?? 'application/octet-stream';
		return new Response(Bun.file(file), { headers: { 'content-type': type } });
	}
});

console.log(`serve-build: serving ${ROOT}/ on http://127.0.0.1:${PORT}`);
