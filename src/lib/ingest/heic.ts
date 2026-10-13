/**
 * Main-thread side of the HEIC decode worker (SPEC-001).
 * One shared worker; requests are matched by id. A hung conversion fails
 * with `heic-conversion-failed` instead of hanging ingest forever.
 */

import { IngestError } from './errors.js';

const CONVERT_TIMEOUT_MS = 120_000;

let worker: Worker | null = null;
let nextId = 0;

interface Pending {
	resolve: (bitmap: ImageBitmap) => void;
	reject: (error: Error) => void;
	timer: ReturnType<typeof setTimeout>;
}

const pending = new Map<string, Pending>();

function getWorker(): Worker {
	if (!worker) {
		worker = new Worker(new URL('./heic-worker.ts', import.meta.url), { type: 'module' });
		worker.onmessage = (event: MessageEvent) => {
			const { id, ok, bitmap, error } = event.data as {
				id: string;
				ok: boolean;
				bitmap?: ImageBitmap;
				error?: string;
			};
			const entry = pending.get(id);
			if (!entry) return;
			pending.delete(id);
			clearTimeout(entry.timer);
			if (ok && bitmap) entry.resolve(bitmap);
			else entry.reject(new IngestError('heic-conversion-failed', error ?? 'unknown'));
		};
		worker.onerror = () => {
			for (const [id, entry] of pending) {
				pending.delete(id);
				clearTimeout(entry.timer);
				entry.reject(new IngestError('heic-conversion-failed', 'worker error'));
			}
		};
	}
	return worker;
}

/** SPEC-001: decode a HEIC/HEIF blob to an ImageBitmap via the worker. */
export function convertHeic(blob: Blob): Promise<ImageBitmap> {
	return new Promise((resolve, reject) => {
		const id = `heic-${++nextId}`;
		const timer = setTimeout(() => {
			pending.delete(id);
			reject(new IngestError('heic-conversion-failed', 'timed out'));
		}, CONVERT_TIMEOUT_MS);
		pending.set(id, { resolve, reject, timer });
		blob
			.arrayBuffer()
			.then((buffer) => {
				getWorker().postMessage({ id, buffer, mime: blob.type }, [buffer]);
			})
			.catch((error: unknown) => {
				pending.delete(id);
				clearTimeout(timer);
				reject(
					error instanceof IngestError ? error : new IngestError('read-failed', String(error))
				);
			});
	});
}
