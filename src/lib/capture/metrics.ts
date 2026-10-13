/**
 * Detector-free frame metrics (WP-11).
 *
 * Samples a small video frame and measures brightness, harsh highlights
 * and sharpness without any detector, so live guidance always has the
 * cheap conditions even when the face detector weights are unavailable.
 * SPEC-004: brightness and sharpness are two of the five live conditions.
 *
 * Thresholds are calibrated for the sample size below on synthetic faces
 * (see scripts/calibrate-capture.ts); they are capture-only and do not
 * reuse the analysis-scale gates from src/lib/config/imaging.ts.
 */

/** Width of the sampled frame; height follows the video aspect ratio. */
export const SAMPLE_WIDTH = 160;

export interface CheapMetrics {
	/** Median luma 0..255 of the sampled frame. */
	medianLuma: number;
	/** Fraction of sampled pixels at 255 in any channel. */
	saturatedFraction: number;
	/** Variance of the Laplacian of luma (sharpness). */
	laplacian: number;
	/** Mean absolute luma difference vs the previous sample, 0..255. */
	motion: number;
}

export interface CaptureThresholds {
	darkLuma: number;
	brightSaturated: number;
	blurLaplacian: number;
	motionLimit: number;
}

/**
 * Capture-scale thresholds. Calibrated 2026-10-13 on a synthetic face at
 * 160 px (scripts/calibrate-capture.ts): clean -> luma 84, saturated 4.6%,
 * laplacian 1176; gaussian sigma 1/2/3 -> laplacian 217/41/13; darkened ->
 * luma 2.1. Floors sit between the clean and degraded readings.
 */
export const CAPTURE_THRESHOLDS: CaptureThresholds = {
	darkLuma: 45,
	brightSaturated: 0.08,
	blurLaplacian: 60,
	motionLimit: 12
};

function lumaAt(r: number, g: number, b: number): number {
	return 0.299 * r + 0.587 * g + 0.114 * b;
}

function percentile(sorted: number[], q: number): number {
	if (sorted.length === 0) return 0;
	const idx = Math.min(sorted.length - 1, Math.floor((q / 100) * sorted.length));
	return sorted[idx] as number;
}

/**
 * Pure: compute cheap metrics from one sampled frame plus the previous
 * frame's luma plane (null for the first sample). Used by the live
 * guidance loop and unit-tested on synthetic pixel data.
 */
export function sampleMetrics(image: ImageData, previousLuma: Float32Array | null): CheapMetrics {
	const { data, width, height } = image;
	const n = width * height;
	const luma = new Float32Array(n);
	const lumas: number[] = new Array<number>(n);
	let saturated = 0;
	for (let i = 0; i < n; i++) {
		const r = data[i * 4] as number;
		const g = data[i * 4 + 1] as number;
		const b = data[i * 4 + 2] as number;
		if (r === 255 || g === 255 || b === 255) saturated++;
		const y = lumaAt(r, g, b);
		luma[i] = y;
		lumas[i] = y;
	}
	lumas.sort((a, b) => a - b);
	const medianLuma = percentile(lumas, 50);

	let sum = 0;
	let sq = 0;
	let count = 0;
	for (let y = 1; y < height - 1; y++) {
		for (let x = 1; x < width - 1; x++) {
			const i = y * width + x;
			const lap =
				4 * (luma[i] as number) -
				(luma[i - 1] as number) -
				(luma[i + 1] as number) -
				(luma[i - width] as number) -
				(luma[i + width] as number);
			sum += lap;
			sq += lap * lap;
			count++;
		}
	}
	const laplacian = count > 0 ? sq / count - (sum / count) * (sum / count) : 0;

	let motion = 0;
	if (previousLuma && previousLuma.length === n) {
		let acc = 0;
		for (let i = 0; i < n; i++) acc += Math.abs((luma[i] as number) - (previousLuma[i] as number));
		motion = acc / n;
	}

	return {
		medianLuma,
		saturatedFraction: n ? saturated / n : 0,
		laplacian,
		motion
	};
}

/** Map cheap metrics onto the FrameObservation flags (SPEC-004). */
export function metricsToFlags(metrics: CheapMetrics): {
	dark: boolean;
	bright: boolean;
	blurry: boolean;
} {
	return {
		dark: metrics.medianLuma < CAPTURE_THRESHOLDS.darkLuma,
		bright: metrics.saturatedFraction > CAPTURE_THRESHOLDS.brightSaturated,
		blurry:
			metrics.laplacian < CAPTURE_THRESHOLDS.blurLaplacian ||
			metrics.motion > CAPTURE_THRESHOLDS.motionLimit
	};
}
