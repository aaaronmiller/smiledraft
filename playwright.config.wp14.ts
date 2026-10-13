/**
 * WP-14 Playwright config: persistence + offline e2e on port 5185.
 *
 * This worktree owns port 5185 (vite config, package.json dev script);
 * the shared playwright.config.ts stays at 5181 untouched. Build +
 * preview, like the WP-11 config: vite dev's SSR module runner times out
 * on this VM. Chromium only: the suite is storage/service-worker focused
 * and this VM has 2 vCPUs (workers: 1, following the WP-11 pattern).
 */
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
	testDir: './tests/e2e',
	testMatch: ['persist.spec.ts', 'privacy.spec.ts'],
	workers: 1,
	forbidOnly: !!process.env.CI,
	retries: process.env.CI ? 2 : 0,
	reporter: [['list']],
	use: {
		baseURL: 'http://127.0.0.1:5185',
		trace: 'on-first-retry'
	},
	projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
	webServer: {
		command: 'bun run build && bun run preview -- --port 5185 --host 127.0.0.1',
		url: 'http://127.0.0.1:5185',
		reuseExistingServer: !process.env.CI,
		timeout: 300_000
	}
});
