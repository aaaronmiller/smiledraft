/**
 * Service-worker registration (WP-14, SPEC-092).
 *
 * The worker is emitted at build time by the `smiledraft-sw` Vite plugin
 * (vite.config.ts) with a precache manifest of the built app. Registration
 * happens once, on the client, in production builds only — registering
 * during `vite dev` would cache dev assets and confuse development.
 *
 * Offline model (SPEC-092): after the first complete load the app shell is
 * precached and lazily fetched same-origin assets (teeth-outline weights,
 * detector files, wasm) are runtime-cached on first download, so the full
 * core flow works with the network disabled.
 */

declare global {
	interface Window {
		/** Test hook: true once the service worker is active and controlling. */
		__smiledraftSwReady?: boolean;
	}
}

/** Register /sw.js; resolves true when a worker is (or becomes) active. */
export async function registerServiceWorker(): Promise<boolean> {
	if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return false;
	// import.meta.env.PROD is false under vitest and `vite dev`.
	if (!import.meta.env.PROD) return false;
	try {
		await navigator.serviceWorker.register('/sw.js');
		void navigator.serviceWorker.ready.then(() => {
			window.__smiledraftSwReady = true;
		});
		return true;
	} catch {
		/* registration failure must never break the app */
		return false;
	}
}
