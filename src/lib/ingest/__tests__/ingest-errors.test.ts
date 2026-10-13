/**
 * Error codes: SPEC-001 (formats), SPEC-002 (orientation path failures
 * surface as decode failures), SPEC-007 (size ceiling). Every code traces
 * to a SPEC clause and carries plain-language copy (SPEC-100).
 */
import { describe, expect, test } from 'vitest';
import { BANNED_TERMS } from '../../copy/banned.js';
import { ingestErrors } from '../../copy/strings.js';
import { INGEST_ERROR_CODES, INGEST_ERROR_SPEC, IngestError } from '../errors.js';

describe('ingest error codes', () => {
	test('SPEC-001 every error code traces to a SPEC clause or pipeline section', () => {
		expect(INGEST_ERROR_CODES.length).toBeGreaterThan(0);
		for (const code of INGEST_ERROR_CODES) {
			expect(INGEST_ERROR_SPEC[code]).toMatch(/^(SPEC-\d+|pipeline-\d+)$/);
		}
	});

	test('SPEC-001 IngestError carries its code and SPEC trace', () => {
		const error = new IngestError('unsupported-format', 'photo.txt');
		expect(error).toBeInstanceOf(Error);
		expect(error.code).toBe('unsupported-format');
		expect(error.spec).toBe('SPEC-001');
	});

	test('SPEC-007 the too-large code traces to SPEC-007', () => {
		expect(new IngestError('image-too-large').spec).toBe('SPEC-007');
	});

	test('SPEC-100 every ingest error message is sentence case, plain language', () => {
		for (const code of INGEST_ERROR_CODES) {
			const copy = ingestErrors[code];
			expect(copy, `missing copy for ${code}`).toBeDefined();
			// Sentence case: starts uppercase, no em dash.
			expect(copy.message.charAt(0)).toBe(copy.message.charAt(0).toUpperCase());
			expect(copy.message).not.toContain('—');
			expect(copy.action.charAt(0)).toBe(copy.action.charAt(0).toUpperCase());
			expect(copy.action).not.toContain('—');
			// No banned technical terms.
			for (const term of BANNED_TERMS) {
				const re = new RegExp(`\\b${term}s?\\b`, 'i');
				expect(copy.message, `${code} message contains "${term}"`).not.toMatch(re);
			}
			// Names the next action.
			expect(copy.action.length).toBeGreaterThan(0);
		}
	});
});
