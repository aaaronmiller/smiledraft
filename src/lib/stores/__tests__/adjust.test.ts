/**
 * WP-12 adjust store tests: snapshot undo across dials + advanced +
 * presets. Every test names the SPEC clause it covers: SPEC-038 (one
 * gesture is one undo step), SPEC-060 (advanced controls, each with a
 * reset), SPEC-062 (presets apply and undo in one step).
 */
import { beforeEach, expect, test } from 'vitest';
import { get } from 'svelte/store';
import {
	activePreset,
	advancedSettings,
	applyPreset,
	canRedo,
	canUndo,
	commitAdjustGesture,
	commitDialGesture,
	dialValues,
	redoAdjust,
	redoStack,
	resetAdjust,
	resetAdvancedControl,
	resetAllAdvanced,
	resetDials,
	setAdvancedSettings,
	snapshotAdjust,
	undoAdjust,
	undoStack
} from '../adjust';
import { NEUTRAL_ADVANCED } from '$lib/adjust/advanced';

beforeEach(() => {
	resetAdjust();
});

function stackSize(): number {
	return get(undoStack).length;
}

test('SPEC-038 dial gesture commits one undo step and undoes cleanly', () => {
	commitDialGesture('w', 0);
	dialValues.set({ w: 0.5, s: 0, g: 0 });
	// Simulate the dial's onCommit(before) after the value changed.
	commitDialGesture('w', 0);
	expect(stackSize()).toBe(1);
	undoAdjust();
	expect(get(dialValues)).toEqual({ w: 0, s: 0, g: 0 });
	expect(get(canUndo)).toBe(false);
	expect(get(canRedo)).toBe(true);
	redoAdjust();
	expect(get(dialValues)).toEqual({ w: 0.5, s: 0, g: 0 });
});

test('SPEC-038 unchanged gesture commits nothing', () => {
	commitDialGesture('w', 0);
	expect(stackSize()).toBe(0);
	commitAdjustGesture(snapshotAdjust());
	expect(stackSize()).toBe(0);
});

test('SPEC-062 applying a preset sets every affected control in one step', () => {
	applyPreset('hollywood');
	expect(get(dialValues)).toEqual({ w: 0.95, s: 0.35, g: -1 });
	expect(get(advancedSettings).saturation).toBe(-0.6);
	expect(get(advancedSettings).gloss).toBe(0.3);
	expect(get(activePreset)).toBe('hollywood');
	expect(stackSize()).toBe(1);
});

test('SPEC-062 a preset undoes in one step', () => {
	applyPreset('natural');
	expect(stackSize()).toBe(1);
	undoAdjust();
	expect(get(dialValues)).toEqual({ w: 0, s: 0, g: 0 });
	expect(get(advancedSettings)).toEqual(NEUTRAL_ADVANCED);
	expect(get(activePreset)).toBeNull();
});

test('SPEC-062 moving a dial clears the active preset', () => {
	applyPreset('natural');
	// The dial applies its new value, then calls onCommit(before).
	dialValues.set({ w: 0.4, s: 0, g: -0.2 });
	commitDialGesture('w', 0.2);
	expect(get(activePreset)).toBeNull();
	undoAdjust();
	expect(get(activePreset)).toBe('natural');
});

test('SPEC-062 moving an advanced control clears the active preset', () => {
	applyPreset('natural');
	const before = snapshotAdjust();
	setAdvancedSettings({ ...before.advanced, brightness: 0.2 });
	commitAdjustGesture(before);
	expect(get(activePreset)).toBeNull();
});

test('SPEC-060 resetting one advanced control keeps the others', () => {
	const before = snapshotAdjust();
	advancedSettings.set({
		...before.advanced,
		brightness: 0.4,
		contrast: -0.3,
		gumTint: { hueDeg: 0, saturation: 0, lightness: 8 }
	});
	commitAdjustGesture(before);
	const sizeBefore = stackSize();
	resetAdvancedControl('brightness');
	expect(get(advancedSettings).brightness).toBe(0);
	expect(get(advancedSettings).contrast).toBe(-0.3);
	expect(get(advancedSettings).gumTint.lightness).toBe(8);
	expect(stackSize()).toBe(sizeBefore + 1);
	undoAdjust();
	expect(get(advancedSettings).brightness).toBe(0.4);
});

test('SPEC-060 resetting length/width returns them to follow-the-dial', () => {
	const before = snapshotAdjust();
	advancedSettings.set({ ...before.advanced, length: 1.1, width: 0.9 });
	commitAdjustGesture(before);
	resetAdvancedControl('length');
	expect(get(advancedSettings).length).toBeNull();
	expect(get(advancedSettings).width).toBe(0.9);
	resetAdvancedControl('width');
	expect(get(advancedSettings).width).toBeNull();
});

test('SPEC-060 resetting a gum tint sub-control zeroes only it', () => {
	const before = snapshotAdjust();
	advancedSettings.set({
		...before.advanced,
		gumTint: { hueDeg: 10, saturation: 0.2, lightness: -5 }
	});
	commitAdjustGesture(before);
	resetAdvancedControl('gumTint.lightness');
	expect(get(advancedSettings).gumTint).toEqual({ hueDeg: 10, saturation: 0.2, lightness: 0 });
});

test('SPEC-060 reset-all restores neutral fine tune in one step', () => {
	const before = snapshotAdjust();
	advancedSettings.set({ ...before.advanced, hueDeg: 10, gloss: 0.5 });
	commitAdjustGesture(before);
	const sizeBefore = stackSize();
	resetAllAdvanced();
	expect(get(advancedSettings)).toEqual(NEUTRAL_ADVANCED);
	expect(stackSize()).toBe(sizeBefore + 1);
	undoAdjust();
	expect(get(advancedSettings).hueDeg).toBe(10);
});

test('SPEC-038 reset dials clears the preset but keeps the fine tune', () => {
	applyPreset('bright-natural');
	resetDials();
	expect(get(dialValues)).toEqual({ w: 0, s: 0, g: 0 });
	expect(get(activePreset)).toBeNull();
	// The preset's fine tune survives the primary reset.
	expect(get(advancedSettings).saturation).toBe(-0.25);
	undoAdjust();
	expect(get(dialValues)).toEqual({ w: 0.55, s: 0.1, g: -0.5 });
	expect(get(activePreset)).toBe('bright-natural');
});

test('SPEC-038 redo stack clears on a new gesture', () => {
	applyPreset('natural');
	undoAdjust();
	expect(get(redoStack).length).toBe(1);
	applyPreset('hollywood');
	expect(get(redoStack).length).toBe(0);
});
