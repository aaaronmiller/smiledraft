import { fileURLToPath } from 'node:url';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vitest/config';

export default defineConfig({
	// Compile Svelte components for the browser in tests (vitest otherwise
	// compiles them SSR, where mount() is unavailable). resolve.conditions
	// picks the client entry of the svelte package. Keep the test
	// environment at its default: a global happy-dom environment breaks
	// import.meta.url in the shade tests, so component tests opt in per-file
	// with a // @vitest-environment happy-dom directive.
	plugins: [svelte({ hot: false, compilerOptions: { generate: 'client' } })],
	resolve: {
		alias: {
			$lib: fileURLToPath(new URL('./src/lib', import.meta.url))
		},
		conditions: ['browser']
	},
	test: {
		include: ['src/**/*.test.ts', 'tests/unit/**/*.test.ts'],
		testTimeout: 120000,
		hookTimeout: 30000
	}
});
