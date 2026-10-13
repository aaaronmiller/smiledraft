/**
 * Adjust store (WP-07): the three primary dial values, undo/redo/reset
 * history, compare state and the one-time size notice flag.
 *
 * SPEC-030 (three dials with neutral), SPEC-034 (continuous updates),
 * SPEC-038 (undo, redo, reset; one gesture is one undo step via the dials'
 * onCommit hook), SPEC-040 (compare hold + show-original toggle),
 * SPEC-103 (size notice shown once per session).
 */

import { derived, writable } from 'svelte/store';

/** Dial values in [-1, 1]; { w: 0, s: 0, g: 0 } is neutral (SPEC-030). */
export interface DialValues {
	w: number;
	s: number;
	g: number;
}

export const NEUTRAL_DIALS: DialValues = { w: 0, s: 0, g: 0 };

export const dialValues = writable<DialValues>({ ...NEUTRAL_DIALS });

interface UndoEntry {
	before: DialValues;
	after: DialValues;
}

/** Cap history so a long session cannot grow it without bound. */
const MAX_HISTORY = 50;

export const undoStack = writable<UndoEntry[]>([]);
export const redoStack = writable<UndoEntry[]>([]);

export const canUndo = derived(undoStack, ($s) => $s.length > 0);
export const canRedo = derived(redoStack, ($s) => $s.length > 0);

function clampDial(v: number): number {
	return Math.max(-1, Math.min(1, v));
}

/**
 * Commit one dial gesture as one undo step (SPEC-038). Called from the
 * dial's onCommit(before): the dial has already applied the final value,
 * so the store reads it as `after` and rebuilds `before` from the hook
 * argument. No-ops when the value did not actually change.
 */
export function commitDialGesture(key: keyof DialValues, before: number): void {
	let after: DialValues = { ...NEUTRAL_DIALS };
	dialValues.update((current) => {
		after = { ...current };
		return current;
	});
	const beforeValues: DialValues = { ...after, [key]: clampDial(before) };
	if (beforeValues[key] === after[key]) return;
	undoStack.update((stack) => [
		...stack.slice(-(MAX_HISTORY - 1)),
		{ before: beforeValues, after }
	]);
	redoStack.set([]);
}

/** Undo one step: restore the pre-gesture dial values. */
export function undoAdjust(): void {
	let entry: UndoEntry | undefined;
	undoStack.update((stack) => {
		entry = stack[stack.length - 1];
		return stack.slice(0, -1);
	});
	if (!entry) return;
	dialValues.set({ ...entry.before });
	redoStack.update((stack) => [...stack.slice(-(MAX_HISTORY - 1)), entry as UndoEntry]);
}

/** Redo one undone step. */
export function redoAdjust(): void {
	let entry: UndoEntry | undefined;
	redoStack.update((stack) => {
		entry = stack[stack.length - 1];
		return stack.slice(0, -1);
	});
	if (!entry) return;
	dialValues.set({ ...entry.after });
	undoStack.update((stack) => [...stack.slice(-(MAX_HISTORY - 1)), entry as UndoEntry]);
}

/** Reset all dials to neutral as a single undo step (SPEC-038). */
export function resetDials(): void {
	let before: DialValues = { ...NEUTRAL_DIALS };
	let changed = false;
	dialValues.update((current) => {
		before = { ...current };
		changed = before.w !== 0 || before.s !== 0 || before.g !== 0;
		return { ...NEUTRAL_DIALS };
	});
	if (!changed) return;
	undoStack.update((stack) => [
		...stack.slice(-(MAX_HISTORY - 1)),
		{ before, after: { ...NEUTRAL_DIALS } }
	]);
	redoStack.set([]);
}

/** SPEC-040: true while the user is holding to compare with the original. */
export const compareHolding = writable(false);

/** SPEC-040: "Show original" toggle for users who cannot press and hold. */
export const showOriginal = writable(false);

/** SPEC-103: the lips-cover-growth notice shows once per session. */
export const sizeNoticeShown = writable(false);

/** Clear all adjust state when a new photo is accepted. */
export function resetAdjust(): void {
	dialValues.set({ ...NEUTRAL_DIALS });
	undoStack.set([]);
	redoStack.set([]);
	compareHolding.set(false);
	showOriginal.set(false);
	sizeNoticeShown.set(false);
}
