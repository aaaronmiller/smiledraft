/**
 * SPEC-092: the app keeps working without a network connection after the
 * first complete load. These tests cover the service-worker generation:
 * the precache manifest covers the built app and the worker's fetch
 * handler has the offline-first shape (install/activate/fetch, runtime
 * caching for lazily fetched same-origin assets).
 */
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import {
	cacheName,
	collectBuildFiles,
	renderServiceWorker,
	RUNTIME_CACHE_PATTERN
} from '../../../scripts/sw-manifest';

function fakeBuild(): string {
	const dir = mkdtempSync(join(tmpdir(), 'sw-test-'));
	writeFileSync(join(dir, 'index.html'), '<html></html>');
	mkdirSync(join(dir, '_app', 'immutable'), { recursive: true });
	writeFileSync(join(dir, '_app', 'immutable', 'app-abc123.js'), 'js');
	writeFileSync(join(dir, '_app', 'immutable', 'app-def456.css'), 'css');
	return dir;
}

describe('SPEC-092 service worker generation', () => {
	test('collectBuildFiles lists every built file as a rooted URL', () => {
		const urls = collectBuildFiles(fakeBuild());
		expect(urls).toContain('/index.html');
		expect(urls).toContain('/_app/immutable/app-abc123.js');
		expect(urls).toContain('/_app/immutable/app-def456.css');
		expect(urls).toEqual([...urls].sort());
	});

	test('renderServiceWorker precaches the app and skips waiting', () => {
		const sw = renderServiceWorker(['/index.html', '/app.js'], cacheName('abc123'));
		expect(sw).toContain('smiledraft-v1-abc123');
		expect(sw).toContain('"/index.html"');
		expect(sw).toContain('skipWaiting');
		expect(sw).toContain('clients.claim');
	});

	test('the worker deletes stale caches on activate', () => {
		const sw = renderServiceWorker([], cacheName('x'));
		expect(sw).toContain('caches.delete');
	});

	test('navigations fall back to the cache and then the app shell', () => {
		const sw = renderServiceWorker([], cacheName('x'));
		expect(sw).toContain("request.mode === 'navigate'");
		expect(sw).toContain("caches.match('/')");
	});

	test('lazily fetched weights and wasm are runtime-cached for offline use', () => {
		const re = new RegExp(RUNTIME_CACHE_PATTERN);
		expect(re.test('/models/easyportrait-fpn-fp-512.onnx')).toBe(true);
		expect(re.test('/ort/ort-wasm-simd-threaded.wasm')).toBe(true);
		expect(re.test('/vision-wasm/vision_wasm_internal.wasm')).toBe(true);
		expect(re.test('/_app/immutable/app.js')).toBe(false);
		const sw = renderServiceWorker([], cacheName('x'));
		expect(sw).toContain('RUNTIME_RE');
	});

	test('cross-origin and non-GET requests are never intercepted', () => {
		const sw = renderServiceWorker([], cacheName('x'));
		expect(sw).toContain('url.origin !== self.location.origin');
		expect(sw).toContain("request.method !== 'GET'");
	});
});
