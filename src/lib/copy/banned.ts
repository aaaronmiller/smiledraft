/**
 * Banned terms for user-facing copy (SPEC-100, experience.md section 4).
 * These technical terms must never appear in UI strings, help text or error
 * messages. The copy check (`bun scripts/copy-check.ts`) fails the build if
 * any of them, or an em dash, shows up in `src/lib/copy/` or in Svelte markup.
 */
export const BANNED_TERMS = [
	'mask',
	'segmentation',
	'model',
	'inference',
	'landmark',
	'pixel',
	'tensor'
] as const;

export type BannedTerm = (typeof BANNED_TERMS)[number];
