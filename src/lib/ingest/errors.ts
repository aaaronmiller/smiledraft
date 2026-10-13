/**
 * Ingest error codes (WP-04, imaging-pipeline.md section 1).
 *
 * Every ingest failure maps to one code. The code is stable for tests and
 * logging; the user-facing sentence lives in `src/lib/copy/strings.ts`
 * (`ingestErrors`) so copy stays in one place under the SPEC-100 rules
 * (sentence case, plain language, no banned terms, no em dashes).
 */

export const INGEST_ERROR_CODES = [
	'unsupported-format', // SPEC-001: not one of JPEG/PNG/WebP/HEIC
	'decode-failed', // SPEC-001: signature ok but the pixels would not decode
	'heic-conversion-failed', // SPEC-001: the HEIC worker could not convert
	'image-too-small', // pipeline section 1: long edge under 480 px
	'image-too-large', // SPEC-007: beyond the supported megapixel ceiling
	'read-failed' // the file could not be read at all
] as const;

export type IngestErrorCode = (typeof INGEST_ERROR_CODES)[number];

/** SPEC clause each code traces to, named in unit tests. */
export const INGEST_ERROR_SPEC: Record<IngestErrorCode, string> = {
	'unsupported-format': 'SPEC-001',
	'decode-failed': 'SPEC-001',
	'heic-conversion-failed': 'SPEC-001',
	'image-too-small': 'pipeline-1',
	'image-too-large': 'SPEC-007',
	'read-failed': 'SPEC-001'
};

export class IngestError extends Error {
	readonly code: IngestErrorCode;
	readonly spec: string;

	constructor(code: IngestErrorCode, detail?: string) {
		super(detail ? `${code}: ${detail}` : code);
		this.name = 'IngestError';
		this.code = code;
		this.spec = INGEST_ERROR_SPEC[code];
	}
}
