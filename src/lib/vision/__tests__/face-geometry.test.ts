/**
 * SPEC-010: face geometry extraction from normalized landmarks.
 * Pure functions, no model needed.
 */
// @vitest-environment happy-dom
import { expect, test } from 'vitest';
import { eulerFromMatrix, extractGeometry, fitLine, yawFromLandmarks } from '$lib/vision/face';
import { polygonArea } from '$lib/vision/lab';
import { INNER_LIP } from '$lib/vision/landmarks';
import { identityMatrix, makeFace } from './helpers';

test('SPEC-010 mouth width, centre and roll come from the mouth corners', () => {
	const face = makeFace({ cx: 0.5, cy: 0.55, mouthW: 0.2 });
	const g = extractGeometry(face, 1000, 800);
	expect(g.mouthW).toBeCloseTo(200, 6);
	expect(g.mouthCx).toBeCloseTo(500, 6);
	expect(g.mouthCy).toBeCloseTo(440, 6);
	expect(g.roll).toBeCloseTo(0, 9);
});

test('SPEC-010 roll follows a tilted mouth', () => {
	const face = makeFace();
	// Tilt: raise the right corner, lower the left corner.
	face.landmarks[78] = { x: 0.4, y: 0.53, z: 0 };
	face.landmarks[308] = { x: 0.6, y: 0.57, z: 0 };
	const g = extractGeometry(face, 1000, 1000);
	expect(g.roll).toBeCloseTo(Math.atan2(40, 200), 6);
});

test('SPEC-010 inner lip ring area is the mouth opening size', () => {
	const face = makeFace({ mouthW: 0.2, mouthH: 0.06 });
	const g = extractGeometry(face, 1000, 1000);
	// 20-gon inscribed in the 100x30 ellipse: (20/2)*a*b*sin(2*pi/20).
	const expected = 10 * 100 * 30 * Math.sin(Math.PI / 10);
	expect(g.innerArea).toBeGreaterThan(expected * 0.99);
	expect(g.innerArea).toBeLessThan(expected * 1.01);
	// The ring is used as a constraint with a tolerance band, never the
	// final edge: area must be well above the MOUTH_CLOSED bar (0.04 W^2).
	expect(g.innerArea).toBeGreaterThan(0.04 * g.mouthW * g.mouthW);
});

test('SPEC-010 polygonArea matches the shoelace formula', () => {
	const square = [
		{ x: 0, y: 0 },
		{ x: 10, y: 0 },
		{ x: 10, y: 10 },
		{ x: 0, y: 10 }
	];
	expect(polygonArea(square)).toBe(100);
});

test('SPEC-010 facial midline fits a vertical line through 168/1/152', () => {
	const midline = fitLine([
		{ x: 5, y: 0 },
		{ x: 5, y: 10 },
		{ x: 5, y: 20 }
	]);
	// Line x = 5: a ~= 1, b ~= 0, c ~= -5 (normalized).
	expect(Math.abs(midline.a)).toBeCloseTo(1, 6);
	expect(Math.abs(midline.b)).toBeCloseTo(0, 6);
	expect(midline.a * 5 + midline.b * 7 + midline.c).toBeCloseTo(0, 6);
});

test('SPEC-010 eulerFromMatrix returns zero yaw/pitch for identity', () => {
	const { yaw, pitch } = eulerFromMatrix(identityMatrix());
	expect(yaw).toBeCloseTo(0, 9);
	expect(pitch).toBeCloseTo(0, 9);
});

test('SPEC-010 landmark fallback estimates yaw from the nose offset', () => {
	const face = makeFace();
	const g = extractGeometry({ ...face, matrix: null }, 1000, 1000);
	// Nose tip on the midline: near-zero yaw.
	expect(Math.abs(g.yawDeg)).toBeLessThan(5);
	// Push the nose tip sideways: yaw grows.
	const turned = makeFace();
	turned.landmarks[1] = { x: 0.56, y: 0.45, z: 0 };
	const g2 = extractGeometry({ ...turned, matrix: null }, 1000, 1000);
	expect(g2.yawDeg).toBeGreaterThan(g.yawDeg);
	expect(yawFromLandmarks(g2.landmarks)).toBeCloseTo(g2.yawDeg, 9);
});

test('SPEC-010 dental midline comes from landmarks 13 and 14', () => {
	const face = makeFace({ cx: 0.5, cy: 0.55, mouthH: 0.06 });
	const g = extractGeometry(face, 1000, 1000);
	expect(g.dentalMidX).toBeCloseTo(500, 3);
	expect(INNER_LIP.length).toBe(20);
});
