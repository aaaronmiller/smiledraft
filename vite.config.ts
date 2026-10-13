import { execSync } from 'node:child_process';
import { sveltekit } from '@sveltejs/kit/vite';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, type Plugin } from 'vitest/config';
import { cacheName, renderServiceWorker } from './scripts/sw-manifest';

/**
 * Offline service worker (WP-14, SPEC-092).
 *
 * Emits sw.js as a client-build asset so it lands in the client output
 * directory, which both `vite preview` and adapter-static serve (a
 * post-build file dropped into build/ is invisible to `vite preview`).
 * The precache manifest is enumerated from the emitted bundle itself, so
 * it always matches the hashed filenames; '/' covers the app shell
 * through the SPA fallback.
 */
function serviceWorkerPlugin(): Plugin {
	let emitted = false;
	return {
		name: 'smiledraft-sw',
		apply: 'build',
		generateBundle(options, bundle) {
			if (emitted) return;
			const dir = (options as { dir?: string }).dir ?? '';
			// SvelteKit runs a client build (outDir .../client) and a
			// server build; the worker belongs to the client output only.
			if (!dir.endsWith('/client')) return;
			emitted = true;
			// '/' serves the app shell (the SPA fallback); '/index.html'
			// is deliberately not listed: `vite preview` does not serve
			// that path even though production does.
			const urls = ['/'];
			for (const fileName of Object.keys(bundle)) {
				if (fileName === 'sw.js') continue;
				urls.push(`/${fileName}`);
			}
			let buildId: string;
			try {
				buildId = execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim();
			} catch {
				buildId = `ts-${Date.now()}`;
			}
			this.emitFile({
				type: 'asset',
				fileName: 'sw.js',
				source: renderServiceWorker(urls.sort(), cacheName(buildId))
			});
		}
	};
}

export default defineConfig({
	plugins: [tailwindcss(), sveltekit(), serviceWorkerPlugin()],
	server: {
		port: 5185,
		headers: {
			// Cross-origin isolation: the segment worker's threaded WASM
			// build needs SharedArrayBuffer (WP-06, SPEC-011). Same-origin
			// everything, so require-corp is safe here.
			'Cross-Origin-Opener-Policy': 'same-origin',
			'Cross-Origin-Embedder-Policy': 'require-corp'
		}
	},
	preview: { port: 5185 },

	test: {
		include: ['tests/unit/**/*.test.ts']
	}
});
