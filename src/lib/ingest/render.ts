/**
 * Draw an ImageBitmap into a canvas element, sizing the canvas to the
 * bitmap first. Kept in a .ts module (not a Svelte component) because the
 * repo's eslint type-aware rules do not resolve DOM lib types inside
 * .svelte script blocks.
 */
export function drawBitmapToCanvas(canvas: HTMLCanvasElement, bitmap: ImageBitmap): void {
	canvas.width = bitmap.width;
	canvas.height = bitmap.height;
	const ctx = canvas.getContext('2d');
	if (!ctx) throw new Error('2d canvas unavailable');
	ctx.drawImage(bitmap, 0, 0);
}
