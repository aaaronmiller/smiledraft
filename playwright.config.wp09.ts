import { defineConfig, devices } from '@playwright/test';

/**
 * WP-09 compare worktree config: this worktree's server runs alone on
 * port 5180 (never 5173). Run with:
 *   bunx playwright test --config playwright.config.wp09.ts
 */
export default defineConfig({
	testDir: './tests/e2e',
	testMatch: /compare\.spec\.ts/,
	fullyParallel: true,
	forbidOnly: !!process.env.CI,
	retries: process.env.CI ? 2 : 0,
	reporter: [['html', { open: 'never' }], ['list']],
	use: {
		baseURL: 'http://127.0.0.1:5180',
		trace: 'on-first-retry'
	},
	projects: [
		{ name: 'chromium', use: { ...devices['Desktop Chrome'] } },
		{ name: 'firefox', use: { ...devices['Desktop Firefox'] } },
		{ name: 'webkit', use: { ...devices['Desktop Safari'] } }
	],
	webServer: {
		command: 'bun run build && bun run preview -- --port 5180 --host 127.0.0.1',
		url: 'http://127.0.0.1:5180',
		reuseExistingServer: !process.env.CI,
		timeout: 120_000
	}
});
