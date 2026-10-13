/**
 * Dentist card layout and drawing (WP-10).
 *
 * One image containing the before and after (full face and mouth close-up),
 * the setting values in plain language, the nearest shade name when a shade
 * library is active, the accuracy level of that shade, the date, and the
 * SPEC-101 visual-aid statement. A mouth-only variant omits the face rows
 * for privacy (SPEC-054). Drawn on a 2D canvas so the same code serves the
 * card image export and the printable PDF.
 *
 * SPEC-051, SPEC-052, SPEC-054, SPEC-101.
 */

import { dentistCard, dials } from '$lib/copy/strings';
import type { ExportParams } from './types';

/** Card image size (3:4 portrait; legible printed on letter/A4). */
export const CARD_W = 1800;
export const CARD_H = 2400;

const MARGIN = 90;
const GAP = 90;
const COL_W = (CARD_W - MARGIN * 2 - GAP) / 2; // 810
const IMG_H = 540;

export interface CardImageSlot {
	x: number;
	y: number;
	w: number;
	h: number;
	caption: string;
	kind: 'face' | 'mouth';
	column: 'before' | 'after';
}

export interface CardLayout {
	width: number;
	height: number;
	brand: { x: number; y: number; text: string };
	date: { x: number; y: number; text: string };
	images: CardImageSlot[];
	settingsHeading: { x: number; y: number };
	settings: { x: number; y: number; lineHeight: number };
	shade: { x: number; y: number } | null;
	disclaimer: { x: number; y: number; maxWidth: number };
	mouthOnly: boolean;
}

/** Plain-language settings lines from dial values (SPEC-051). */
export function describeSettings(params: ExportParams): string[] {
	const labelFor = (table: readonly (readonly [number, string])[], v: number): string => {
		let label = table[0]?.[1] ?? '';
		for (const [threshold, name] of table) {
			if (v >= threshold) label = name;
			else break;
		}
		return label;
	};
	return [
		`${dials.whiteness.name}: ${labelFor(dials.whiteness.labels, params.w)}`,
		`${dials.size.name}: ${labelFor(dials.size.labels, params.s)}`,
		`${dials.spacing.name}: ${labelFor(dials.spacing.labels, params.g)}`
	];
}

/**
 * Wrap text to lines that fit maxWidth. `measure` maps a string to its width
 * in the caller's units (canvas measureText in the worker, a stub in tests).
 */
export function wrapText(text: string, maxWidth: number, measure: (s: string) => number): string[] {
	const words = text.split(/\s+/).filter(Boolean);
	const lines: string[] = [];
	let line = '';
	for (const word of words) {
		const trial = line ? `${line} ${word}` : word;
		if (measure(trial) <= maxWidth || !line) {
			line = trial;
		} else {
			lines.push(line);
			line = word;
		}
	}
	if (line) lines.push(line);
	return lines;
}

/**
 * Compute the card layout. Pure geometry: no canvas needed, fully
 * unit-testable. Face rows are omitted for the mouth-only card (SPEC-054).
 */
export function layoutCard(opts: {
	mouthOnly: boolean;
	shade: { name: string; accuracy: string } | null;
	date: string;
}): CardLayout {
	const { mouthOnly, shade, date } = opts;
	const images: CardImageSlot[] = [];
	const faceY = 300;
	const mouthY = mouthOnly ? faceY : faceY + IMG_H + 120;
	const cap = (kind: 'face' | 'mouth', column: 'before' | 'after'): string =>
		`${column === 'before' ? dentistCard.before : dentistCard.after} · ${kind === 'face' ? dentistCard.fullFace : dentistCard.closeUp}`;

	if (!mouthOnly) {
		images.push(
			{
				x: MARGIN,
				y: faceY,
				w: COL_W,
				h: IMG_H,
				caption: cap('face', 'before'),
				kind: 'face',
				column: 'before'
			},
			{
				x: MARGIN + COL_W + GAP,
				y: faceY,
				w: COL_W,
				h: IMG_H,
				caption: cap('face', 'after'),
				kind: 'face',
				column: 'after'
			}
		);
	}
	images.push(
		{
			x: MARGIN,
			y: mouthY,
			w: COL_W,
			h: IMG_H,
			caption: cap('mouth', 'before'),
			kind: 'mouth',
			column: 'before'
		},
		{
			x: MARGIN + COL_W + GAP,
			y: mouthY,
			w: COL_W,
			h: IMG_H,
			caption: cap('mouth', 'after'),
			kind: 'mouth',
			column: 'after'
		}
	);

	const settingsY = mouthY + IMG_H + 130;
	const shadeY = settingsY + 3 * 72 + 60;
	const disclaimerY = shade ? shadeY + 110 : settingsY + 3 * 72 + 60;

	return {
		width: CARD_W,
		height: CARD_H,
		brand: { x: MARGIN, y: 150, text: dentistCard.brandLine },
		date: { x: CARD_W - MARGIN, y: 150, text: date },
		images,
		settingsHeading: { x: MARGIN, y: settingsY },
		settings: { x: MARGIN, y: settingsY + 72, lineHeight: 72 },
		shade: shade ? { x: MARGIN, y: shadeY } : null,
		disclaimer: { x: MARGIN, y: disclaimerY, maxWidth: CARD_W - MARGIN * 2 },
		mouthOnly
	};
}

/** Images the card is composed from (all sRGB). */
export interface CardAssets {
	faceBefore: ImageData | null;
	faceAfter: ImageData | null;
	mouthBefore: ImageData;
	mouthAfter: ImageData;
}

/** Draw an ImageData cover-fitting a rect (no distortion, centred crop). */
function drawCover(
	ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
	img: ImageData,
	x: number,
	y: number,
	w: number,
	h: number
): void {
	const src = new OffscreenCanvas(img.width, img.height);
	const sctx = src.getContext('2d');
	if (!sctx) throw new Error('card-canvas-unavailable');
	sctx.putImageData(img, 0, 0);
	const scale = Math.max(w / img.width, h / img.height);
	const dw = img.width * scale;
	const dh = img.height * scale;
	ctx.drawImage(src, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/**
 * Draw the card. `texts` carries the copy so the layout stays pure and the
 * caller (worker or UI) supplies the localised strings.
 */
export function drawCard(
	ctx: Ctx,
	layout: CardLayout,
	assets: CardAssets,
	texts: {
		settingsHeading: string;
		settingsLines: string[];
		shadeLine: string | null;
		disclaimer: string;
	}
): void {
	const sans = 'system-ui, -apple-system, "Segoe UI", sans-serif';
	ctx.fillStyle = '#ffffff';
	ctx.fillRect(0, 0, layout.width, layout.height);
	ctx.fillStyle = '#1a1a1a';
	ctx.textBaseline = 'alphabetic';

	// Header.
	ctx.font = `700 60px ${sans}`;
	ctx.textAlign = 'left';
	ctx.fillText(layout.brand.text, layout.brand.x, layout.brand.y);
	ctx.font = `400 42px ${sans}`;
	ctx.textAlign = 'right';
	ctx.fillStyle = '#555555';
	ctx.fillText(layout.date.text, layout.date.x, layout.date.y);
	ctx.textAlign = 'left';
	ctx.fillStyle = '#1a1a1a';

	// Images with captions.
	for (const slot of layout.images) {
		ctx.font = `600 44px ${sans}`;
		ctx.fillStyle = '#333333';
		ctx.fillText(slot.caption, slot.x, slot.y - 18);
		const img =
			slot.kind === 'face'
				? slot.column === 'before'
					? assets.faceBefore
					: assets.faceAfter
				: slot.column === 'before'
					? assets.mouthBefore
					: assets.mouthAfter;
		if (!img) throw new Error('card-asset-missing');
		drawCover(ctx, img, slot.x, slot.y, slot.w, slot.h);
		ctx.strokeStyle = '#cccccc';
		ctx.lineWidth = 2;
		ctx.strokeRect(slot.x, slot.y, slot.w, slot.h);
	}

	// Settings.
	ctx.fillStyle = '#1a1a1a';
	ctx.font = `700 52px ${sans}`;
	ctx.fillText(texts.settingsHeading, layout.settingsHeading.x, layout.settingsHeading.y);
	ctx.font = `400 50px ${sans}`;
	texts.settingsLines.forEach((line, i) => {
		ctx.fillText(line, layout.settings.x, layout.settings.y + i * layout.settings.lineHeight);
	});

	// Shade (only when a shade library is active, SPEC-051).
	if (texts.shadeLine && layout.shade) {
		ctx.font = `400 50px ${sans}`;
		ctx.fillText(texts.shadeLine, layout.shade.x, layout.shade.y);
	}

	// Disclaimer: the SPEC-101 statement, repeated on every card.
	ctx.font = `400 40px ${sans}`;
	ctx.fillStyle = '#444444';
	const lines = wrapText(
		texts.disclaimer,
		layout.disclaimer.maxWidth,
		(s) => ctx.measureText(s).width
	);
	lines.forEach((line, i) => {
		ctx.fillText(line, layout.disclaimer.x, layout.disclaimer.y + i * 56);
	});
}

/** The shade line for the card, or null when no shade library is active. */
export function shadeLine(shade: { name: string; accuracy: string } | null): string | null {
	if (!shade) return null;
	return `${dentistCard.shadeHeading}: ${shade.name} (${shade.accuracy}; ${dentistCard.shadeAccuracyNote})`;
}

/** Short date string for the card header. */
export function cardDate(d: Date = new Date()): string {
	return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}
