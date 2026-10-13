/**
 * Platform share sheet (WP-10).
 *
 * Uses the device's share function where supported (SPEC-053). Files stay on
 * the device: navigator.share hands the file to the OS share sheet; nothing
 * is uploaded anywhere (SPEC-220).
 */

import type { ShareOutcome } from './types';

export interface ShareFiles {
	files: File[];
	title?: string;
	text?: string;
}

/**
 * True when the device can share the given files via the platform sheet.
 * Takes the navigator-like object as a parameter so tests can stub it.
 */
export function canShare(
	files: File[],
	nav: {
		share?: unknown;
		canShare?: (data: { files: File[] }) => boolean;
	} = navigator
): boolean {
	if (typeof nav.share !== 'function') return false;
	if (typeof nav.canShare === 'function') {
		try {
			return nav.canShare({ files });
		} catch {
			return false;
		}
	}
	// share exists but canShare does not: assume files are shareable and
	// let the share() call report failure.
	return true;
}

/**
 * Open the platform share sheet for the files. Resolves 'shared' when the
 * user completes (or the sheet opens and closes), 'unavailable' when the
 * device cannot share files, 'failed' on error. A user dismissing the sheet
 * (AbortError) counts as 'shared': the sheet did open.
 */
export async function shareFiles(
	input: ShareFiles,
	nav: {
		share?: (data: { files: File[]; title?: string; text?: string }) => Promise<void>;
		canShare?: (data: { files: File[] }) => boolean;
	} = navigator
): Promise<ShareOutcome> {
	if (!canShare(input.files, nav)) return 'unavailable';
	try {
		await nav.share!({ files: input.files, title: input.title, text: input.text });
		return 'shared';
	} catch (e) {
		if (e instanceof Error && e.name === 'AbortError') return 'shared';
		return 'failed';
	}
}
