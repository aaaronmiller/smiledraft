/**
 * Temporary Playwright config for the WP-08 fix-tools e2e suite.
 *
 * This worktree's dev server port is 5179 (the parallel agents own the
 * other ports). Mirrors the WP-02 pattern: a temp config pointing at the
 * worktree's own server, running only the fixtools spec on Chromium
 * (the renderer's SwiftShader path is Chromium-verified).
 */
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
	testDir: './tests/e2e',
	testMatch: /fixtools\.spec\.ts/,
	fullyParallel: false,
	forbidOnly: !!process.env.CI,
	retries: process.env.CI ? 2 : 0,
	reporter: [['list']],
	use: {
		baseURL: 'http://127.0.0.1:5179',
		trace: 'on-first-retry'
	},
	projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
	webServer: {
		command: 'bun run dev -- --port 5179 --host 127.0.0.1',
		url: 'http://127.0.0.1:5179',
		reuseExistingServer: !process.env.CI,
		timeout: 120_000
	}
});
