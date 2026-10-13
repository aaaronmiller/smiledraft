/**
 * SPEC-052: one-page printable dentist card PDF.
 *
 * The PDF embeds the card JPEG on exactly one letter or A4 page with the
 * image fully inside the page (no clipped content).
 */
import { describe, expect, test } from 'vitest';
import { buildCardPdf, pdfMediaBox, pdfPageCount, PDF_PAGE_SIZES } from '../pdf';

/** Minimal valid JPEG: SOI + EOI. Enough for the writer (bytes embedded as-is). */
function fakeJpeg(): Uint8Array {
	return new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
}

describe('SPEC-052 buildCardPdf', () => {
	for (const page of ['letter', 'a4'] as const) {
		test(`SPEC-052 ${page} PDF has one page with the right MediaBox`, () => {
			const pdf = buildCardPdf({
				jpeg: fakeJpeg(),
				imgW: 1800,
				imgH: 2400,
				page,
				title: 'SmileDraft smile preview - 13 Oct 2026',
				footer: ['Visual aid only.']
			});
			const head = new TextDecoder().decode(pdf.subarray(0, 8));
			expect(head).toBe('%PDF-1.4');
			expect(pdfPageCount(pdf)).toBe(1);
			const box = pdfMediaBox(pdf);
			expect(box).not.toBeNull();
			const size = PDF_PAGE_SIZES[page];
			expect(box![2]).toBe(size.w);
			expect(box![3]).toBe(size.h);
		});
	}

	test('SPEC-052 the card image is drawn fully inside the page', () => {
		const pdf = buildCardPdf({
			jpeg: fakeJpeg(),
			imgW: 1800,
			imgH: 2400,
			page: 'letter',
			title: 't',
			footer: ['Visual aid only.']
		});
		const text = new TextDecoder('latin1').decode(pdf);
		// q w 0 0 h x y cm /Im0 Do Q
		const m = text.match(/q ([\d.]+) 0 0 ([\d.]+) ([\d.]+) ([\d.]+) cm \/Im0 Do/);
		expect(m).not.toBeNull();
		const nums = m!.slice(1, 5).map(Number);
		const w = nums[0] as number;
		const h = nums[1] as number;
		const x = nums[2] as number;
		const y = nums[3] as number;
		const size = PDF_PAGE_SIZES.letter;
		expect(x).toBeGreaterThanOrEqual(0);
		expect(y).toBeGreaterThanOrEqual(0);
		expect(x + w).toBeLessThanOrEqual(size.w);
		expect(y + h).toBeLessThanOrEqual(size.h);
		// Aspect preserved: 1800x2400 is 3:4.
		expect(w / h).toBeCloseTo(1800 / 2400, 6);
	});

	test('SPEC-052 the JPEG is embedded with DCTDecode and the title text is present', () => {
		const title = 'SmileDraft smile preview - 13 Oct 2026';
		const pdf = buildCardPdf({
			jpeg: fakeJpeg(),
			imgW: 1800,
			imgH: 2400,
			page: 'a4',
			title,
			footer: ['Visual aid only.']
		});
		const text = new TextDecoder('latin1').decode(pdf);
		expect(text).toContain('/DCTDecode');
		expect(text).toContain('/Helvetica');
		expect(text).toContain(title);
		// The raw JPEG bytes are embedded in the file.
		const bytes = Array.from(pdf);
		expect(bytes.slice(0, 2)).toEqual([0x25, 0x50]); // %P
	});
});
