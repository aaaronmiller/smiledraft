/**
 * Tiled full-resolution composite (WP-10).
 *
 * The export worker assembles the final photo by drawing the upright bitmap
 * and the rendered mouth ROI onto a full-resolution canvas tile by tile, so
 * peak memory stays bounded on large (up to 64 MP, SPEC-007) photos. This
 * module holds the pure tile math; the worker performs the canvas drawing.
 *
 * SPEC-050.
 */

import type { Affine2D } from '$lib/render/prepare';

/** One output tile in full-resolution photo coordinates. */
export interface Tile {
	x: number;
	y: number;
	w: number;
	h: number;
}

/**
 * Split a w x h output into tiles of at most tileSize px per side. Tiles
 * cover the output exactly once: no gaps, no overlaps, edges flush.
 */
export function computeTiles(w: number, h: number, tileSize: number): Tile[] {
	if (w <= 0 || h <= 0) throw new Error('tile-target-empty');
	if (tileSize <= 0) throw new Error('tile-size-invalid');
	const tiles: Tile[] = [];
	for (let y = 0; y < h; y += tileSize) {
		for (let x = 0; x < w; x += tileSize) {
			tiles.push({
				x,
				y,
				w: Math.min(tileSize, w - x),
				h: Math.min(tileSize, h - y)
			});
		}
	}
	return tiles;
}

/**
 * Shift an ROI -> photo affine so it maps ROI coordinates into a tile's
 * local coordinates. The worker sets the shifted transform on each tile's
 * 2D context before drawing the rendered ROI, which keeps the ROI placed
 * exactly where the single-pass composite would put it.
 *
 * Affine2D is [a, b, c, d, e, f] with x' = a*x + c*y + e, y' = b*x + d*y + f.
 */
export function shiftAffineForTile(t: Affine2D, tx: number, ty: number): Affine2D {
	return [t[0], t[1], t[2], t[3], t[4] - tx, t[5] - ty];
}
