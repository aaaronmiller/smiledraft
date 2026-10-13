/**
 * Export client (WP-10).
 *
 * UI-thread wrapper around the export worker: builds the plain-data job
 * inputs from the app stores, posts them to the worker, and resolves with
 * the exported Blob. The heavy render, composite and encode work stays off
 * the UI thread.
 *
 * SPEC-050, SPEC-051, SPEC-052, SPEC-053, SPEC-054.
 */

import type { VisionResult } from '$lib/vision/types';
import type { SegmentResult } from '$lib/segment/types';
import type {
	ExportFormat,
	ExportParams,
	ExportRequest,
	ExportResult,
	ExportSegment,
	ExportVision
} from './types';

/** Build the worker's plain-data vision input from the VisionResult. */
export function buildExportVision(vision: VisionResult): ExportVision {
	return {
		roiW: vision.roiW,
		roiH: vision.roiH,
		analysisW: vision.analysisW,
		analysisH: vision.analysisH,
		roiTransform: { ...vision.roiTransform },
		mOpen: vision.mOpen.slice(),
		arches: {
			gumUpper: vision.arches.gumUpper ? { ...vision.arches.gumUpper } : null,
			gumLower: vision.arches.gumLower ? { ...vision.arches.gumLower } : null,
			bite: vision.arches.bite ? { ...vision.arches.bite } : null,
			midX: vision.arches.midX,
			mouthW: vision.arches.mouthW,
			archCount: vision.arches.arches === 'both' ? 2 : 1
		},
		divisions: {
			upper: [...vision.divisions.upper],
			lower: [...vision.divisions.lower]
		},
		stats: {
			gumLab: { ...vision.stats.gumLab },
			cavityLab: { ...vision.stats.cavityLab }
		}
	};
}

/** Build the worker's plain-data segment input (alpha buffer copied). */
export function buildExportSegment(segment: SegmentResult): ExportSegment {
	return {
		width: segment.width,
		height: segment.height,
		alpha: segment.alpha.slice()
	};
}

/** Suggested file name for an export. */
export function exportFileName(
	kind: 'photo' | 'card',
	format: ExportFormat | 'pdf',
	photoId: string
): string {
	const ext = format === 'pdf' ? 'pdf' : format === 'jpeg' ? 'jpg' : 'png';
	return `smiledraft-${kind}-${photoId.slice(0, 8)}.${ext}`;
}

/** Save a Blob to the device's downloads (stays on device, SPEC-220). */
export function downloadBlob(blob: Blob, fileName: string): void {
	const url = URL.createObjectURL(blob);
	const a = document.createElement('a');
	a.href = url;
	a.download = fileName;
	document.body.appendChild(a);
	a.click();
	a.remove();
	setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export interface PhotoExportInput {
	photoId: string;
	/** Full-resolution upright bitmap (cloned into the worker). */
	upright: ImageBitmap;
	vision: ExportVision;
	segment: ExportSegment;
	params: ExportParams;
	format: ExportFormat;
	/** Test hook: tile size override for the composite. */
	tileSize?: number;
}

export interface CardExportInput {
	photoId: string;
	params: ExportParams;
	mouthOnly: boolean;
	format: ExportFormat;
	shade: { name: string; accuracy: string } | null;
	date: string;
	pdfPage: 'letter' | 'a4' | null;
}

/** Omit distributed over the ExportRequest union (plain Omit collapses it). */
type DistributiveWithoutId<T> = T extends unknown ? Omit<T, 'jobId'> : never;
type RequestWithoutId = DistributiveWithoutId<ExportRequest>;

/** Thrown when the export worker cannot be created. */
export class ExportWorkerError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'ExportWorkerError';
	}
}

/**
 * One client per export session. Jobs run sequentially in the single
 * worker; the card job reuses the photo job's cached render.
 */
export class ExportClient {
	private worker: Worker;
	private nextJobId = 1;
	private pending = new Map<number, (r: ExportResult) => void>();

	constructor() {
		try {
			this.worker = new Worker(new URL('./export.worker.ts', import.meta.url), {
				type: 'module'
			});
		} catch (e) {
			throw new ExportWorkerError(e instanceof Error ? e.message : 'worker-unavailable');
		}
		this.worker.onmessage = (ev: MessageEvent<ExportResult>): void => {
			const resolve = this.pending.get(ev.data.jobId);
			if (resolve) {
				this.pending.delete(ev.data.jobId);
				resolve(ev.data);
			}
		};
		this.worker.onerror = (ev: ErrorEvent): void => {
			for (const [, resolve] of this.pending) {
				resolve({ ok: false, jobId: -1, error: ev.message || 'worker-error' });
			}
			this.pending.clear();
		};
	}

	private send(req: RequestWithoutId): Promise<ExportResult> {
		const jobId = this.nextJobId++;
		return new Promise<ExportResult>((resolve) => {
			this.pending.set(jobId, resolve);
			this.worker.postMessage({ ...req, jobId });
		});
	}

	/** Render and encode the adjusted photo at the original resolution. */
	exportPhoto(input: PhotoExportInput): Promise<ExportResult> {
		return this.send({
			kind: 'photo',
			photoId: input.photoId,
			upright: input.upright,
			vision: input.vision,
			segment: input.segment,
			params: input.params,
			format: input.format,
			tileSize: input.tileSize
		});
	}

	/** Compose the dentist card from the last photo export. */
	exportCard(input: CardExportInput): Promise<ExportResult> {
		return this.send({
			kind: 'card',
			photoId: input.photoId,
			params: input.params,
			mouthOnly: input.mouthOnly,
			format: input.format,
			shade: input.shade,
			date: input.date,
			pdfPage: input.pdfPage
		});
	}

	dispose(): void {
		this.worker.terminate();
		this.pending.clear();
	}
}
