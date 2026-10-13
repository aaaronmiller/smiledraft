/**
 * Persistence schema (WP-14, SPEC-091/094/212).
 *
 * All long-lived app data lives in one IndexedDB database (`smiledraft`)
 * so a session — photo, teeth outline, dial settings, kept looks — survives
 * browser restarts. Every record carries `schema`; on open the stored
 * session is migrated step by step, and a record from a newer app version
 * than this code understands is reported as `unsupported` so the UI can
 * offer "start fresh" instead of reading data it does not understand
 * (SPEC-212: an update never corrupts or silently discards stored data).
 *
 * Shared contract note for parallel work (WP-13 shade libraries): the
 * persisted settings shape reuses design.md 3.1 `AdjustmentSettings`
 * verbatim, including `shadeTarget: { libraryId, tab } | null`. This package
 * never writes a non-null shadeTarget; WP-13 owns that field.
 */

import type { IngestColorSpace, IngestFormat, IngestSource } from '$lib/ingest/types';
import type { SegmentResult } from '$lib/segment/types';
import type { VisionResult } from '$lib/vision/types';
import type { DivisionEdits } from '$lib/stores/outline';

/** IndexedDB database name. */
export const DB_NAME = 'smiledraft';

/** Current record schema version. Bump when a persisted shape changes. */
export const PERSIST_SCHEMA = 1;

/** IDB object-store names. */
export const STORES = {
	session: 'session',
	photos: 'photos',
	visions: 'visions',
	outlines: 'outlines',
	variants: 'variants'
} as const;

export type StoreName = (typeof STORES)[keyof typeof STORES];

/** The state a restored session lands in (photo-bearing states only). */
export type RestoredState = 'review' | 'adjust';

/**
 * Persisted dial + advanced settings. Mirrors design.md 3.1
 * `AdjustmentSettings`; `shadeTarget` stays null until WP-13 ships the
 * shade picker.
 */
export interface PersistedSettings {
	whiteness: number;
	size: number;
	spacing: number;
	advanced: {
		hueDeg: number;
		saturation: number;
		brightness: number;
		contrast: number;
		translucency: number;
		warmth: number;
		gloss: number;
		length: number | null;
		width: number | null;
		gumTint: { hueDeg: number; saturation: number; lightness: number };
	};
	/** WP-13 contract: { libraryId, tab } | null. Always null in WP-14. */
	shadeTarget: { libraryId: string; tab: string } | null;
	presetId: string | null;
}

/** Single-key record holding the whole session pointer + preferences. */
export interface PersistedSession {
	schema: number;
	/** SPEC-094: false = session-only, nothing is written to storage. */
	keepOnDevice: boolean;
	activePhotoId: string | null;
	settings: PersistedSettings;
	theme: 'dark' | 'light';
	textSize: 'normal' | 'large';
	/** SPEC-101: the visual-aid note was dismissed (mirrors localStorage). */
	seenDisclaimer: boolean;
	/** Where a restored session lands. */
	targetState: RestoredState;
	savedAt: number;
}

/**
 * Photo record. The decoded bitmaps are NOT stored (ImageBitmap is not
 * structured-cloneable); the exact original file is, and the working
 * bitmaps are re-decoded from it on restore.
 */
export interface PersistedPhoto {
	schema: number;
	id: string;
	createdAt: number;
	source: IngestSource;
	format: IngestFormat;
	width: number;
	height: number;
	/** The file exactly as provided; never re-encoded (design.md 3.1). */
	original: Blob;
	/** SPEC-104 answer, kept so the question is not asked again. */
	mirrored: boolean | null;
	colorSpace: IngestColorSpace;
	workingScale: number;
	exifOrientation: number;
	savedAt: number;
}

/** Vision analysis for one photo; the result is structured-cloneable. */
export interface PersistedVision {
	schema: number;
	photoId: string;
	result: VisionResult;
	savedAt: number;
}

/**
 * Teeth outline for one photo: the soft-alpha result the renderer
 * consumes, plus the WP-08 fix-session resume data (working binary outline
 * and division overrides) so edits are not lost across a restart.
 */
export interface PersistedOutline {
	schema: number;
	photoId: string;
	result: SegmentResult;
	/** Working binary outline at analysis resolution; null when unedited. */
	hard: Uint8Array | null;
	/** Division overrides in ROI coords; null means "use vision's". */
	divisions: DivisionEdits | null;
	savedAt: number;
}

/** One kept look (SPEC-041), keyed by photo. Persists exactly what the
 * variants store holds (WP-09): name, dials and thumbnail. */
export interface PersistedVariant {
	schema: number;
	id: string;
	photoId: string;
	name: string;
	order: number;
	dials: { w: number; s: number; g: number };
	/** PNG snapshot taken when the look was kept; null when none. */
	thumb: Blob | null;
	savedAt: number;
}

/** Result of opening and validating the stored session. */
export type SessionOpenResult =
	| { status: 'none' }
	| { status: 'ok'; session: PersistedSession }
	| { status: 'unsupported'; foundSchema: number };

/**
 * Validate + migrate a raw stored session to the current schema.
 * SPEC-212: unknown future versions are never read blindly.
 */
export function openSessionRecord(raw: unknown): SessionOpenResult {
	if (raw == null || typeof raw !== 'object') return { status: 'none' };
	const record = raw as { schema?: unknown };
	if (typeof record.schema !== 'number') return { status: 'none' };
	if (record.schema > PERSIST_SCHEMA) {
		return { status: 'unsupported', foundSchema: record.schema };
	}
	// Stepwise migrations, one per version. v1 is the first schema, so a
	// v1 record is already current; older versions have no writers.
	const migrated = migrateToCurrent(record as PersistedSession);
	return { status: 'ok', session: migrated };
}

/** Run the per-version migration chain. Add a step per schema bump. */
function migrateToCurrent(record: PersistedSession): PersistedSession {
	const current = record;
	// while (current.schema < PERSIST_SCHEMA) current = migrateStep(current);
	return { ...current, schema: PERSIST_SCHEMA };
}

/** True when the stored record predates this code and needs migration. */
export function needsMigration(raw: unknown): boolean {
	if (raw == null || typeof raw !== 'object') return false;
	const schema = (raw as { schema?: unknown }).schema;
	return typeof schema === 'number' && schema < PERSIST_SCHEMA;
}
