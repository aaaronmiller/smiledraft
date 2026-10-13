/**
 * WP-11 frame-metric tests on synthetic pixel data. Every test names its
 * SPEC clause. SPEC-004: brightness and sharpness are live capture
 * conditions.
 */
import { describe, expect, test } from 'vitest';
import { CAPTURE_THRESHOLDS, metricsToFlags, sampleMetrics } from '$lib/capture/metrics';

function imageData(
	width: number,
	height: number,
	fill: (x: number, y: number) => [number, number, number]
): ImageData {
	const data = new Uint8ClampedArray(width * height * 4);
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			const [r, g, b] = fill(x, y);
			const i = (y * width + x) * 4;
			data[i] = r;
			data[i + 1] = g;
			data[i + 2] = b;
			data[i + 3] = 255;
		}
	}
	return { data, width, height } as ImageData;
}

describe('SPEC-004 frame metrics', () => {
	test('SPEC-004 a flat mid-grey frame is dark-free but blurry', () => {
		const m = sampleMetrics(
			imageData(32, 32, () => [128, 128, 128]),
			null
		);
		expect(m.medianLuma).toBeCloseTo(128, 0);
		expect(m.saturatedFraction).toBe(0);
		expect(m.laplacian).toBe(0);
		const flags = metricsToFlags(m);
		expect(flags.dark).toBe(false);
		expect(flags.blurry).toBe(true);
	});

	test('SPEC-004 a checkerboard frame is sharp and well lit', () => {
		const m = sampleMetrics(
			imageData(32, 32, (x, y) => ((x + y) % 2 === 0 ? [200, 200, 200] : [60, 60, 60])),
			null
		);
		const flags = metricsToFlags(m);
		expect(flags.dark).toBe(false);
		expect(flags.bright).toBe(false);
		expect(flags.blurry).toBe(false);
	});

	test('SPEC-004 a near-black frame flags dark', () => {
		const m = sampleMetrics(
			imageData(32, 32, () => [10, 10, 12]),
			null
		);
		expect(m.medianLuma).toBeLessThan(CAPTURE_THRESHOLDS.darkLuma);
		expect(metricsToFlags(m).dark).toBe(true);
	});

	test('SPEC-004 a blown-out frame flags bright', () => {
		const m = sampleMetrics(
			imageData(32, 32, () => [255, 240, 230]),
			null
		);
		expect(m.saturatedFraction).toBeGreaterThan(CAPTURE_THRESHOLDS.brightSaturated);
		expect(metricsToFlags(m).bright).toBe(true);
	});

	test('SPEC-004 heavy motion between frames flags blurry', () => {
		const first = imageData(32, 32, (x) => [x * 8, x * 8, x * 8]);
		const second = imageData(32, 32, (x) => [(31 - x) * 8, (31 - x) * 8, (31 - x) * 8]);
		const m1 = sampleMetrics(first, null);
		const prev = new Float32Array(32 * 32);
		for (let i = 0; i < prev.length; i++) {
			prev[i] =
				0.299 * first.data[i * 4]! +
				0.587 * first.data[i * 4 + 1]! +
				0.114 * first.data[i * 4 + 2]!;
		}
		const m2 = sampleMetrics(second, prev);
		expect(m2.motion).toBeGreaterThan(CAPTURE_THRESHOLDS.motionLimit);
		expect(metricsToFlags(m2).blurry).toBe(true);
		expect(m1.motion).toBe(0);
	});
});
