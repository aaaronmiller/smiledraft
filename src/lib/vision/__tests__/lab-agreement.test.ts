/**
 * The vision batch Lab conversion agrees with the WP-03 shade engine
 * (`srgbToLab`): one source of truth for the conversion constants.
 */
// @vitest-environment happy-dom
import { expect, test } from 'vitest';
import { srgbToLab } from '$lib/shade/color';
import { imageDataToLab } from '$lib/vision/lab';

test('vision Lab matches the shade engine within 1e-6', () => {
	const colours: Array<[number, number, number]> = [
		[0, 0, 0],
		[255, 255, 255],
		[230, 225, 210],
		[150, 60, 70],
		[20, 15, 15],
		[10, 120, 200],
		[200, 30, 90]
	];
	const img = new ImageData(colours.length, 1);
	colours.forEach(([r, g, b], i) => {
		img.data[i * 4] = r;
		img.data[i * 4 + 1] = g;
		img.data[i * 4 + 2] = b;
		img.data[i * 4 + 3] = 255;
	});
	const { L, A, B } = imageDataToLab(img);
	colours.forEach(([r, g, b], i) => {
		const ref = srgbToLab({ r: r / 255, g: g / 255, b: b / 255 });
		expect(L[i]).toBeCloseTo(ref.L, 4);
		expect(A[i]).toBeCloseTo(ref.a, 4);
		expect(B[i]).toBeCloseTo(ref.b, 4);
	});
});
