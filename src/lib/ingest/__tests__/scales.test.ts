/**
 * SPEC-007: the system handles photos up to at least 48 megapixels without
 * failing, working at reduced resolution for analysis and preview while
 * keeping the original for export.
 */
import { describe, expect, test } from 'vitest';
import { IngestError } from '../errors.js';
import { ANALYSIS_EDGE, MIN_LONG_EDGE, PREVIEW_EDGE_MAX, computeWorkScales } from '../scales.js';

const VIEWPORT = 1280;
const DPR = 2;

describe('SPEC-007 working-image scales', () => {
	test('SPEC-007 a 48 megapixel photo loads with correct analysis scale', () => {
		// 8000x6000 = 48 MP, the clause floor.
		const scales = computeWorkScales(8000, 6000, VIEWPORT, DPR);
		expect(scales.megapixels).toBe(48);
		expect(scales.analysisEdge).toBe(ANALYSIS_EDGE);
		expect(scales.analysisScale).toBeCloseTo(ANALYSIS_EDGE / 8000, 10);
	});

	test('SPEC-007 workingScale is analysis long edge over original long edge', () => {
		const scales = computeWorkScales(4000, 3000, VIEWPORT, DPR);
		expect(scales.analysisScale).toBe(scales.analysisEdge / 4000);
	});

	test('SPEC-007 never upscales a small photo', () => {
		const scales = computeWorkScales(640, 480, VIEWPORT, DPR);
		expect(scales.analysisEdge).toBe(640);
		expect(scales.analysisScale).toBe(1);
	});

	test('SPEC-007 preview honours the 2048 px ceiling and the viewport', () => {
		const wide = computeWorkScales(8000, 6000, 4000, 3);
		expect(wide.previewEdge).toBe(PREVIEW_EDGE_MAX);
		const smallViewport = computeWorkScales(8000, 6000, 400, 1);
		expect(smallViewport.previewEdge).toBe(400);
	});

	test('SPEC-007 rejects photos under 480 px on the long edge', () => {
		expect(() => computeWorkScales(479, 300, VIEWPORT, DPR)).toThrowError(IngestError);
		try {
			computeWorkScales(479, 300, VIEWPORT, DPR);
		} catch (error) {
			expect((error as IngestError).code).toBe('image-too-small');
		}
		expect(() => computeWorkScales(640, 480, VIEWPORT, DPR)).not.toThrow();
	});

	test('SPEC-007 rejects photos beyond the megapixel ceiling instead of crashing', () => {
		expect(() => computeWorkScales(10000, 8000, VIEWPORT, DPR)).toThrowError(IngestError);
		try {
			computeWorkScales(10000, 8000, VIEWPORT, DPR);
		} catch (error) {
			expect((error as IngestError).code).toBe('image-too-large');
			expect((error as IngestError).spec).toBe('SPEC-007');
		}
	});

	test('SPEC-007 the minimum edge constant matches the pipeline', () => {
		expect(MIN_LONG_EDGE).toBe(480);
	});
});
