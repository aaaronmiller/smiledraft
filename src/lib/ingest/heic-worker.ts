/**
 * HEIC decode worker (SPEC-001, imaging-pipeline.md section 1).
 *
 * Browsers other than Safari cannot decode HEIC natively, so conversion runs
 * here, off the UI thread, via the `heic-to` library (libheif compiled to
 * JavaScript; it decodes in its own internal worker and hands back pixels).
 * The worker returns an ImageBitmap, transferred to the main thread.
 *
 * Protocol: { id, buffer: ArrayBuffer, mime } -> { id, ok, bitmap? , error? }
 */

import { heicTo } from 'heic-to';

interface ConvertRequest {
	id: string;
	buffer: ArrayBuffer;
	mime: string;
}

interface ConvertResponse {
	id: string;
	ok: boolean;
	bitmap?: ImageBitmap;
	error?: string;
}

self.onmessage = async (event: MessageEvent<ConvertRequest>): Promise<void> => {
	const { id, buffer, mime } = event.data;
	try {
		const blob = new Blob([buffer], { type: mime || 'image/heic' });
		const bitmap = await heicTo({ blob, type: 'bitmap' });
		const response: ConvertResponse = { id, ok: true, bitmap };
		self.postMessage(response, { transfer: [bitmap] });
	} catch (error) {
		const response: ConvertResponse = {
			id,
			ok: false,
			error: error instanceof Error ? error.message : String(error)
		};
		self.postMessage(response);
	}
};
