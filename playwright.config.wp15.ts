import { defineConfig, devices } from '@playwright/test';

/**
 * WP-15 hardening config (dev port 5186). Mirrors playwright.config.ts but
 * serves a fresh build on this worktree's own port so hardening runs do not
 * collide with other worktrees' servers.
 */
export default defineConfig({
	testDir: './tests/e2e',
	fullyParallel: true,
	forbidOnly: !!process.env.CI,
	retries: process.env.CI ? 2 : 0,
	reporter: [['html', { open: 'never' }], ['list']],
	use: {
		baseURL: 'http://127.0.0.1:5186',
		trace: 'on-first-retry'
	},
	projects: [
		{ name: 'chromium', use: { ...devices['Desktop Chrome'] } },
		{ name: 'firefox', use: { ...devices['Desktop Firefox'] } },
		{ name: 'webkit', use: { ...devices['Desktop Safari'] } }
	],
	webServer: {
		// Serve the true deployment artifact: `vite preview` serves
		// .svelte-kit/output/ instead of the adapter-static build/ dir,
		// which hides build-time artifacts (CSP meta, _headers).
		command: 'bun run build && bun scripts/serve-build.ts build 5186',
		url: 'http://127.0.0.1:5186',
		reuseExistingServer: !process.env.CI,
		timeout: 180_000
	}
});
