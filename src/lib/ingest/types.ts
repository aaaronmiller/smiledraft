/**
 * Ingest data model (WP-04).
 *
 * Mirrors design.md section 3.1 `PhotoRecord` and extends it with the decoded
 * working images that imaging-pipeline.md section 1 requires: the upright
 * full-resolution bitmap (kept for export), the analysis bitmap (long edge
 * ANALYSIS_EDGE) and the preview bitmap (long edge capped at 2048).
 *
 * SPEC-001: accepted formats are jpeg, png, webp and heic.
 * SPEC-002: width/height are reported after orientation is applied.
 * SPEC-007: workingScale = analysis long edge / original long edge.
 * SPEC-104: mirrored is null when the metadata gives no signal, so the app
 * asks the user once instead of guessing.
 */

export const SCHEMA_VERSION = 1;

export type IngestSource = 'upload' | 'camera';

export type IngestFormat = 'jpeg' | 'png' | 'webp' | 'heic';

export type IngestColorSpace = 'srgb' | 'display-p3';

export interface IngestedPhoto {
	id: string; // ULID
	schema: number;
	createdAt: number; // epoch ms
	source: IngestSource;
	format: IngestFormat;
	/** After orientation applied (SPEC-002). */
	width: number;
	/** After orientation applied (SPEC-002). */
	height: number;
	/** The file exactly as provided; never re-encoded (design.md 3.1). */
	original: Blob;
	/** Full-resolution upright bitmap for export (pipeline section 1). */
	upright: ImageBitmap;
	/** Long edge ANALYSIS_EDGE, for quality gates and analysis. */
	analysis: ImageBitmap;
	/** Long edge min(2048, viewport long edge x devicePixelRatio). */
	preview: ImageBitmap;
	/** SPEC-104: null when unknown, so the app asks once. */
	mirrored: boolean | null;
	colorSpace: IngestColorSpace;
	/** Analysis image long edge / original long edge (SPEC-007). */
	workingScale: number;
	/** EXIF orientation value read from the file (1 when absent). */
	exifOrientation: number;
}
