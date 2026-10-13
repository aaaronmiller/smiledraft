/**
 * Pinned face-parsing weights (WP-06, SPEC-011).
 *
 * EasyPortrait FPN+ResNet50 (`fpn_resnet50_fp_512.onnx`) was measured in the
 * WP-00 spikes as the best single approach:
 *   - wp-00c: mean IoU 0.615 on 16 synthetic faces (seed-only 0.385, SAM 2.1
 *     tiny 0.415 on the same set)
 *   - wp-00e: mean IoU 0.546 on the extended 32-face set
 *   - ~0.9 s/image on CPU via onnxruntime
 * Teeth are class index 7 of the 8 face-parsing classes.
 *
 * The file lives in git-ignored `eval/models/` (copied to git-ignored
 * `static/models/` for serving); it is NEVER committed. The SHA-256 below is
 * the pin: session.ts refuses to run when the served file does not match.
 *
 * Swapping the weights later is a contained change: replace this card
 * (filename, sha256, class index, normalisation, input size) and the
 * preprocessing constants; the worker, fusion and matte code do not change.
 */

/** Pinned revision of the weights file. */
export const MODEL_CARD = {
	fileName: 'easyportrait-fpn-fp-512.onnx',
	sha256: 'cc5e9ce11c8e51b00b2975ba24c560b82d298d428b8c4ee4d15e9d005d567d15',
	/**
	 * Declared download size in bytes, for the SPEC-095 large-download
	 * prompt (WP-14). The worker verifies the SHA-256 pin after download;
	 * this figure only feeds the "about N MB" copy.
	 */
	byteSize: 114_000_000,
	/** Square input the weights expect. */
	inputSize: 512,
	/** Number of face-parsing classes. */
	classCount: 8,
	/** Class index of teeth. */
	teethClass: 7,
	/** Per-channel normalisation (EasyPortrait's own means, not ImageNet). */
	mean: [143.55267075, 132.96705975, 126.94924335] as const,
	std: [60.2625333, 60.32740275, 59.30988645] as const,
	/** Spike measurements this pin reproduces (relative metric, decision 0022). */
	spikeMeanIou16: 0.615,
	spikeMeanIou32: 0.546
} as const;

/** Short revision id stamped on every SegmentResult. */
export const MODEL_REVISION = 'easyportrait-fpn-fp-512@cc5e9ce1';

/**
 * Resize RGB to the square weights input with bilinear filtering, then
 * normalise per channel and lay out NCHW float32. Pure function, shared by
 * the browser worker and the Node eval harness so both measure the same
 * preprocessing.
 *
 * @param rgb row-major RGB triplets at sourceWidth x sourceHeight
 */
export function rgbToModelInput(
	rgb: Uint8ClampedArray | Uint8Array,
	sourceWidth: number,
	sourceHeight: number
): Float32Array {
	const size = MODEL_CARD.inputSize;
	const out = new Float32Array(3 * size * size);
	const mean = MODEL_CARD.mean;
	const std = MODEL_CARD.std;
	// Bilinear sample of each channel at the source position of every
	// destination texel (half-texel centred, matching the spike driver).
	for (let dy = 0; dy < size; dy++) {
		const sy = ((dy + 0.5) * sourceHeight) / size - 0.5;
		const y0 = Math.max(0, Math.floor(sy));
		const y1 = Math.min(sourceHeight - 1, y0 + 1);
		const fy = Math.min(1, Math.max(0, sy - y0));
		for (let dx = 0; dx < size; dx++) {
			const sx = ((dx + 0.5) * sourceWidth) / size - 0.5;
			const x0 = Math.max(0, Math.floor(sx));
			const x1 = Math.min(sourceWidth - 1, x0 + 1);
			const fx = Math.min(1, Math.max(0, sx - x0));
			const dst = dy * size + dx;
			for (let c = 0; c < 3; c++) {
				const meanC = mean[c] ?? 0;
				const stdC = std[c] ?? 1;
				const i00 = (y0 * sourceWidth + x0) * 3 + c;
				const i10 = (y0 * sourceWidth + x1) * 3 + c;
				const i01 = (y1 * sourceWidth + x0) * 3 + c;
				const i11 = (y1 * sourceWidth + x1) * 3 + c;
				const v =
					(rgb[i00] ?? 0) * (1 - fx) * (1 - fy) +
					(rgb[i10] ?? 0) * fx * (1 - fy) +
					(rgb[i01] ?? 0) * (1 - fx) * fy +
					(rgb[i11] ?? 0) * fx * fy;
				out[c * size * size + dst] = (v - meanC) / stdC;
			}
		}
	}
	return out;
}

/**
 * Argmax over the class dimension; teeth (class 7) become the binary outline
 * at weights resolution. Logits are [classCount, size, size] row-major.
 */
export function teethFromLogits(logits: Float32Array | number[]): Uint8Array {
	const size = MODEL_CARD.inputSize;
	const classes = MODEL_CARD.classCount;
	const teeth = MODEL_CARD.teethClass;
	if (logits.length !== classes * size * size) {
		throw new Error(
			`teethFromLogits: expected ${classes * size * size} logits, got ${logits.length}`
		);
	}
	const out = new Uint8Array(size * size);
	for (let i = 0; i < size * size; i++) {
		let best = 0;
		let bestVal = logits[i] ?? -Infinity;
		for (let c = 1; c < classes; c++) {
			const v = logits[c * size * size + i] ?? -Infinity;
			if (v > bestVal) {
				bestVal = v;
				best = c;
			}
		}
		out[i] = best === teeth ? 1 : 0;
	}
	return out;
}

/**
 * Nearest-neighbour upscale of a binary outline to analysis resolution.
 * Nearest keeps hard 0/1 edges; the soft matte (section 6) adds the
 * anti-aliased edge afterwards.
 */
export function nearestUpscale(
	mask: Uint8Array,
	sourceWidth: number,
	sourceHeight: number,
	destWidth: number,
	destHeight: number
): Uint8Array {
	if (mask.length !== sourceWidth * sourceHeight) {
		throw new Error('nearestUpscale: mask dimensions do not match');
	}
	const out = new Uint8Array(destWidth * destHeight);
	for (let y = 0; y < destHeight; y++) {
		const sy = Math.min(sourceHeight - 1, Math.floor((y * sourceHeight) / destHeight));
		for (let x = 0; x < destWidth; x++) {
			const sx = Math.min(sourceWidth - 1, Math.floor((x * sourceWidth) / destWidth));
			out[y * destWidth + x] = mask[sy * sourceWidth + sx] ?? 0;
		}
	}
	return out;
}
