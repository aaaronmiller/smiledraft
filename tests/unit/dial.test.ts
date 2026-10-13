/**
 * WP-02 dial component tests. Every test names the SPEC clause it covers:
 * SPEC-035 plain-language position labels, SPEC-036 pointer/wheel/keyboard
 * operation, SPEC-038 one gesture commits one undo entry, SPEC-241 the
 * slider role with name, role and value for assistive technology.
 */
// @vitest-environment happy-dom
import { cleanup, fireEvent, render } from '@testing-library/svelte';
import { afterEach, expect, test, vi } from 'vitest';
import Dial from '../../src/lib/components/Dial.svelte';
import { labelFor, pointerAngle, wrapAngleDelta } from '../../src/lib/components/dial';
import { dials } from '../../src/lib/copy/strings';

const whitenessLabels = [...dials.whiteness.labels];

function renderDial(props: Record<string, unknown> = {}) {
	return render(Dial, {
		props: { label: 'Whiteness', labels: whitenessLabels, kind: 'gradient', ...props }
	});
}

/** A 100x100 dial square at the origin, so the centre is (50, 50). */
function stubRect(el: Element) {
	vi.spyOn(el, 'getBoundingClientRect').mockReturnValue({
		left: 0,
		top: 0,
		width: 100,
		height: 100,
		right: 100,
		bottom: 100,
		x: 0,
		y: 0,
		toJSON: () => ({})
	} as DOMRect);
}

afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
	vi.useRealTimers();
});

test('SPEC-241 the dial is a slider with an accessible name', () => {
	const { getByRole } = renderDial();
	const slider = getByRole('slider', { name: 'Whiteness' });
	expect(slider).toBeTruthy();
});

test('SPEC-241 the dial exposes min, max, current value and value text', () => {
	const { getByRole } = renderDial();
	const slider = getByRole('slider', { name: 'Whiteness' });
	expect(slider.getAttribute('aria-valuemin')).toBe('-100');
	expect(slider.getAttribute('aria-valuemax')).toBe('100');
	expect(slider.getAttribute('aria-valuenow')).toBe('0');
	expect(slider.getAttribute('aria-valuetext')).toBe('Original, 0');
});

test('SPEC-035 plain-language labels change at the defined thresholds', () => {
	const at = (v: number) => labelFor(whitenessLabels, v);
	expect(at(-1)).toBe('Darker');
	expect(at(-0.61)).toBe('Darker');
	expect(at(-0.6)).toBe('Warmer');
	expect(at(-0.5)).toBe('Warmer');
	expect(at(0)).toBe('Original');
	expect(at(0.15)).toBe('Bright');
	expect(at(0.5)).toBe('Very bright');
	expect(at(0.85)).toBe('Brilliant');
	expect(at(1)).toBe('Brilliant');
});

test('SPEC-035 the value text carries the label plus the number', async () => {
	const { getByRole } = renderDial();
	const slider = getByRole('slider', { name: 'Whiteness' });
	await fireEvent.keyDown(slider, { key: 'End' });
	await fireEvent.keyUp(slider);
	expect(slider.getAttribute('aria-valuenow')).toBe('100');
	expect(slider.getAttribute('aria-valuetext')).toBe('Brilliant, +100');
});

test('SPEC-036 arrow keys move the dial by one percent', async () => {
	const { getByRole } = renderDial();
	const slider = getByRole('slider', { name: 'Whiteness' });
	await fireEvent.keyDown(slider, { key: 'ArrowRight' });
	expect(slider.getAttribute('aria-valuenow')).toBe('1');
	await fireEvent.keyDown(slider, { key: 'ArrowLeft' });
	expect(slider.getAttribute('aria-valuenow')).toBe('0');
	await fireEvent.keyDown(slider, { key: 'ArrowDown' });
	expect(slider.getAttribute('aria-valuenow')).toBe('-1');
});

test('SPEC-036 shifted arrow keys move five percent at a time', async () => {
	const { getByRole } = renderDial();
	const slider = getByRole('slider', { name: 'Whiteness' });
	await fireEvent.keyDown(slider, { key: 'ArrowUp', shiftKey: true });
	expect(slider.getAttribute('aria-valuenow')).toBe('5');
});

test('SPEC-036 PageUp and PageDown move the dial by ten percent', async () => {
	const { getByRole } = renderDial();
	const slider = getByRole('slider', { name: 'Whiteness' });
	await fireEvent.keyDown(slider, { key: 'PageUp' });
	expect(slider.getAttribute('aria-valuenow')).toBe('10');
	await fireEvent.keyDown(slider, { key: 'PageDown' });
	expect(slider.getAttribute('aria-valuenow')).toBe('0');
});

test('SPEC-036 Home returns to neutral and End goes to the maximum', async () => {
	const { getByRole } = renderDial();
	const slider = getByRole('slider', { name: 'Whiteness' });
	await fireEvent.keyDown(slider, { key: 'End' });
	expect(slider.getAttribute('aria-valuenow')).toBe('100');
	await fireEvent.keyDown(slider, { key: 'Home' });
	expect(slider.getAttribute('aria-valuenow')).toBe('0');
});

test('SPEC-038 one keyboard gesture commits exactly one undo entry on key release', async () => {
	const onCommit = vi.fn();
	const { getByRole } = renderDial({ onCommit });
	const slider = getByRole('slider', { name: 'Whiteness' });
	await fireEvent.keyDown(slider, { key: 'ArrowRight' });
	await fireEvent.keyDown(slider, { key: 'ArrowRight' });
	expect(onCommit).not.toHaveBeenCalled();
	await fireEvent.keyUp(slider);
	expect(onCommit).toHaveBeenCalledTimes(1);
	expect(onCommit).toHaveBeenCalledWith(0);
});

test('SPEC-036 the wheel moves the dial five percent per tick', async () => {
	vi.useFakeTimers();
	const { getByRole } = renderDial();
	const slider = getByRole('slider', { name: 'Whiteness' });
	await fireEvent.wheel(slider, { deltaY: 100 });
	expect(slider.getAttribute('aria-valuenow')).toBe('-5');
	await fireEvent.wheel(slider, { deltaY: -100 });
	expect(slider.getAttribute('aria-valuenow')).toBe('0');
});

test('SPEC-038 one wheel gesture commits once after 350 ms of inactivity', async () => {
	vi.useFakeTimers();
	const onCommit = vi.fn();
	const { getByRole } = renderDial({ onCommit });
	const slider = getByRole('slider', { name: 'Whiteness' });
	await fireEvent.wheel(slider, { deltaY: 100 });
	await fireEvent.wheel(slider, { deltaY: 100 });
	await vi.advanceTimersByTimeAsync(349);
	expect(onCommit).not.toHaveBeenCalled();
	await vi.advanceTimersByTimeAsync(1);
	expect(onCommit).toHaveBeenCalledTimes(1);
	expect(onCommit).toHaveBeenCalledWith(0);
});

test('SPEC-036 pointer angle maps around the centre, not vertically', async () => {
	const { getByRole } = renderDial();
	const slider = getByRole('slider', { name: 'Whiteness' });
	stubRect(slider);
	// Straight down from the centre is 180 degrees away from straight up.
	await fireEvent.pointerDown(slider, { clientX: 50, clientY: 10, pointerId: 1 });
	await fireEvent.pointerMove(slider, { clientX: 90, clientY: 50, pointerId: 1 });
	// 90 degrees of travel is 90/135 = two thirds of the range.
	expect(slider.getAttribute('aria-valuenow')).toBe('67');
	await fireEvent.pointerUp(slider, { pointerId: 1 });
});

test('SPEC-036 dragging counterclockwise lowers the value', async () => {
	const { getByRole } = renderDial();
	const slider = getByRole('slider', { name: 'Whiteness' });
	stubRect(slider);
	await fireEvent.pointerDown(slider, { clientX: 50, clientY: 10, pointerId: 1 });
	await fireEvent.pointerMove(slider, { clientX: 10, clientY: 50, pointerId: 1 });
	expect(slider.getAttribute('aria-valuenow')).toBe('-67');
	await fireEvent.pointerUp(slider, { pointerId: 1 });
});

test('SPEC-036 the value clamps at the ends of travel', async () => {
	const { getByRole } = renderDial();
	const slider = getByRole('slider', { name: 'Whiteness' });
	stubRect(slider);
	await fireEvent.pointerDown(slider, { clientX: 50, clientY: 10, pointerId: 1 });
	// 180 degrees would be 1.33, clamped to the maximum.
	await fireEvent.pointerMove(slider, { clientX: 50, clientY: 90, pointerId: 1 });
	expect(slider.getAttribute('aria-valuenow')).toBe('100');
	await fireEvent.pointerUp(slider, { pointerId: 1 });
});

test('SPEC-036 the neutral detent catches a drag that lands near neutral', async () => {
	const { getByRole } = renderDial({ value: 0.05 });
	const slider = getByRole('slider', { name: 'Whiteness' });
	stubRect(slider);
	await fireEvent.pointerDown(slider, { clientX: 50, clientY: 10, pointerId: 1 });
	// -3 degrees from 0.05 lands at 0.028, inside the snap window.
	const x = 50 + 40 * Math.sin((-3 * Math.PI) / 180);
	const y = 50 - 40 * Math.cos((-3 * Math.PI) / 180);
	await fireEvent.pointerMove(slider, { clientX: x, clientY: y, pointerId: 1 });
	expect(slider.getAttribute('aria-valuenow')).toBe('0');
	await fireEvent.pointerUp(slider, { pointerId: 1 });
});

test('SPEC-036 the detent holds neutral against a tiny drag from neutral', async () => {
	const { getByRole } = renderDial();
	const slider = getByRole('slider', { name: 'Whiteness' });
	stubRect(slider);
	await fireEvent.pointerDown(slider, { clientX: 50, clientY: 10, pointerId: 1 });
	// 3 degrees is 0.022 of the range, inside the snap window.
	const x = 50 + 40 * Math.sin((3 * Math.PI) / 180);
	const y = 50 - 40 * Math.cos((3 * Math.PI) / 180);
	await fireEvent.pointerMove(slider, { clientX: x, clientY: y, pointerId: 1 });
	expect(slider.getAttribute('aria-valuenow')).toBe('0');
	await fireEvent.pointerUp(slider, { pointerId: 1 });
});

test('SPEC-036 holding Shift during a drag moves in fine mode', async () => {
	const { getByRole } = renderDial();
	const slider = getByRole('slider', { name: 'Whiteness' });
	stubRect(slider);
	await fireEvent.pointerDown(slider, { clientX: 50, clientY: 10, pointerId: 1 });
	await fireEvent.pointerMove(slider, { clientX: 90, clientY: 50, pointerId: 1, shiftKey: true });
	// 90 degrees at quarter speed: 90/135 * 0.25 = one sixth of the range.
	expect(slider.getAttribute('aria-valuenow')).toBe('17');
	await fireEvent.pointerUp(slider, { pointerId: 1 });
});

test('SPEC-036 a 600 ms touch long press engages fine mode', async () => {
	vi.useFakeTimers();
	const { getByRole } = renderDial();
	const slider = getByRole('slider', { name: 'Whiteness' });
	stubRect(slider);
	await fireEvent.pointerDown(slider, {
		clientX: 50,
		clientY: 10,
		pointerId: 1,
		pointerType: 'touch'
	});
	await vi.advanceTimersByTimeAsync(600);
	await fireEvent.pointerMove(slider, {
		clientX: 90,
		clientY: 50,
		pointerId: 1,
		pointerType: 'touch'
	});
	expect(slider.getAttribute('aria-valuenow')).toBe('17');
	await fireEvent.pointerUp(slider, { pointerId: 1 });
});

test('SPEC-036 a value bubble appears while dragging and clears on release', async () => {
	const { getByText, getByRole, queryByText } = renderDial();
	const slider = getByRole('slider', { name: 'Whiteness' });
	stubRect(slider);
	await fireEvent.pointerDown(slider, { clientX: 50, clientY: 10, pointerId: 1 });
	expect(getByText('Original, 0')).toBeTruthy();
	await fireEvent.pointerMove(slider, { clientX: 90, clientY: 50, pointerId: 1 });
	expect(getByText('Very bright, +67')).toBeTruthy();
	await fireEvent.pointerUp(slider, { pointerId: 1 });
	expect(queryByText('Very bright, +67')).toBeNull();
});

test('SPEC-038 one pointer gesture commits exactly one undo entry on release', async () => {
	const onCommit = vi.fn();
	const { getByRole } = renderDial({ onCommit });
	const slider = getByRole('slider', { name: 'Whiteness' });
	stubRect(slider);
	await fireEvent.pointerDown(slider, { clientX: 50, clientY: 10, pointerId: 1 });
	await fireEvent.pointerMove(slider, { clientX: 90, clientY: 50, pointerId: 1 });
	await fireEvent.pointerMove(slider, { clientX: 50, clientY: 90, pointerId: 1 });
	await fireEvent.pointerUp(slider, { pointerId: 1 });
	expect(onCommit).toHaveBeenCalledTimes(1);
	expect(onCommit).toHaveBeenCalledWith(0);
});

test('SPEC-036 pointerAngle measures clockwise from straight up', () => {
	expect(pointerAngle(50, 50, 50, 10)).toBeCloseTo(0, 5);
	expect(pointerAngle(50, 50, 90, 50)).toBeCloseTo(90, 5);
	expect(pointerAngle(50, 50, 10, 50)).toBeCloseTo(-90, 5);
	expect(pointerAngle(50, 50, 50, 90)).toBeCloseTo(180, 5);
});

test('SPEC-036 angle deltas wrap across the bottom gap without jumping', () => {
	expect(wrapAngleDelta(270)).toBe(-90);
	expect(wrapAngleDelta(-270)).toBe(90);
	expect(wrapAngleDelta(45)).toBe(45);
});
