/**
 * Export worker (WP-10).
 *
 * Runs the full-resolution export off the UI thread: builds render inputs
 * from the upright bitmap at original resolution, renders the adjusted ROI
 * with the WP-07 WebGL2 renderer, composites it back over the full photo in
 * tiles, and encodes JPEG (quality 0.92) or PNG. Also composes the dentist
 * card image and the one-page printable PDF.
 *
 * The worker makes no network requests: every import is a local module and
 * all data arrives in the job message (SPEC-220). Re-encoded canvas output
 * carries no EXIF, so location and device metadata cannot leak (SPEC-050).
 *
 * SPEC-050, SPEC-051, SPEC-052, SPEC-054, SPEC-101.
 */

/// <reference lib="webworker" />

import { prepareRenderInputsCore, type PrepareCore } from '$lib/render/prepare';
import { Renderer, RendererUnsupportedError } from '$lib/render/renderer';
import { computeTiles, shiftAffineForTile } from './composite';
import { CARD_H, CARD_W, describeSettings, drawCard, layoutCard, shadeLine } from './card';
import { buildCardPdf } from './pdf';
import { dentistCard } from '$lib/copy/strings';
import type {
	ExportFormat,
	ExportParams,
	ExportRequest,
	ExportResult,
	ExportSegment,
	ExportVision
} from './types';
import { COMPOSITE_TILE_PX, JPEG_QUALITY } from './types';

/** Cached render of the last photo job, for the card job. */
interface RenderCache {
	photoId: string;
	params: ExportParams;
	faceBefore: ImageData;
	faceAfter: ImageData;
	mouthBefore: ImageData;
	mouthAfter: ImageData;
}

let renderCache: RenderCache | null = null;

function postResult(result: ExportResult): void {
	postMessage(result);
}

function fail(jobId: number, error: string): void {
	postResult({ ok: false, jobId, error });
}

/** Downscale an ImageData to at most maxW wide (for the card cache). */
function downscaleForCache(img: ImageData, maxW: number): ImageData {
	if (img.width <= maxW) return img;
	const scale = maxW / img.width;
	const w = Math.round(img.width * scale);
	const h = Math.round(img.height * scale);
	const src = new OffscreenCanvas(img.width, img.height);
	const sctx = src.getContext('2d');
	if (!sctx) throw new Error('export-canvas-unavailable');
	sctx.putImageData(img, 0, 0);
	const dst = new OffscreenCanvas(w, h);
	const dctx = dst.getContext('2d');
	if (!dctx) throw new Error('export-canvas-unavailable');
	dctx.drawImage(src, 0, 0, w, h);
	return dctx.getImageData(0, 0, w, h);
}

function imageDataFromBitmap(bitmap: ImageBitmap): ImageData {
	const c = new OffscreenCanvas(bitmap.width, bitmap.height);
	const ctx = c.getContext('2d');
	if (!ctx) throw new Error('export-canvas-unavailable');
	ctx.drawImage(bitmap, 0, 0);
	return ctx.getImageData(0, 0, c.width, c.height);
}

function buildCore(
	upright: ImageBitmap,
	vision: ExportVision,
	segment: ExportSegment,
	mouthPx: number
): PrepareCore {
	return {
		bitmap: upright,
		mouthPx,
		analysisW: vision.analysisW,
		analysisH: vision.analysisH,
		roiW: vision.roiW,
		roiH: vision.roiH,
		roiTransform: vision.roiTransform,
		mOpen: vision.mOpen,
		gumUpper: vision.arches.gumUpper,
		gumLower: vision.arches.gumLower,
		bite: vision.arches.bite,
		midX: vision.arches.midX,
		mouthW: vision.arches.mouthW,
		archCount: vision.arches.archCount,
		divisionsUpper: vision.divisions.upper,
		divisionsLower: vision.divisions.lower,
		gumLab: vision.stats.gumLab,
		cavityLab: vision.stats.cavityLab,
		segmentAlpha: segment.alpha,
		segmentW: segment.width,
		segmentH: segment.height
	};
}

async function encodeCanvas(canvas: OffscreenCanvas, format: ExportFormat): Promise<Blob> {
	const type = format === 'jpeg' ? 'image/jpeg' : 'image/png';
	const blob = await canvas.convertToBlob(
		format === 'jpeg' ? { type, quality: JPEG_QUALITY } : { type }
	);
	if (!blob || blob.size === 0) throw new Error('export-encode-failed');
	return blob;
}

interface PhotoArtifacts {
	canvas: OffscreenCanvas;
	width: number;
	height: number;
	downscaled: boolean;
	renderCapped: boolean;
	mouthBefore: ImageData;
	mouthAfter: ImageData;
}

/**
 * Render the photo job: ROI at export scale, tiled composite at the
 * original resolution. Retries at smaller output sizes when the device
 * runs out of memory (design.md 4.8, SPEC-007).
 */
function renderPhoto(
	upright: ImageBitmap,
	vision: ExportVision,
	segment: ExportSegment,
	params: ExportParams,
	tileSize: number
): PhotoArtifacts {
	// Export scale: mouth width in upright pixels (SPEC-050: original res).
	let mouthPx = (vision.arches.mouthW * upright.width) / vision.analysisW;

	// Texture-size guard: the ROI render must fit MAX_TEXTURE_SIZE. Probe
	// with a 1x1 context first; if the ROI would overflow, render it at the
	// largest fitting scale and upscale in the composite (design.md 4.8).
	const probe = new OffscreenCanvas(1, 1);
	const probeGl = probe.getContext('webgl2');
	let renderCapped = false;
	if (probeGl) {
		const maxTex = probeGl.getParameter(probeGl.MAX_TEXTURE_SIZE) as number;
		const roiSize = Math.round(vision.roiW * (mouthPx / vision.arches.mouthW));
		if (roiSize > maxTex) {
			mouthPx *= maxTex / roiSize;
			renderCapped = true;
		}
	}

	const { inputs, toSource, size } = prepareRenderInputsCore(
		buildCore(upright, vision, segment, mouthPx)
	);

	const glCanvas = new OffscreenCanvas(size, size);
	const renderer = new Renderer(glCanvas);
	let rendered;
	try {
		renderer.setInputs(inputs);
		rendered = renderer.render(params).image;
	} finally {
		renderer.dispose();
	}

	const roiCanvas = new OffscreenCanvas(rendered.width, rendered.height);
	const roiCtx = roiCanvas.getContext('2d');
	if (!roiCtx) throw new Error('export-canvas-unavailable');
	roiCtx.putImageData(rendered, 0, 0);

	// Tiled composite at the original resolution, retrying smaller when
	// the output canvas cannot be allocated (design.md 4.8, SPEC-007).
	const scales = [1, 0.75, 0.5, 0.25];
	let lastError: unknown = null;
	for (const f of scales) {
		try {
			const outW = Math.max(1, Math.round(upright.width * f));
			const outH = Math.max(1, Math.round(upright.height * f));
			const out = new OffscreenCanvas(outW, outH);
			const octx = out.getContext('2d');
			if (!octx) throw new Error('export-canvas-unavailable');
			// Probe the allocation before the tile loop.
			octx.fillRect(0, 0, 1, 1);

			const tiles = computeTiles(outW, outH, tileSize);
			// ROI -> output affine: scale the ROI -> upright affine by f.
			const [a, b, c, d, e, ff] = toSource;
			const toOutput = [a * f, b * f, c * f, d * f, e * f, ff * f] as const;
			for (const t of tiles) {
				const tile = new OffscreenCanvas(t.w, t.h);
				const tctx = tile.getContext('2d');
				if (!tctx) throw new Error('export-canvas-unavailable');
				// Upright tile (tile coords are output coords; /f for upright).
				tctx.drawImage(upright, t.x / f, t.y / f, t.w / f, t.h / f, 0, 0, t.w, t.h);
				// Rendered ROI over it with the tile-shifted affine.
				const shifted = shiftAffineForTile(
					[toOutput[0], toOutput[1], toOutput[2], toOutput[3], toOutput[4], toOutput[5]],
					t.x,
					t.y
				);
				tctx.setTransform(shifted[0], shifted[1], shifted[2], shifted[3], shifted[4], shifted[5]);
				tctx.drawImage(roiCanvas, 0, 0);
				tctx.setTransform(1, 0, 0, 1, 0, 0);
				octx.drawImage(tile, t.x, t.y);
			}
			return {
				canvas: out,
				width: outW,
				height: outH,
				downscaled: f < 1,
				renderCapped,
				mouthBefore: inputs.source,
				mouthAfter: rendered
			};
		} catch (e) {
			lastError = e;
		}
	}
	throw lastError instanceof Error ? lastError : new Error('export-composite-failed');
}

async function handlePhoto(req: Extract<ExportRequest, { kind: 'photo' }>): Promise<void> {
	try {
		const tileSize = req.tileSize ?? COMPOSITE_TILE_PX;
		const art = renderPhoto(req.upright, req.vision, req.segment, req.params, tileSize);
		const blob = await encodeCanvas(art.canvas, req.format);
		// Cache downscaled faces + mouths for the card job.
		const artCtx = art.canvas.getContext('2d');
		if (!artCtx) throw new Error('export-canvas-unavailable');
		const faceBefore = downscaleForCache(imageDataFromBitmap(req.upright), 900);
		const faceAfter = downscaleForCache(artCtx.getImageData(0, 0, art.width, art.height), 900);
		renderCache = {
			photoId: req.photoId,
			params: req.params,
			faceBefore,
			faceAfter,
			mouthBefore: art.mouthBefore,
			mouthAfter: art.mouthAfter
		};
		postResult({
			ok: true,
			jobId: req.jobId,
			blob,
			width: art.width,
			height: art.height,
			downscaled: art.downscaled,
			renderCapped: art.renderCapped
		});
	} catch (e) {
		if (e instanceof RendererUnsupportedError) fail(req.jobId, 'render-unsupported');
		else fail(req.jobId, e instanceof Error ? e.message : 'export-failed');
	} finally {
		req.upright.close();
	}
}

async function handleCard(req: Extract<ExportRequest, { kind: 'card' }>): Promise<void> {
	try {
		const cached = renderCache;
		if (!cached || cached.photoId !== req.photoId) {
			fail(req.jobId, 'card-no-render');
			return;
		}
		const layout = layoutCard({ mouthOnly: req.mouthOnly, shade: req.shade, date: req.date });
		const canvas = new OffscreenCanvas(CARD_W, CARD_H);
		const ctx = canvas.getContext('2d');
		if (!ctx) throw new Error('export-canvas-unavailable');
		drawCard(
			ctx,
			layout,
			{
				faceBefore: req.mouthOnly ? null : cached.faceBefore,
				faceAfter: req.mouthOnly ? null : cached.faceAfter,
				mouthBefore: cached.mouthBefore,
				mouthAfter: cached.mouthAfter
			},
			{
				settingsHeading: dentistCard.settingsHeading,
				settingsLines: describeSettings(cached.params),
				shadeLine: shadeLine(req.shade),
				disclaimer: dentistCard.disclaimer
			}
		);

		if (req.pdfPage) {
			// The printable document embeds the card as JPEG (SPEC-052).
			const jpeg = await encodeCanvas(canvas, 'jpeg');
			const jpegBytes = new Uint8Array(await jpeg.arrayBuffer());
			const footer = wrapFooter(dentistCard.disclaimer, 95);
			const pdf = buildCardPdf({
				jpeg: jpegBytes,
				imgW: CARD_W,
				imgH: CARD_H,
				page: req.pdfPage,
				title: `${dentistCard.brandLine} - ${req.date}`,
				footer
			});
			postResult({
				ok: true,
				jobId: req.jobId,
				blob: new Blob([pdf.buffer as ArrayBuffer], { type: 'application/pdf' }),
				width: CARD_W,
				height: CARD_H,
				downscaled: false,
				renderCapped: false
			});
			return;
		}

		const blob = await encodeCanvas(canvas, req.format);
		postResult({
			ok: true,
			jobId: req.jobId,
			blob,
			width: CARD_W,
			height: CARD_H,
			downscaled: false,
			renderCapped: false
		});
	} catch (e) {
		fail(req.jobId, e instanceof Error ? e.message : 'export-failed');
	}
}

/** Greedy word-wrap for the PDF footer (10pt Helvetica). */
function wrapFooter(text: string, maxChars: number): string[] {
	const words = text.split(/\s+/);
	const lines: string[] = [];
	let line = '';
	for (const word of words) {
		const trial = line ? `${line} ${word}` : word;
		if (trial.length <= maxChars) line = trial;
		else {
			if (line) lines.push(line);
			line = word;
		}
	}
	if (line) lines.push(line);
	return lines;
}

onmessage = (ev: MessageEvent<ExportRequest>): void => {
	const req = ev.data;
	if (req.kind === 'photo') void handlePhoto(req);
	else if (req.kind === 'card') void handleCard(req);
	else fail((req as { jobId: number }).jobId, 'export-unknown-kind');
};
