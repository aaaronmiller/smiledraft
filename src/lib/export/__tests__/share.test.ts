/**
 * SPEC-053: the device share function.
 *
 * The app offers the platform share sheet where supported and falls back to
 * a local download otherwise. These tests stub the navigator to pin the
 * branching; opening a real share sheet is a manual phone check.
 */
import { describe, expect, test } from 'vitest';
import { canShare, shareFiles } from '../share';

function file(): File {
	return new File([new Uint8Array([1, 2, 3])], 'card.jpg', { type: 'image/jpeg' });
}

describe('SPEC-053 canShare', () => {
	test('SPEC-053 false when the device has no share function', () => {
		expect(canShare([file()], {})).toBe(false);
	});

	test('SPEC-053 defers to the platform canShare for files', () => {
		expect(canShare([file()], { share: () => Promise.resolve(), canShare: () => true })).toBe(true);
		expect(canShare([file()], { share: () => Promise.resolve(), canShare: () => false })).toBe(
			false
		);
	});

	test('SPEC-053 a throwing platform canShare is treated as unsupported', () => {
		const nav = {
			share: () => Promise.resolve(),
			canShare: () => {
				throw new Error('nope');
			}
		};
		expect(canShare([file()], nav)).toBe(false);
	});
});

describe('SPEC-053 shareFiles', () => {
	test('SPEC-053 unavailable when the device cannot share', async () => {
		expect(await shareFiles({ files: [file()] }, {})).toBe('unavailable');
	});

	test('SPEC-053 shared when the sheet completes', async () => {
		let shared: unknown = null;
		const nav = {
			share: (data: { files: File[] }) => {
				shared = data;
				return Promise.resolve();
			},
			canShare: () => true
		};
		expect(await shareFiles({ files: [file()], title: 't' }, nav)).toBe('shared');
		expect((shared as { files: File[] }).files).toHaveLength(1);
	});

	test('SPEC-053 a dismissed sheet counts as shared', async () => {
		const abort = new DOMException('dismissed', 'AbortError');
		const nav = {
			share: () => Promise.reject(abort),
			canShare: () => true
		};
		expect(await shareFiles({ files: [file()] }, nav)).toBe('shared');
	});

	test('SPEC-053 a real share error reports failed', async () => {
		const nav = {
			share: () => Promise.reject(new Error('nope')),
			canShare: () => true
		};
		expect(await shareFiles({ files: [file()] }, nav)).toBe('failed');
	});
});
