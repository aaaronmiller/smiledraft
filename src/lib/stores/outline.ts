/**
 * Outline editing session store (WP-08).
 *
 * SPEC-020 (tap-to-add / tap-to-remove), SPEC-021 (add/erase brushes),
 * SPEC-022 (every edit undoable and redoable; restore the automatic
 * outline), SPEC-023 (division drag/add/remove), SPEC-017 (manual
 * marking session).
 *
 * One session holds the binary working outline plus the matte context
 * (luminance guide, mouth-opening gate, lip band) built once from the
 * analysis bitmap. Every commit re-runs the soft matte and writes a new
 * SegmentResult into the `segmentResult` store, so the renderer consumes
 * edits through the unchanged WP-07 path. Undo/redo are snapshot-based:
 * each frame holds the full working outline and division overrides, so a
 * twenty-edit sequence undoes and redoes exactly.
 */

import { derived, writable } from 'svelte/store';
import { dilateSquare } from '$lib/segment/morph';
import type { SegmentResult } from '$lib/segment/types';
import { segmentResult } from './segment';
import {
	floodGrow,
	labFieldFromRgb,
	outlineSubtract,
	outlineUnion,
	type LabField
} from '$lib/outline/flood';
import { paintStroke, type StrokePoint } from '$lib/outline/brush';
import {
	hardFromAlpha,
	matteContextFromRgb,
	segmentFromEdit,
	type MatteContext
} from '$lib/outline/rederive';

/** Division x positions per arch in ROI coords (SPEC-023). */
export interface DivisionEdits {
	upper: number[];
	lower: number[];
}

/** One undo frame: the full working outline plus division overrides. */
interface UndoFrame {
	hard: Uint8Array;
	divisions: DivisionEdits | null;
}

/** Cap history so a long session cannot grow it without bound. */
export const MAX_OUTLINE_HISTORY = 50;

interface Session {
	lab: LabField;
	ctx: MatteContext;
	original: SegmentResult;
	width: number;
	height: number;
	/** 'edited' for fix-tools sessions, 'manual' for SPEC-017 sessions. */
	kind: 'edited' | 'manual';
}

let session: Session | null = null;

/** True while an outline editing session is open. */
export const outlineActive = writable(false);

/** 'edited' for fix-tools sessions, 'manual' for SPEC-017 sessions. */
export const outlineKind = writable<'edited' | 'manual'>('edited');

/** SPEC-017: true while the manual-marking view replaces the error screen. */
export const manualMarkActive = writable(false);

/**
 * WP-08 (SPEC-039): when true, the fix screen opens with tooth-edge
 * editing active. Set by the adjust screen's "Mark tooth edges" action.
 */
export const fixStartInEdgeMode = writable(false);

const undoStack = writable<UndoFrame[]>([]);
const redoStack = writable<UndoFrame[]>([]);

export const canOutlineUndo = derived(undoStack, ($s) => $s.length > 0);
export const canOutlineRedo = derived(redoStack, ($s) => $s.length > 0);

/** Working binary outline; null outside a session. */
export const outlineHard = writable<Uint8Array | null>(null);

/** Division overrides in ROI coords; null means "use vision's" (SPEC-023). */
export const outlineDivisions = writable<DivisionEdits | null>(null);

/** Bumped on every working-outline change so the overlay redraws. */
export const outlineVersion = writable(0);

function currentFrame(): UndoFrame {
	let hard: Uint8Array | null = null;
	let divisions: DivisionEdits | null = null;
	outlineHard.update((h) => {
		hard = h ? h.slice() : null;
		return h;
	});
	outlineDivisions.update((d) => {
		divisions = d ? { upper: [...d.upper], lower: [...d.lower] } : null;
		return d;
	});
	if (!hard) throw new Error('outline: no active session');
	return { hard, divisions };
}

function restoreFrame(frame: UndoFrame): void {
	if (!session) return;
	outlineHard.set(frame.hard.slice());
	outlineDivisions.set(
		frame.divisions
			? { upper: [...frame.divisions.upper], lower: [...frame.divisions.lower] }
			: null
	);
	outlineVersion.update((v) => v + 1);
	segmentResult.set(segmentFromEdit(session.original, frame.hard, session.ctx, session.kind));
}

/**
 * Open an editing session over an automatic SegmentResult.
 * `image` is the analysis bitmap as ImageData. When vision's mouth masks
 * are unavailable, the opening gate is reconstructed as dilate(auto
 * outline) (decision 0062); pass explicit masks when they exist.
 */
export function beginOutlineSession(
	seg: SegmentResult,
	image: ImageData,
	masks?: { openMask?: Uint8Array; lipMask?: Uint8Array }
): void {
	endOutlineSession();
	const { width, height } = seg;
	const hard = hardFromAlpha(seg.alpha);
	const openMask =
		masks?.openMask ?? dilateSquare(hard, width, height, Math.max(4, Math.round(width * 0.03)));
	const lipMask = masks?.lipMask ?? new Uint8Array(width * height);
	const ctx = matteContextFromRgb(image.data, width, height, openMask, lipMask);
	session = {
		lab: labFieldFromRgb(image.data, width, height),
		ctx,
		original: seg,
		width,
		height,
		kind: 'edited'
	};
	outlineHard.set(hard);
	outlineDivisions.set(null);
	undoStack.set([]);
	redoStack.set([]);
	outlineActive.set(true);
	outlineKind.set('edited');
	outlineVersion.update((v) => v + 1);
}

/**
 * Open a session for a manually marked outline (SPEC-017): the caller
 * supplies the grown teeth region plus the mouth-box gate and lip band.
 */
export function beginManualOutlineSession(
	seg: SegmentResult,
	image: ImageData,
	teeth: Uint8Array,
	openMask: Uint8Array,
	lipMask: Uint8Array
): void {
	beginOutlineSession(seg, image, { openMask, lipMask });
	if (!session) throw new Error('outline: manual session failed to open');
	session.kind = 'manual';
	outlineKind.set('manual');
	outlineHard.set(teeth.slice());
	outlineVersion.update((v) => v + 1);
	segmentResult.set(segmentFromEdit(session.original, teeth, session.ctx, 'manual'));
}

/** Close the session and clear its history. */
export function endOutlineSession(): void {
	session = null;
	outlineHard.set(null);
	outlineDivisions.set(null);
	undoStack.set([]);
	redoStack.set([]);
	outlineActive.set(false);
}

/** Clear outline state when a new photo is accepted. */
export function resetOutline(): void {
	endOutlineSession();
}

function requireSession(): Session {
	if (!session) throw new Error('outline: no active session');
	return session;
}

function commitWorking(hard: Uint8Array): void {
	const s = requireSession();
	outlineHard.set(hard);
	outlineVersion.update((v) => v + 1);
	segmentResult.set(segmentFromEdit(s.original, hard, s.ctx, s.kind));
}

/** SPEC-020: tap-to-add — grow the teeth-coloured region and union it in. */
export function tapAdd(x: number, y: number): void {
	const s = requireSession();
	const frame = currentFrame();
	const region = floodGrow(s.lab, s.width, s.height, x, y, s.ctx.openMask);
	pushUndoFrame(frame);
	commitWorking(outlineUnion(frame.hard, region));
}

/** SPEC-020: tap-to-remove — grow the teeth-coloured region and subtract it. */
export function tapRemove(x: number, y: number): void {
	const s = requireSession();
	const frame = currentFrame();
	const region = floodGrow(s.lab, s.width, s.height, x, y, frame.hard);
	pushUndoFrame(frame);
	commitWorking(outlineSubtract(frame.hard, region));
}

function pushUndoFrame(frame: UndoFrame): void {
	undoStack.update((stack) => [...stack.slice(-(MAX_OUTLINE_HISTORY - 1)), frame]);
	redoStack.set([]);
}

/**
 * SPEC-021: start a brush stroke. Snapshots first; subsequent
 * paintStrokeLive calls mutate the working outline; finishStroke commits
 * the matte + renderer update once.
 */
export function startStroke(): void {
	pushUndoFrame(currentFrame());
}

export function paintStrokeLive(
	points: StrokePoint[],
	radius: number,
	softness: number,
	value: 0 | 1
): void {
	const s = requireSession();
	let hard: Uint8Array | null = null;
	outlineHard.update((h) => {
		hard = h;
		return h;
	});
	if (!hard) return;
	paintStroke(hard, s.width, s.height, points, radius, softness, value);
	outlineVersion.update((v) => v + 1);
}

/** SPEC-021: finish a brush stroke — re-matte and publish the result. */
export function finishStroke(): void {
	const s = requireSession();
	let hard: Uint8Array | null = null;
	outlineHard.subscribe((h) => {
		hard = h;
	})();

	if (!hard) return;
	segmentResult.set(segmentFromEdit(s.original, hard, s.ctx, s.kind));
	outlineVersion.update((v) => v + 1);
}

/** SPEC-022: undo one outline edit (tap, brush stroke or division change). */
export function undoOutline(): void {
	let frame: UndoFrame | undefined;
	undoStack.update((stack) => {
		frame = stack[stack.length - 1];
		return stack.slice(0, -1);
	});
	if (!frame) return;
	redoStack.update((stack) => [...stack.slice(-(MAX_OUTLINE_HISTORY - 1)), currentFrame()]);
	restoreFrame(frame);
}

/** SPEC-022: redo one undone outline edit. */
export function redoOutline(): void {
	let frame: UndoFrame | undefined;
	redoStack.update((stack) => {
		frame = stack[stack.length - 1];
		return stack.slice(0, -1);
	});
	if (!frame) return;
	undoStack.update((stack) => [...stack.slice(-(MAX_OUTLINE_HISTORY - 1)), currentFrame()]);
	restoreFrame(frame);
}

/**
 * SPEC-022: return to the automatic outline as one undoable edit (so the
 * user can change their mind back).
 */
export function restoreAutomaticOutline(): void {
	const s = requireSession();
	pushUndoFrame(currentFrame());
	const hard = hardFromAlpha(s.original.alpha);
	outlineDivisions.set(null);
	commitWorking(hard);
	// Restoring returns the exact automatic result, not an 'edited' copy.
	segmentResult.set(s.original);
}

/** SPEC-023: replace the division sets (drag/add/remove commit). */
export function setOutlineDivisions(divisions: DivisionEdits): void {
	pushUndoFrame(currentFrame());
	outlineDivisions.set({ upper: [...divisions.upper], lower: [...divisions.lower] });
	outlineVersion.update((v) => v + 1);
}

/** Current working outline for tests and the overlay renderer. */
export function workingOutline(): Uint8Array | null {
	let hard: Uint8Array | null = null;
	outlineHard.subscribe((h) => {
		hard = h;
	})();
	return hard;
}
