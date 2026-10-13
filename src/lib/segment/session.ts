/**
 * Weights session management (WP-06, SPEC-011, SPEC-220).
 *
 * Runs in the segment Web Worker. Provider policy: WebGPU first, WASM
 * fallback (imaging-pipeline.md section 5: "on WebGPU always; on WASM only
 * if..."). Each provider is probed by actually creating the session; a
 * failed probe falls through to the next provider.
 *
 * SPEC-220: the weights file is fetched from the same origin only. The URL
 * is a fixed relative path (`/models/<file>`); `resolveModelUrl` rejects
 * anything that is not same-origin, and the SHA-256 pin in the model card is
 * verified after download so a swapped file cannot silently change results.
 *
 * WASM assets: onnxruntime-web's `.wasm` files are copied to `static/ort/`
 * by `scripts/copy-ort-assets.ts` (postinstall); `ort.env.wasm.wasmPaths`
 * points there. The dev server serves COOP/COEP headers (vite.config.ts) so
 * the threaded WASM build and SharedArrayBuffer work; without them the
 * non-threaded build is used automatically.
 */

import * as ort from 'onnxruntime-web';
import { MODEL_CARD, MODEL_REVISION } from './easyportrait.js';

/** Same-origin relative path of the pinned weights file. */
export function resolveModelUrl(): string {
	return `/models/${MODEL_CARD.fileName}`;
}

/**
 * Guards the fetch: only a same-origin relative URL may be used.
 * Throws on absolute URLs, protocol-relative URLs, or path traversal.
 */
export function assertSameOriginModelUrl(url: string): void {
	if (!url.startsWith('/models/')) {
		throw new Error(`refusing non-same-origin weights URL: ${url}`);
	}
	if (url.includes('..') || url.includes('\\')) {
		throw new Error(`refusing weights URL with traversal: ${url}`);
	}
	if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(url) || url.startsWith('//')) {
		throw new Error(`refusing absolute weights URL: ${url}`);
	}
}

/** Hex SHA-256 of bytes, via the worker-safe SubtleCrypto API. */
export async function sha256Hex(bytes: ArrayBuffer): Promise<string> {
	const digest = await crypto.subtle.digest('SHA-256', bytes);
	return Array.from(new Uint8Array(digest))
		.map((b) => b.toString(16).padStart(2, '0'))
		.join('');
}

export interface LoadedSession {
	session: ort.InferenceSession;
	provider: string;
	inputName: string;
	outputName: string;
	modelRevision: string;
}

let cached: LoadedSession | null = null;

/** WASM asset directory (populated by scripts/copy-ort-assets.ts). */
export const ORT_WASM_PATH = '/ort/';

/**
 * Load (and cache) the inference session. Downloads the weights once,
 * verifies the SHA-256 pin, then probes providers in order.
 */
export async function loadSession(): Promise<LoadedSession> {
	if (cached) return cached;
	const url = resolveModelUrl();
	assertSameOriginModelUrl(url);

	const response = await fetch(url);
	if (!response.ok) {
		throw new Error(`weights download failed: HTTP ${response.status} for ${url}`);
	}
	const bytes = await response.arrayBuffer();
	const sha = await sha256Hex(bytes);
	if (sha !== MODEL_CARD.sha256) {
		throw new Error(
			`weights SHA-256 mismatch: expected ${MODEL_CARD.sha256}, got ${sha}. ` +
				'Refusing to run with unpinned weights.'
		);
	}

	ort.env.wasm.wasmPaths = ORT_WASM_PATH;
	const threads =
		typeof navigator !== 'undefined' && navigator.hardwareConcurrency
			? Math.min(4, navigator.hardwareConcurrency)
			: 4;
	ort.env.wasm.numThreads = threads;

	const providers: Array<'webgpu' | 'wasm'> = ['webgpu', 'wasm'];
	let lastError: unknown = null;
	for (const provider of providers) {
		try {
			const session = await ort.InferenceSession.create(bytes, {
				executionProviders: [provider]
			});
			const inputName = session.inputNames[0];
			const outputName = session.outputNames[0];
			if (!inputName || !outputName) {
				throw new Error(`weights graph has no named input/output (provider ${provider})`);
			}
			cached = {
				session,
				provider,
				inputName,
				outputName,
				modelRevision: MODEL_REVISION
			};
			return cached;
		} catch (error) {
			lastError = error;
		}
	}
	throw new Error(
		`no working execution provider (tried webgpu, wasm): ${lastError instanceof Error ? lastError.message : String(lastError)}`
	);
}

/** Drop the cached session (tests, teardown). */
export function disposeSession(): void {
	cached = null;
}
