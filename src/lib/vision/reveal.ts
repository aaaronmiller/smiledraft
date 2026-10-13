/**
 * Detection reveal (WP-05): SPEC-016.
 *
 * Builds the data for the one-time "see what the computer sees" animated
 * reveal: small snapshots of what the detector saw at each stage, with
 * plain-language captions. The S-01 explainer plays these frames; this
 * module only produces the payload. Snapshots are capped at 320 px wide
 * so the payload stays small.
 */

import { revealCaptions } from '$lib/copy/strings';
import { INNER_LIP } from '$lib/vision/landmarks';
import type { FaceGeometry } from '$lib/vision/face';
import type { MouthRoi } from '$lib/vision/roi';
import type { ArchInfo, DetectionReveal, DivisionSet, Point, RevealStage } from '$lib/vision/types';

const SNAPSHOT_MAX_W = 320;

function snapshot(canvas: HTMLCanvasElement): string {
	const scale = Math.min(1, SNAPSHOT_MAX_W / canvas.width);
	const out = document.createElement('canvas');
	out.width = Math.max(1, Math.round(canvas.width * scale));
	out.height = Math.max(1, Math.round(canvas.height * scale));
	const ctx = out.getContext('2d');
	if (!ctx) throw new Error('2d canvas context unavailable');
	ctx.drawImage(canvas, 0, 0, out.width, out.height);
	return out.toDataURL('image/jpeg', 0.72);
}

function drawStage(
	draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
	w: number,
	h: number
): HTMLCanvasElement {
	const c = document.createElement('canvas');
	c.width = w;
	c.height = h;
	const ctx = c.getContext('2d');
	if (!ctx) throw new Error('2d canvas context unavailable');
	draw(ctx, w, h);
	return c;
}

/** Stage 1: the analysis image with the face box and mouth ring marked. */
function faceStage(analysis: HTMLCanvasElement, geometry: FaceGeometry): string {
	const c = drawStage(
		(ctx, w, h) => {
			ctx.drawImage(analysis, 0, 0, w, h);
			const sx = w / analysis.width;
			const sy = h / analysis.height;
			const lm = geometry.landmarks;
			let x0 = w,
				y0 = h,
				x1 = 0,
				y1 = 0;
			for (const p of lm) {
				if (p.x < x0) x0 = p.x;
				if (p.x > x1) x1 = p.x;
				if (p.y < y0) y0 = p.y;
				if (p.y > y1) y1 = p.y;
			}
			ctx.strokeStyle = '#4fd1a5';
			ctx.lineWidth = Math.max(2, w / 200);
			ctx.strokeRect(x0 * sx, y0 * sy, (x1 - x0) * sx, (y1 - y0) * sy);
			ctx.strokeStyle = '#ffd166';
			ctx.beginPath();
			INNER_LIP.forEach((idx, k) => {
				const p = lm[idx] as Point;
				if (k === 0) ctx.moveTo(p.x * sx, p.y * sy);
				else ctx.lineTo(p.x * sx, p.y * sy);
			});
			ctx.closePath();
			ctx.stroke();
		},
		analysis.width,
		analysis.height
	);
	return snapshot(c);
}

/** Stage 2: the levelled mouth ROI. */
function roiStage(roi: MouthRoi): string {
	return snapshot(roi.canvas);
}

/** Stage 3: the ROI with the seed outline drawn over it. */
function seedStage(roi: MouthRoi, seed: Uint8Array): string {
	const c = drawStage(
		(ctx, w, h) => {
			ctx.drawImage(roi.canvas, 0, 0, w, h);
			ctx.fillStyle = 'rgba(79, 209, 165, 0.45)';
			const img = ctx.getImageData(0, 0, w, h);
			for (let i = 0; i < w * h; i++) {
				if (seed[i]) {
					img.data[i * 4] = 79;
					img.data[i * 4 + 1] = 209;
					img.data[i * 4 + 2] = 165;
					img.data[i * 4 + 3] = 255;
				}
			}
			ctx.putImageData(img, 0, 0);
		},
		roi.w,
		roi.h
	);
	return snapshot(c);
}

/** Stage 4: the ROI with arch curves and division ticks. */
function archesStage(roi: MouthRoi, arch: ArchInfo, divisions: DivisionSet): string {
	const c = drawStage(
		(ctx, w, h) => {
			ctx.drawImage(roi.canvas, 0, 0, w, h);
			const curve = (q: { a: number; b: number; c: number } | null, color: string): void => {
				if (!q) return;
				ctx.strokeStyle = color;
				ctx.lineWidth = Math.max(2, w / 256);
				ctx.beginPath();
				for (let x = 0; x < w; x += 4) {
					const y = q.a * x * x + q.b * x + q.c;
					if (x === 0) ctx.moveTo(x, y);
					else ctx.lineTo(x, y);
				}
				ctx.stroke();
			};
			curve(arch.bite, '#ffd166');
			curve(arch.gumUpper, '#4fd1a5');
			curve(arch.gumLower, '#4fd1a5');
			ctx.strokeStyle = '#ffffff';
			ctx.lineWidth = Math.max(2, w / 256);
			for (const list of [divisions.upper, divisions.lower]) {
				for (const x of list) {
					ctx.beginPath();
					ctx.moveTo(x, h * 0.42);
					ctx.lineTo(x, h * 0.58);
					ctx.stroke();
				}
			}
		},
		roi.w,
		roi.h
	);
	return snapshot(c);
}

export interface RevealInputs {
	analysis: HTMLCanvasElement;
	geometry: FaceGeometry;
	roi: MouthRoi;
	seed: Uint8Array;
	arch: ArchInfo;
	divisions: DivisionSet;
}

/** Build the four reveal stages (SPEC-016). */
export function buildReveal(inputs: RevealInputs): DetectionReveal {
	const stages: RevealStage[] = [
		{
			id: 'face',
			caption: revealCaptions.face,
			image: faceStage(inputs.analysis, inputs.geometry)
		},
		{ id: 'roi', caption: revealCaptions.roi, image: roiStage(inputs.roi) },
		{ id: 'seed', caption: revealCaptions.seed, image: seedStage(inputs.roi, inputs.seed) },
		{
			id: 'arches',
			caption: revealCaptions.arches,
			image: archesStage(inputs.roi, inputs.arch, inputs.divisions)
		}
	];
	return { stages };
}
