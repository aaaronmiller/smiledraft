/**
 * Outline session store tests (WP-08).
 *
 * SPEC-022: all outline edits undoable and redoable; the user can return
 * to the automatic outline. The twenty-edit sequence below mixes taps,
 * brush strokes, division changes and a restore, then undoes and redoes
 * the whole sequence exactly. Synthetic inputs only.
 */

import { describe, expect, test } from 'vitest';
import type { SegmentResult } from '$lib/segment/types';
import {
	beginOutlineSession,
	canOutlineRedo,
	canOutlineUndo,
	endOutlineSession,
	finishStroke,
	outlineDivisions,
	paintStrokeLive,
	redoOutline,
	restoreAutomaticOutline,
	setOutlineDivisions,
	startStroke,
	tapAdd,
	tapRemove,
	undoOutline,
	workingOutline
} from '../outline';
import { hardFromAlpha } from '$lib/outline/rederive';
import { get } from 'svelte/store';

const W = 64;
const H = 48;

function fakeSegment(): SegmentResult {
	const alpha = new Uint8Array(W * H);
	for (let y = 16; y < 32; y++) for (let x = 16; x < 48; x++) alpha[y * W + x] = 255;
	return {
		alpha,
		width: W,
		height: H,
		teethBox: { x: 16, y: 16, width: 32, height: 16 },
		source: 'refined',
		confidence: 0.8,
		reviewRequired: true,
		agreement: 0.9,
		modelRevision: 'test-rev',
		provider: 'test',
		timings: {
			readMs: 0,
			preprocessMs: 0,
			runMs: 0,
			fuseMs: 0,
			matteMs: 0,
			totalMs: 0
		}
	};
}

/** Tooth-coloured rect on a dark background, as ImageData. */
function fakeImage(): ImageData {
	const data = new Uint8ClampedArray(W * H * 4);
	for (let y = 0; y < H; y++) {
		for (let x = 0; x < W; x++) {
			const i = y * W + x;
			const isTooth = x >= 16 && x < 48 && y >= 16 && y < 32;
			data[i * 4] = isTooth ? 215 : 60;
			data[i * 4 + 1] = isTooth ? 205 : 40;
			data[i * 4 + 2] = isTooth ? 185 : 40;
			data[i * 4 + 3] = 255;
		}
	}
	return { data, width: W, height: H } as ImageData;
}

function hash(m: Uint8Array | null): string {
	if (!m) return 'null';
	let h = 2166136261;
	for (let i = 0; i < m.length; i++) {
		h ^= m[i] ?? 0;
		h = Math.imul(h, 16777619);
	}
	return String(h >>> 0);
}

function stroke(value: 0 | 1): void {
	startStroke();
	paintStrokeLive(
		[
			{ x: 20, y: 20 },
			{ x: 40, y: 28 }
		],
		4,
		0.5,
		value
	);
	finishStroke();
}

test('SPEC-022 twenty mixed edits fully undo and redo', () => {
	const seg = fakeSegment();
	beginOutlineSession(seg, fakeImage());
	const originalHash = hash(hardFromAlpha(seg.alpha));

	// Twenty mixed edits: taps, brush strokes, division changes, restore.
	tapAdd(24, 20); // 1
	tapRemove(40, 24); // 2
	stroke(1); // 3
	stroke(0); // 4
	setOutlineDivisions({ upper: [20, 30, 40], lower: [20, 30, 40] }); // 5
	tapAdd(30, 22); // 6
	tapRemove(22, 26); // 7
	stroke(1); // 8
	setOutlineDivisions({ upper: [21, 31, 41], lower: [21, 31, 41] }); // 9
	tapAdd(36, 20); // 10
	tapRemove(28, 24); // 11
	stroke(0); // 12
	tapAdd(20, 28); // 13
	setOutlineDivisions({ upper: [19, 29, 39], lower: [19, 29, 39] }); // 14
	tapRemove(44, 20); // 15
	stroke(1); // 16
	tapAdd(26, 18); // 17
	tapRemove(34, 26); // 18
	restoreAutomaticOutline(); // 19
	tapAdd(32, 24); // 20

	const finalHash = hash(workingOutline());
	const finalDivisions = get(outlineDivisions);
	expect(get(canOutlineUndo)).toBe(true);
	expect(get(canOutlineRedo)).toBe(false);

	for (let k = 0; k < 20; k++) undoOutline();
	expect(hash(workingOutline())).toBe(originalHash);
	expect(get(outlineDivisions)).toBeNull();
	expect(get(canOutlineUndo)).toBe(false);
	expect(get(canOutlineRedo)).toBe(true);

	for (let k = 0; k < 20; k++) redoOutline();
	expect(hash(workingOutline())).toBe(finalHash);
	expect(get(outlineDivisions)).toEqual(finalDivisions);
	expect(get(canOutlineUndo)).toBe(true);
	expect(get(canOutlineRedo)).toBe(false);

	endOutlineSession();
});

test('SPEC-022 undo of a division edit restores the previous divisions', () => {
	const seg = fakeSegment();
	beginOutlineSession(seg, fakeImage());
	const before = hash(workingOutline());
	setOutlineDivisions({ upper: [10, 20], lower: [10, 20] });
	expect(get(outlineDivisions)).toEqual({ upper: [10, 20], lower: [10, 20] });
	undoOutline();
	expect(get(outlineDivisions)).toBeNull();
	expect(hash(workingOutline())).toBe(before);
	endOutlineSession();
});

test('SPEC-022 restoreAutomaticOutline returns the exact automatic alpha', () => {
	const seg = fakeSegment();
	beginOutlineSession(seg, fakeImage());
	tapAdd(24, 20);
	stroke(1);
	expect(hash(workingOutline())).not.toBe(hash(hardFromAlpha(seg.alpha)));
	restoreAutomaticOutline();
	expect(hash(workingOutline())).toBe(hash(hardFromAlpha(seg.alpha)));
	// The restore is itself undoable.
	undoOutline();
	expect(hash(workingOutline())).not.toBe(hash(hardFromAlpha(seg.alpha)));
	endOutlineSession();
});

describe('SPEC-022 outline session guards', () => {
	test('edits outside a session throw', () => {
		endOutlineSession();
		expect(() => tapAdd(1, 1)).toThrow();
		expect(() => tapRemove(1, 1)).toThrow();
	});
});
