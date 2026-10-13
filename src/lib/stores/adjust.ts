/**
 * Adjust store (WP-07, extended WP-12): the three primary dial values,
 * the advanced fine-tune settings, the active preset, undo/redo/reset
 * history, compare state and the one-time size notice flag.
 *
 * SPEC-030 (three dials with neutral), SPEC-034 (continuous updates),
 * SPEC-038 (undo, redo, reset; one gesture is one undo step via the dials'
 * onCommit hook), SPEC-040 (compare hold + show-original toggle),
 * SPEC-060 (advanced controls, each independently resettable),
 * SPEC-061 (brightness reflected on the whiteness dial display),
 * SPEC-062 (named presets applied and undone in one step),
 * SPEC-103 (size notice shown once per session).
 */

import { derived, get, writable } from 'svelte/store';
import {
	applyPresetValues,
	clampAdvanced,
	isAdvancedNeutral,
	NEUTRAL_ADVANCED,
	presetById,
	type AdvancedSettings
} from '$lib/adjust/advanced';

/** Dial values in [-1, 1]; { w: 0, s: 0, g: 0 } is neutral (SPEC-030). */
export interface DialValues {
	w: number;
	s: number;
	g: number;
}

export const NEUTRAL_DIALS: DialValues = { w: 0, s: 0, g: 0 };

export const dialValues = writable<DialValues>({ ...NEUTRAL_DIALS });

/** Advanced fine-tune values (SPEC-060); hidden behind "More controls". */
export const advancedSettings = writable<AdvancedSettings>({ ...NEUTRAL_ADVANCED });

/** Id of the active preset, or null once the user changes any control (SPEC-062). */
export const activePreset = writable<string | null>(null);

/** Everything one undo step restores (SPEC-038, SPEC-062). */
export interface AdjustSnapshot {
	dials: DialValues;
	advanced: AdvancedSettings;
	preset: string | null;
}

interface UndoEntry {
	before: AdjustSnapshot;
	after: AdjustSnapshot;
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

/** Read the current full settings as a snapshot. */
export function snapshotAdjust(): AdjustSnapshot {
	return {
		dials: { ...get(dialValues) },
		advanced: clampAdvanced({
			...get(advancedSettings),
			gumTint: { ...get(advancedSettings).gumTint }
		}),
		preset: get(activePreset)
	};
}

function snapshotsEqual(a: AdjustSnapshot, b: AdjustSnapshot): boolean {
	return (
		a.dials.w === b.dials.w &&
		a.dials.s === b.dials.s &&
		a.dials.g === b.dials.g &&
		a.preset === b.preset &&
		a.advanced.hueDeg === b.advanced.hueDeg &&
		a.advanced.saturation === b.advanced.saturation &&
		a.advanced.brightness === b.advanced.brightness &&
		a.advanced.contrast === b.advanced.contrast &&
		a.advanced.translucency === b.advanced.translucency &&
		a.advanced.warmth === b.advanced.warmth &&
		a.advanced.gloss === b.advanced.gloss &&
		a.advanced.length === b.advanced.length &&
		a.advanced.width === b.advanced.width &&
		a.advanced.gumTint.hueDeg === b.advanced.gumTint.hueDeg &&
		a.advanced.gumTint.saturation === b.advanced.gumTint.saturation &&
		a.advanced.gumTint.lightness === b.advanced.gumTint.lightness
	);
}

function applySnapshot(s: AdjustSnapshot): void {
	dialValues.set({ ...s.dials });
	advancedSettings.set({
		...s.advanced,
		gumTint: { ...s.advanced.gumTint }
	});
	activePreset.set(s.preset);
}

/**
 * Commit one user gesture as one undo step (SPEC-038, SPEC-062). The
 * caller has already applied the final values; `before` is the snapshot
 * captured when the gesture started. No-ops when nothing changed.
 */
export function commitAdjustGesture(before: AdjustSnapshot): void {
	const after = snapshotAdjust();
	if (snapshotsEqual(before, after)) return;
	undoStack.update((stack) => [...stack.slice(-(MAX_HISTORY - 1)), { before, after }]);
	redoStack.set([]);
}

/**
 * Commit one dial gesture as one undo step (SPEC-038). Called from the
 * dial's onCommit(before): the dial has already applied the final value,
 * so the store reads it as `after` and rebuilds `before` from the hook
 * argument. No-ops when the value did not actually change. Changing a
 * dial clears the active preset (SPEC-062).
 */
export function commitDialGesture(key: keyof DialValues, before: number): void {
	const current = snapshotAdjust();
	const beforeSnap: AdjustSnapshot = {
		...current,
		dials: { ...current.dials, [key]: clampDial(before) }
	};
	if (beforeSnap.dials[key] === current.dials[key]) return;
	// The dial moved: the preset no longer describes the settings.
	activePreset.set(null);
	commitAdjustGesture(beforeSnap);
}

/** Undo one step: restore the pre-gesture settings. */
export function undoAdjust(): void {
	let entry: UndoEntry | undefined;
	undoStack.update((stack) => {
		entry = stack[stack.length - 1];
		return stack.slice(0, -1);
	});
	if (!entry) return;
	applySnapshot(entry.before);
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
	applySnapshot(entry.after);
	undoStack.update((stack) => [...stack.slice(-(MAX_HISTORY - 1)), entry as UndoEntry]);
}

/**
 * Reset the three primary dials to neutral as a single undo step
 * (SPEC-038). Clears the active preset; advanced fine tune is left alone
 * (it has its own reset in the advanced panel, SPEC-060).
 */
export function resetDials(): void {
	const before = snapshotAdjust();
	if (
		before.dials.w === 0 &&
		before.dials.s === 0 &&
		before.dials.g === 0 &&
		before.preset === null
	) {
		return;
	}
	dialValues.set({ ...NEUTRAL_DIALS });
	activePreset.set(null);
	commitAdjustGesture(before);
}

/**
 * Set advanced settings from UI input; clears the active preset because
 * the settings no longer match it (SPEC-062). The panel calls this on
 * every input; the matching commitAdjustGesture call captures the undo
 * step.
 */
export function setAdvancedSettings(next: AdvancedSettings): void {
	advancedSettings.set(next);
	activePreset.set(null);
}

/** Every advanced control that has its own reset button (SPEC-060). */
export type AdvancedControlKey =
	| 'hueDeg'
	| 'saturation'
	| 'brightness'
	| 'contrast'
	| 'translucency'
	| 'warmth'
	| 'gloss'
	| 'length'
	| 'width'
	| 'gumTint.hueDeg'
	| 'gumTint.saturation'
	| 'gumTint.lightness';

/**
 * Reset one advanced control to its neutral value as a single undo step
 * (SPEC-060: each control has a reset). Clears the active preset.
 */
export function resetAdvancedControl(key: AdvancedControlKey): void {
	const before = snapshotAdjust();
	// Fresh object: `before` is stored in the undo stack and must not be mutated.
	const next: AdvancedSettings = {
		...before.advanced,
		gumTint: { ...before.advanced.gumTint }
	};
	if (key === 'gumTint.hueDeg' || key === 'gumTint.saturation' || key === 'gumTint.lightness') {
		const sub = key.slice('gumTint.'.length) as keyof AdvancedSettings['gumTint'];
		next.gumTint = { ...next.gumTint, [sub]: 0 };
	} else if (key === 'length' || key === 'width') {
		next[key] = null;
	} else {
		next[key] = 0;
	}
	advancedSettings.set(next);
	activePreset.set(null);
	commitAdjustGesture(before);
}

/**
 * Reset all advanced controls to neutral as a single undo step
 * (SPEC-060). The primary dials are left alone.
 */
export function resetAllAdvanced(): void {
	const before = snapshotAdjust();
	if (isAdvancedNeutral(before.advanced) && before.preset === null) return;
	advancedSettings.set({ ...NEUTRAL_ADVANCED, gumTint: { ...NEUTRAL_ADVANCED.gumTint } });
	activePreset.set(null);
	commitAdjustGesture(before);
}

/**
 * Apply a named preset: sets every affected control to its defined
 * values in one undoable step (SPEC-062, EVAL-062).
 */
export function applyPreset(id: string): void {
	const preset = presetById(id);
	if (!preset) return;
	const before = snapshotAdjust();
	const { dials, advanced } = applyPresetValues(preset);
	dialValues.set(dials);
	advancedSettings.set(advanced);
	activePreset.set(preset.id);
	commitAdjustGesture(before);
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
	advancedSettings.set({ ...NEUTRAL_ADVANCED, gumTint: { ...NEUTRAL_ADVANCED.gumTint } });
	activePreset.set(null);
	undoStack.set([]);
	redoStack.set([]);
	compareHolding.set(false);
	showOriginal.set(false);
	sizeNoticeShown.set(false);
}
