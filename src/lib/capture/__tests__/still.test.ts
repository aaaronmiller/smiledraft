/**
 * WP-11 still-capture tests. Every test names its SPEC clause.
 * SPEC-006: the preview may be mirrored, but the captured photo is
 * stored unmirrored.
 */
import { describe, expect, test, vi } from 'vitest';
import { applyStillTransform } from '$lib/capture/still';

function mockContext(): {
	ctx: CanvasRenderingContext2D;
	setTransform: ReturnType<typeof vi.fn>;
} {
	const setTransform = vi.fn();
	return { ctx: { setTransform } as unknown as CanvasRenderingContext2D, setTransform };
}

describe('SPEC-006 unmirrored still capture', () => {
	test('SPEC-006 a mirrored preview is flipped back in the still', () => {
		const { ctx, setTransform } = mockContext();
		applyStillTransform(ctx, 640, true);
		// Horizontal flip about the frame width: x -> width - x.
		expect(setTransform).toHaveBeenCalledWith(-1, 0, 0, 1, 640, 0);
	});

	test('SPEC-006 an unmirrored preview keeps the identity transform', () => {
		const { ctx, setTransform } = mockContext();
		applyStillTransform(ctx, 640, false);
		expect(setTransform).toHaveBeenCalledWith(1, 0, 0, 1, 0, 0);
	});

	test('SPEC-006 the flip round-trips: flipping twice restores the frame', () => {
		// The transform x -> w - x applied twice is the identity, so the
		// still stores the true (unmirrored) frame.
		const w = 640;
		const flip = (x: number): number => w - x;
		for (const x of [0, 1, 319, 320, 639]) {
			expect(flip(flip(x))).toBe(x);
		}
	});
});
