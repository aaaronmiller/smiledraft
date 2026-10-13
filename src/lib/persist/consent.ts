/**
 * Large-download consent (WP-14, SPEC-095).
 *
 * Before downloading optional components larger than 10 MB on a connection
 * that signals data saving or a metered network, the app shows the download
 * size and asks. The only component over the bar today is the teeth-outline
 * weights (~114 MB, fetched lazily by the segment worker on first analysis);
 * the face-detector files stay under 10 MB and never trigger the prompt.
 *
 * Declining keeps the app usable: analysis continues on the smaller path
 * (the vision seed outline; the missing refined outline is already a
 * handled state per SPEC-210).
 */

import { writable } from 'svelte/store';

/** SPEC-095: the prompt bar, in bytes. */
export const LARGE_DOWNLOAD_BYTES = 10 * 1024 * 1024;

export interface DownloadInfo {
	/** Plain-language name, e.g. "sharper teeth outline". */
	label: string;
	sizeBytes: number;
}

/** What the platform reports about the current connection. */
export interface NetworkSignals {
	/** navigator.connection.saveData (data-saver mode). */
	saveData: boolean;
	/** navigator.connection.type, e.g. 'cellular'. */
	metered: boolean;
}

interface ConnectionLike {
	saveData?: boolean;
	type?: string;
}

/** Read the platform's connection signals; null when unavailable. */
export function readNetworkSignals(): NetworkSignals | null {
	if (typeof navigator === 'undefined') return null;
	const conn = (navigator as Navigator & { connection?: ConnectionLike }).connection;
	if (!conn) return null;
	return {
		saveData: conn.saveData === true,
		metered: conn.type === 'cellular'
	};
}

/**
 * SPEC-095: true when the download needs an explicit ask — over 10 MB on
 * a data-saving or metered connection. Unknown connections (no signal)
 * do not trigger the prompt.
 */
export function needsDownloadConsent(
	sizeBytes: number,
	signals: NetworkSignals | null = readNetworkSignals()
): boolean {
	if (sizeBytes <= LARGE_DOWNLOAD_BYTES) return false;
	if (!signals) return false;
	return signals.saveData || signals.metered;
}

/** Plain-language size for the prompt, e.g. "114 MB" (decimal, as users see it). */
export function formatDownloadSize(sizeBytes: number): string {
	const mb = sizeBytes / 1_000_000;
	if (mb >= 10) return `${Math.round(mb)} MB`;
	if (mb >= 1) return `${(Math.round(mb * 10) / 10).toString()} MB`;
	return `${Math.max(1, Math.round(sizeBytes / 1024))} KB`;
}

export interface ConsentRequest extends DownloadInfo {
	resolve: (approved: boolean) => void;
}

/**
 * The pending consent prompt, or null when no prompt is showing. The
 * DownloadConsentDialog component renders from this store.
 */
export const downloadConsentRequest = writable<ConsentRequest | null>(null);

/**
 * Resolve true immediately when no prompt is needed; otherwise show the
 * dialog and resolve with the user's answer.
 */
export function ensureDownloadConsent(info: DownloadInfo): Promise<boolean> {
	if (!needsDownloadConsent(info.sizeBytes)) return Promise.resolve(true);
	return new Promise<boolean>((resolve) => {
		downloadConsentRequest.set({ ...info, resolve });
	});
}

/** Answer the pending prompt (wired to the dialog buttons). */
export function answerDownloadConsent(approved: boolean): void {
	downloadConsentRequest.update((request) => {
		if (request) request.resolve(approved);
		return null;
	});
}
