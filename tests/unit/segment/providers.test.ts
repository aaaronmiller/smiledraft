/**
 * SPEC-211: if the fastest execution provider is unavailable, the segment
 * worker SHALL fall back to a slower provider with the same results rather
 * than failing. `loadSession` probes webgpu first and falls through to wasm;
 * these tests drive that probe loop with a mocked onnxruntime and fake
 * weights bytes (no models, no network).
 */
import { createHash } from 'node:crypto';
import { beforeEach, describe, expect, test, vi } from 'vitest';

const FAKE_BYTES = new TextEncoder().encode('fake-weights-bytes').buffer as ArrayBuffer;
const FAKE_SHA = createHash('sha256').update(Buffer.from(FAKE_BYTES)).digest('hex');

vi.mock('onnxruntime-web', () => ({
	env: { wasm: {} },
	InferenceSession: {
		create: vi.fn()
	}
}));

vi.mock('../../../src/lib/segment/easyportrait.js', () => ({
	MODEL_CARD: { fileName: 'test-weights.onnx', sha256: FAKE_SHA },
	MODEL_REVISION: 'test-revision'
}));

// Import after the mocks so the module under test sees them.
const { loadSession, disposeSession } = await import('../../../src/lib/segment/session.js');
const ort = (await import('onnxruntime-web')) as unknown as {
	InferenceSession: { create: ReturnType<typeof vi.fn> };
};

function fakeSession() {
	return { inputNames: ['input'], outputNames: ['output'] };
}

beforeEach(async () => {
	disposeSession();
	vi.clearAllMocks();
	globalThis.fetch = vi.fn().mockResolvedValue(new Response(FAKE_BYTES)) as unknown as typeof fetch;
	// Worker-safe SubtleCrypto exists in Node 24; fall back to node:crypto if not.
	if (!globalThis.crypto?.subtle) {
		const { webcrypto } = await import('node:crypto');
		(globalThis as { crypto: unknown }).crypto = webcrypto;
	}
});

describe('SPEC-211 provider fallback', () => {
	test('SPEC-211 webgpu failure falls through to wasm with the same session', async () => {
		ort.InferenceSession.create.mockImplementation(async (_bytes: unknown, opts: unknown) => {
			const providers = (opts as { executionProviders: string[] }).executionProviders;
			if (providers.includes('webgpu')) throw new Error('WebGPU unavailable');
			return fakeSession();
		});
		const loaded = await loadSession();
		expect(loaded.provider).toBe('wasm');
		expect(loaded.modelRevision).toBe('test-revision');
		// Both providers were probed, in order.
		const tried = ort.InferenceSession.create.mock.calls.map(
			(call) => (call[1] as { executionProviders: string[] }).executionProviders[0]
		);
		expect(tried).toEqual(['webgpu', 'wasm']);
	});

	test('SPEC-211 all providers failing reports every provider tried', async () => {
		ort.InferenceSession.create.mockRejectedValue(new Error('no GPU here'));
		await expect(loadSession()).rejects.toThrow(
			'no working execution provider (tried webgpu, wasm)'
		);
	});

	test('SPEC-211 weights are fetched from the same origin before probing', async () => {
		ort.InferenceSession.create.mockResolvedValue(fakeSession());
		await loadSession();
		expect(globalThis.fetch).toHaveBeenCalledWith('/models/test-weights.onnx');
	});
});
