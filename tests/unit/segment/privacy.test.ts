/**
 * SPEC-220: no image data leaves the device in core paths.
 * The weights file is fetched from the same origin only; the URL builder
 * cannot produce an off-device URL.
 */
import { describe, expect, test } from 'vitest';
import { assertSameOriginModelUrl, resolveModelUrl } from '../../../src/lib/segment/session.js';

describe('SPEC-220 weights stay on device', () => {
	test('SPEC-220 the weights URL is a same-origin relative path', () => {
		const url = resolveModelUrl();
		expect(url.startsWith('/')).toBe(true);
		expect(url).toBe('/models/easyportrait-fpn-fp-512.onnx');
		assertSameOriginModelUrl(url); // must not throw
	});

	test('SPEC-220 absolute URLs are refused', () => {
		expect(() => assertSameOriginModelUrl('https://example.com/model.onnx')).toThrow();
		expect(() => assertSameOriginModelUrl('//example.com/model.onnx')).toThrow();
	});

	test('SPEC-220 path traversal is refused', () => {
		expect(() => assertSameOriginModelUrl('/models/../secret.onnx')).toThrow();
		expect(() => assertSameOriginModelUrl('/models/..\\secret.onnx')).toThrow();
	});

	test('SPEC-220 off-path URLs are refused', () => {
		expect(() => assertSameOriginModelUrl('/other/model.onnx')).toThrow();
		expect(() => assertSameOriginModelUrl('models/easyportrait-fpn-fp-512.onnx')).toThrow();
	});
});
