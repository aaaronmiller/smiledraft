/**
 * Pure dial math for Dial.svelte (design.md 4.11, SPEC-035/036/241).
 *
 * The dial travels 270 degrees (-135 to +135 from the top). The public value
 * domain is -1..1; assistive technology sees it as -100..100 percent.
 * Strict TypeScript, no DOM, no placeholders.
 */

/** Degrees of travel each way from the top; total travel is 270 degrees. */
export const SWEEP_DEGREES = 135;

/** Values this close to neutral snap to 0 (the neutral detent). */
export const SNAP_WINDOW = 0.03;

/** Multiplier while Shift is held or a touch long-press is active. */
export const FINE_SCALE = 0.25;

/** Milliseconds a touch must stay down before fine mode engages. */
export const LONG_PRESS_MS = 600;

/** How far a touch may move before the long press is cancelled. */
export const LONG_PRESS_DRIFT = 8;

/** Wheel inactivity before one wheel gesture commits (SPEC-038). */
export const WHEEL_COMMIT_MS = 350;

export const STEP_SMALL = 0.01; // arrow keys: 1 percent (SPEC-036)
export const STEP_LARGE = 0.1; // PageUp / PageDown: 10 percent (SPEC-036)
export const WHEEL_STEP = 0.05; // one wheel tick: 5 percent

/** A threshold step in the label table: [value, plain-language text]. */
export type LabelStep = readonly [number, string];

/** Clamp a dial value to the -1..1 travel. */
export function clampValue(v: number): number {
	return Math.min(1, Math.max(-1, v));
}

/**
 * Angle of a pointer around the dial centre, in degrees: 0 is straight up,
 * clockwise positive, in the range -180..180.
 */
export function pointerAngle(cx: number, cy: number, x: number, y: number): number {
	return (Math.atan2(x - cx, -(y - cy)) * 180) / Math.PI;
}

/** Wrap an angle difference into -180..180 so drags never jump the gap. */
export function wrapAngleDelta(delta: number): number {
	if (delta > 180) return delta - 360;
	if (delta < -180) return delta + 360;
	return delta;
}

/** Apply an angular drag to a value; fine scales the response. */
export function dragToValue(value: number, deltaAngle: number, fine: boolean): number {
	return clampValue(value + (deltaAngle / SWEEP_DEGREES) * (fine ? FINE_SCALE : 1));
}

/** Value in percent for aria-valuenow and display. */
export function toPercent(v: number): number {
	return Math.round(v * 100);
}

/** Signed percent text, e.g. "+35" or "-20"; zero renders as "0". */
export function signedPercent(v: number): string {
	const n = toPercent(v);
	return (n > 0 ? '+' : '') + String(n);
}

/**
 * Plain-language label for a value (SPEC-035): the table is ascending, and
 * the last threshold at or below the value wins.
 */
export function labelFor(labels: readonly LabelStep[], v: number): string {
	const first = labels[0];
	let out = first ? first[1] : '';
	for (const [threshold, text] of labels) {
		if (v >= threshold - 1e-9) out = text;
	}
	return out;
}

/** Tick angles for the dial face, every 10 percent of the range. */
export function tickAngles(): number[] {
	const out: number[] = [];
	for (let k = 0; k <= 10; k++) out.push(-SWEEP_DEGREES + (2 * SWEEP_DEGREES * k) / 10);
	return out;
}

/** A point on a circle around (cx, cy) at an angle in degrees (0 = up). */
export function polar(cx: number, cy: number, r: number, deg: number): [number, number] {
	const a = ((deg - 90) * Math.PI) / 180;
	return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
}

/** SVG path for an arc of radius r around (cx, cy) from angle a0 to a1. */
export function arcPath(cx: number, cy: number, r: number, a0: number, a1: number): string {
	const [x0, y0] = polar(cx, cy, r, a0);
	const [x1, y1] = polar(cx, cy, r, a1);
	const large = Math.abs(a1 - a0) > 180 ? 1 : 0;
	const sweep = a1 > a0 ? 1 : 0;
	return `M${x0.toFixed(2)} ${y0.toFixed(2)} A${r} ${r} 0 ${large} ${sweep} ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}
