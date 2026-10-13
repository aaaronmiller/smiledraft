/**
 * Export types (WP-10).
 *
 * The export worker renders the adjusted photo at the original resolution,
 * encodes it (JPEG/PNG), composes the dentist card and builds the printable
 * PDF. Everything runs on device: the worker never makes a network request
 * (SPEC-220), and exports are saved or shared locally, never uploaded.
 *
 * SPEC-050, SPEC-051, SPEC-052, SPEC-053, SPEC-054, SPEC-101.
 */

import type { ShadeShift } from '$lib/shade/types';

/** Dial values, each in [-1, 1]; 0 is neutral (SPEC-030). */
export interface ExportParams {
	w: number;
	s: number;
	g: number;
	/**
	 * WP-13 (SPEC-071): shade-target shift so the export matches the
	 * preview. Optional: absent means no shade target.
	 */
	shade?: ShadeShift;
}

export type ExportFormat = 'jpeg' | 'png';

/** JPEG quality for photo and card exports (design.md 4.8). */
export const JPEG_QUALITY = 0.92;

/** Tile size for the tiled full-resolution composite (SPEC-050). */
export const COMPOSITE_TILE_PX = 2048;

/**
 * The vision data the export worker needs, as plain cloneable values.
 * Built on the UI thread from the VisionResult; buffers are transferred.
 */
export interface ExportVision {
	roiW: number;
	roiH: number;
	analysisW: number;
	analysisH: number;
	/** ROI -> analysis affine parameters (vision roiTransform). */
	roiTransform: {
		cx: number;
		cy: number;
		roll: number;
		scale: number;
		size: number;
	};
	/** Mouth-opening region 0/1 at ROI resolution. */
	mOpen: Uint8Array;
	arches: {
		gumUpper: { a: number; b: number; c: number } | null;
		gumLower: { a: number; b: number; c: number } | null;
		bite: { a: number; b: number; c: number } | null;
		midX: number;
		mouthW: number;
		archCount: 1 | 2;
	};
	divisions: { upper: number[]; lower: number[] };
	stats: {
		gumLab: { l: number; a: number; b: number };
		cavityLab: { l: number; a: number; b: number };
	};
}

/** The segment data the export worker needs (buffers transferred). */
export interface ExportSegment {
	width: number;
	height: number;
	/** Soft teeth alpha 0..255. */
	alpha: Uint8Array;
}

/** One job sent to the export worker. */
export type ExportRequest =
	| {
			kind: 'photo';
			jobId: number;
			/** Photo id; the worker caches this job's render for the card. */
			photoId: string;
			/** Full-resolution upright bitmap (cloned, not transferred). */
			upright: ImageBitmap;
			vision: ExportVision;
			segment: ExportSegment;
			params: ExportParams;
			format: ExportFormat;
			/**
			 * Tile size override for the composite; production uses
			 * COMPOSITE_TILE_PX. Tests set it small to exercise tiling.
			 */
			tileSize?: number;
	  }
	| {
			kind: 'card';
			jobId: number;
			/** Photo id whose cached render the card is composed from. */
			photoId: string;
			params: ExportParams;
			mouthOnly: boolean;
			format: ExportFormat;
			shade: { name: string; accuracy: string } | null;
			date: string;
			/** Print the card inside a one-page PDF (SPEC-052). */
			pdfPage: 'letter' | 'a4' | null;
	  };

/** Result of one export job. */
export type ExportResult =
	| {
			ok: true;
			jobId: number;
			blob: Blob;
			/** Actual saved dimensions; may be smaller than the original when the device ran out of memory (design.md 4.8, SPEC-007). */
			width: number;
			height: number;
			/** True when width/height are below the original resolution. */
			downscaled: boolean;
			/**
			 * True when the ROI render was capped at the device's texture
			 * size and upscaled in the composite (only possible beyond
			 * realistic photo sizes; design.md 4.8 retry path).
			 */
			renderCapped: boolean;
	  }
	| { ok: false; jobId: number; error: string };

/** Card image dimensions (3:4 portrait, print-legible at letter/A4). */
export const CARD_W = 1800;
export const CARD_H = 2400;

/** Share outcome for the UI (SPEC-053). */
export type ShareOutcome = 'shared' | 'unavailable' | 'failed';
