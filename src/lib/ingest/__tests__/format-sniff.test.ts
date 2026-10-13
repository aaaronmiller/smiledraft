/**
 * SPEC-001: the system accepts still photos in JPEG, PNG, WebP and
 * HEIC/HEIF formats. Format is decided from file-signature bytes, never
 * from the declared MIME type or extension.
 */
import { describe, expect, test } from 'vitest';
import { ACCEPTED_EXTENSIONS, ACCEPTED_MIME_TYPES, sniffFormat } from '../format.js';

function bytes(...values: number[]): Uint8Array {
	return new Uint8Array(values);
}

describe('SPEC-001 format sniffing', () => {
	test('SPEC-001 recognises JPEG by magic bytes', () => {
		expect(sniffFormat(bytes(0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0))).toBe('jpeg');
	});

	test('SPEC-001 recognises PNG by magic bytes', () => {
		expect(sniffFormat(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0))).toBe(
			'png'
		);
	});

	test('SPEC-001 recognises WebP by RIFF/WEBP wrapper', () => {
		expect(
			sniffFormat(
				bytes(0x52, 0x49, 0x46, 0x46, 0x10, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20)
			)
		).toBe('webp');
	});

	test('SPEC-001 recognises HEIC/HEIF brands', () => {
		for (const brand of ['heic', 'heix', 'mif1', 'msf1']) {
			const header = new Uint8Array(12);
			header.set([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70], 0);
			for (let i = 0; i < 4; i++) header[8 + i] = brand.charCodeAt(i);
			expect(sniffFormat(header)).toBe('heic');
		}
	});

	test('SPEC-001 rejects non-photo bytes and truncated input', () => {
		expect(sniffFormat(bytes(0x25, 0x50, 0x44, 0x46, 0x2d, 0, 0, 0, 0, 0, 0, 0))).toBeNull(); // %PDF-
		expect(sniffFormat(bytes(0x89, 0x50, 0x4e))).toBeNull(); // truncated
		expect(sniffFormat(new Uint8Array(0))).toBeNull();
	});

	test('SPEC-001 picker advertises exactly the four supported formats', () => {
		expect([...ACCEPTED_EXTENSIONS].sort()).toEqual(
			['.heic', '.heif', '.jpeg', '.jpg', '.png', '.webp'].sort()
		);
		expect(ACCEPTED_MIME_TYPES).toContain('image/jpeg');
		expect(ACCEPTED_MIME_TYPES).toContain('image/png');
		expect(ACCEPTED_MIME_TYPES).toContain('image/webp');
		expect(ACCEPTED_MIME_TYPES).toContain('image/heic');
	});
});
