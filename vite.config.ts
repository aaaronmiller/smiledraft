import { sveltekit } from '@sveltejs/kit/vite';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
	plugins: [tailwindcss(), sveltekit()],
	server: {
		port: 5177,
		headers: {
			// Cross-origin isolation: the segment worker's threaded WASM
			// build needs SharedArrayBuffer (WP-06, SPEC-011). Same-origin
			// everything, so require-corp is safe here.
			'Cross-Origin-Opener-Policy': 'same-origin',
			'Cross-Origin-Embedder-Policy': 'require-corp'
		}
	},
	preview: { port: 5177 },
	test: {
		include: ['tests/unit/**/*.test.ts']
	}
});
