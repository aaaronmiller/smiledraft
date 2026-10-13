/**
 * WP-11 Playwright config: capture e2e on port 5182.
 *
 * The shared playwright.config.ts serves port 5177 for the main suite;
 * this config is this work package's own (decision 0066) so parallel
 * worktrees never share a dev server. The fake camera is a
 * canvas.captureStream() driven by the synthetic smiling face (the
 * spec's addInitScript), because this VM's Chromium builds enumerate
 * the --use-fake-device-for-media-stream device but fail to open it
 * (NotSupportedError, headless and headed; decision 0067). The canvas
 * fake is browser-agnostic, so the suite runs on Chromium and Firefox.
 */
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
	testDir: './tests/e2e',
	testMatch: ['capture.spec.ts'],
	// One worker: this VM has 2 vCPUs and parallel browsers starve the
	// video pipeline (flaky timeouts under fullyParallel).
	workers: 1,
	forbidOnly: !!process.env.CI,
	retries: process.env.CI ? 2 : 0,
	reporter: [['html', { open: 'never' }], ['list']],
	use: {
		baseURL: 'http://127.0.0.1:5182',
		trace: 'on-first-retry'
	},
	projects: [
		{ name: 'chromium', use: { ...devices['Desktop Chrome'] } },
		{ name: 'firefox', use: { ...devices['Desktop Firefox'] } }
	],
	webServer: {
		// Build + preview, like the shared config: vite dev's SSR module
		// runner times out on this VM (transport invoke >60s).
		command: 'bun run build && bun run preview -- --port 5182 --host 127.0.0.1',
		url: 'http://127.0.0.1:5182',
		reuseExistingServer: !process.env.CI,
		timeout: 300_000
	}
});
