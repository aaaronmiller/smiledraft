/**
 * Adjust store (WP-07, extended WP-09): the three primary dial values,
 * undo/redo/reset history with plain-language step labels, compare
 * state and the one-time size notice flag.
 *
 * SPEC-030 (three dials with neutral), SPEC-034 (continuous updates),
 * SPEC-038 (undo, redo, reset; one gesture is one undo step via the
 * dials' onCommit hook; the history panel lists each step and jumps
 * back to any of them), SPEC-040 (compare hold + show-original toggle
 * + split view mode), SPEC-042 (mouth zoom toggle), SPEC-103 (size
 * notice shown once per session).
 */

import { derived, get, writable } from 'svelte/store';
import { dialStepLabel, type DialKey } from '$lib/compare/describe';

/** Dial values in [-1, 1]; { w: 0, s: 0, g: 0 } is neutral (SPEC-030). */
export interface DialValues {
	w: number;
	s: number;
	g: number;
}

export const NEUTRAL_DIALS: DialValues = { w: 0, s: 0, g: 0 };

export const dialValues = writable<DialValues>({ ...NEUTRAL_DIALS });

export interface UndoEntry {
	before: DialValues;
	after: DialValues;
	/** Plain-language step label shown in the history panel (SPEC-038). */
	label: string;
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
 * Push one undo step, clearing the redo stack. Shared by dial commits,
 * reset and variant applications (SPEC-038).
 */
export function pushUndoEntry(before: DialValues, after: DialValues, label: string): void {
	undoStack.update((stack) => [
		...stack.slice(-(MAX_HISTORY - 1)),
		{ before: { ...before }, after: { ...after }, label }
	]);
	redoStack.set([]);
}

/**
 * Commit one dial gesture as one undo step (SPEC-038). Called from the
 * dial's onCommit(before): the dial has already applied the final value,
 * so the store reads it as `after` and rebuilds `before` from the hook
 * argument. No-ops when the value did not actually change.
 */
export function commitDialGesture(key: DialKey, before: number): void {
	const after = get(dialValues);
	const beforeValues: DialValues = { ...after, [key]: clampDial(before) };
	if (beforeValues[key] === after[key]) return;
	pushUndoEntry(beforeValues, after, dialStepLabel(key, after[key]));
}

/**
 * Set the dials to `values` as one undo step with a plain-language
 * label (used when a saved variant is applied, SPEC-038/041).
 * No-ops when the values are unchanged.
 */
export function setDialsWithUndo(values: DialValues, label: string): void {
	const before = get(dialValues);
	const after: DialValues = {
		w: clampDial(values.w),
		s: clampDial(values.s),
		g: clampDial(values.g)
	};
	if (before.w === after.w && before.s === after.s && before.g === after.g) return;
	pushUndoEntry(before, after, label);
	dialValues.set(after);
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
	const before = get(dialValues);
	if (before.w === 0 && before.s === 0 && before.g === 0) return;
	pushUndoEntry(before, { ...NEUTRAL_DIALS }, 'Reset dials');
	dialValues.set({ ...NEUTRAL_DIALS });
}

/** One row of the visible history panel (SPEC-038). */
export interface HistoryStep {
	/** Chronological index: the number of applied steps after jumping here. */
	index: number;
	label: string;
	/** True for the most recently applied step. */
	current: boolean;
}

/**
 * The full undo/redo history in chronological order, with the current
 * position marked. Jumping to index `i` leaves the first `i` steps
 * applied (index 0 = neutral, before any step).
 */
export const historySteps = derived([undoStack, redoStack], ([$undo, $redo]): HistoryStep[] => {
	const entries = [...$undo, ...$redo];
	return entries.map((entry, i) => ({
		index: i + 1,
		label: entry.label,
		current: i === $undo.length - 1
	}));
});

/**
 * Jump the history to `index`: undo or redo until exactly `index`
 * steps are applied (SPEC-038 history panel).
 */
export function jumpToStep(index: number): void {
	const total = get(undoStack).length + get(redoStack).length;
	const target = Math.max(0, Math.min(total, index));
	while (get(undoStack).length > target) undoAdjust();
	while (get(undoStack).length < target) redoAdjust();
}

/** SPEC-040: true while the user is holding to compare with the original. */
export const compareHolding = writable(false);

/** SPEC-040: "Show original" toggle for users who cannot press and hold. */
export const showOriginal = writable(false);

/**
 * SPEC-040: compare presentation. `edit` shows the edited photo;
 * `split` shows the draggable before/after split view. Split and mouth
 * zoom are mutually exclusive (SPEC-042).
 */
export type CompareMode = 'edit' | 'split';
export const compareMode = writable<CompareMode>('edit');

/** SPEC-040: split divider position, 0..100 (0 = all original, 100 = all edited). */
export const splitPosition = writable(50);

/** SPEC-042: mouth zoom toggle state. */
export const zoomed = writable(false);

/** SPEC-103: the lips-cover-growth notice shows once per session. */
export const sizeNoticeShown = writable(false);

/** Clear all adjust state when a new photo is accepted. */
export function resetAdjust(): void {
	dialValues.set({ ...NEUTRAL_DIALS });
	undoStack.set([]);
	redoStack.set([]);
	compareHolding.set(false);
	showOriginal.set(false);
	compareMode.set('edit');
	splitPosition.set(50);
	zoomed.set(false);
	sizeNoticeShown.set(false);
}
