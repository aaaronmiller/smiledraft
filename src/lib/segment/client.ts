/**
 * UI-thread client for the segment worker (WP-06).
 *
 * Lazy: the worker (and its ~114 MB weights download) starts on the first
 * `segmentTeeth` call, never before. The bitmap is transferred, not copied.
 */

import type { SegmentInput, SegmentResult } from './types.js';

interface PendingCall {
	resolve: (result: SegmentResult) => void;
	reject: (error: Error) => void;
}

let worker: Worker | null = null;
let readyPromise: Promise<{ provider: string; modelRevision: string }> | null = null;
const pending = new Map<string, PendingCall>();
let nextId = 1;

function ensureWorker(): Worker {
	if (worker) return worker;
	const w = new Worker(new URL('./segment-worker.ts', import.meta.url), { type: 'module' });
	w.onmessage = (event: MessageEvent) => {
		const message = event.data as
			| { type: 'ready'; provider: string; modelRevision: string }
			| { type: 'result'; id: string; result: SegmentResult }
			| { type: 'error'; id?: string; error: string };
		if (message.type === 'ready') {
			readyResolve?.({ provider: message.provider, modelRevision: message.modelRevision });
			return;
		}
		const call = message.id ? pending.get(message.id) : undefined;
		if (!call) return;
		pending.delete(message.id as string);
		if (message.type === 'result') call.resolve(message.result);
		else call.reject(new Error(message.error));
	};
	w.onerror = (event) => {
		const error = new Error(`segment worker failed: ${event.message}`);
		for (const [, call] of pending) call.reject(error);
		pending.clear();
		readyReject?.(error);
	};
	worker = w;
	return w;
}

let readyResolve: ((info: { provider: string; modelRevision: string }) => void) | null = null;
let readyReject: ((error: Error) => void) | null = null;

/** Start the worker and wait until the weights session is ready. */
export function initSegmentWorker(): Promise<{ provider: string; modelRevision: string }> {
	if (readyPromise) return readyPromise;
	const w = ensureWorker();
	readyPromise = new Promise((resolve, reject) => {
		readyResolve = resolve;
		readyReject = reject;
	});
	w.postMessage({ type: 'init' });
	return readyPromise;
}

/**
 * Run the full segment pipeline off the UI thread.
 * The bitmap is transferred to the worker; do not use it afterwards.
 */
export async function segmentTeeth(input: SegmentInput): Promise<SegmentResult> {
	await initSegmentWorker();
	const w = ensureWorker();
	const id = `seg-${nextId++}`;
	const promise = new Promise<SegmentResult>((resolve, reject) => {
		pending.set(id, { resolve, reject });
	});
	w.postMessage({ type: 'segment', id, bitmap: input.bitmap, vision: input.vision }, [
		input.bitmap
	]);
	return promise;
}

/** Terminate the worker (releases the weights session). */
export function disposeSegmentWorker(): void {
	worker?.terminate();
	worker = null;
	readyPromise = null;
	readyResolve = null;
	readyReject = null;
	for (const [, call] of pending) call.reject(new Error('segment worker disposed'));
	pending.clear();
}
