/**
 * SPEC-095: before downloading optional components larger than 10 MB on a
 * connection that signals data saving or a metered network, the system
 * shows the download size and asks.
 */
import { describe, expect, test } from 'vitest';
import {
	answerDownloadConsent,
	downloadConsentRequest,
	ensureDownloadConsent,
	formatDownloadSize,
	LARGE_DOWNLOAD_BYTES,
	needsDownloadConsent,
	type NetworkSignals
} from '$lib/persist/consent';
import { get } from 'svelte/store';

const SAVE_DATA: NetworkSignals = { saveData: true, metered: false };
const METERED: NetworkSignals = { saveData: false, metered: true };
const PLAIN: NetworkSignals = { saveData: false, metered: false };
const OVER = LARGE_DOWNLOAD_BYTES + 1;
const UNDER = LARGE_DOWNLOAD_BYTES - 1;

describe('SPEC-095 large-download consent gate', () => {
	test('the bar is 10 MB: at or under needs no prompt', () => {
		expect(LARGE_DOWNLOAD_BYTES).toBe(10 * 1024 * 1024);
		expect(needsDownloadConsent(LARGE_DOWNLOAD_BYTES, SAVE_DATA)).toBe(false);
		expect(needsDownloadConsent(UNDER, METERED)).toBe(false);
	});

	test('over 10 MB on a data-saving connection needs the prompt', () => {
		expect(needsDownloadConsent(OVER, SAVE_DATA)).toBe(true);
	});

	test('over 10 MB on a metered connection needs the prompt', () => {
		expect(needsDownloadConsent(OVER, METERED)).toBe(true);
	});

	test('over 10 MB on a plain connection needs no prompt', () => {
		expect(needsDownloadConsent(OVER, PLAIN)).toBe(false);
	});

	test('an unknown connection (no signal) needs no prompt', () => {
		expect(needsDownloadConsent(OVER, null)).toBe(false);
	});

	test('ensureDownloadConsent resolves true immediately when no prompt is needed', async () => {
		const approved = await ensureDownloadConsent({ label: 'x', sizeBytes: UNDER });
		expect(approved).toBe(true);
		expect(get(downloadConsentRequest)).toBeNull();
	});

	test('the prompt carries the size and resolves with the user answer', async () => {
		const prior = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
		Object.defineProperty(globalThis, 'navigator', {
			value: { connection: { saveData: true, type: 'wifi' } },
			configurable: true
		});
		try {
			const pending = ensureDownloadConsent({
				label: 'sharper teeth outline',
				sizeBytes: 114_000_000
			});
			const request = get(downloadConsentRequest);
			expect(request?.sizeBytes).toBe(114_000_000);
			expect(request?.label).toBe('sharper teeth outline');
			answerDownloadConsent(false);
			await expect(pending).resolves.toBe(false);
			expect(get(downloadConsentRequest)).toBeNull();
		} finally {
			if (prior) Object.defineProperty(globalThis, 'navigator', prior);
			else delete (globalThis as Record<string, unknown>).navigator;
		}
	});

	test('approving resolves true and clears the request', async () => {
		// Fake a data-saving connection so the prompt actually appears.
		const prior = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
		Object.defineProperty(globalThis, 'navigator', {
			value: { connection: { saveData: true, type: 'wifi' } },
			configurable: true
		});
		try {
			const pending = ensureDownloadConsent({ label: 'x', sizeBytes: OVER });
			expect(get(downloadConsentRequest)?.sizeBytes).toBe(OVER);
			answerDownloadConsent(true);
			await expect(pending).resolves.toBe(true);
			expect(get(downloadConsentRequest)).toBeNull();
		} finally {
			if (prior) Object.defineProperty(globalThis, 'navigator', prior);
			else delete (globalThis as Record<string, unknown>).navigator;
		}
	});
});

describe('SPEC-095 the prompt shows the download size', () => {
	test('formatDownloadSize renders whole megabytes', () => {
		expect(formatDownloadSize(114_000_000)).toBe('114 MB');
		expect(formatDownloadSize(10 * 1024 * 1024)).toBe('10 MB');
	});

	test('formatDownloadSize keeps one decimal under 10 MB', () => {
		expect(formatDownloadSize(1_500_000)).toBe('1.5 MB');
	});
});
