/**
 * Minimal one-page PDF writer (WP-10).
 *
 * Embeds the dentist card JPEG directly (DCTDecode, no re-encode) on a
 * single letter or A4 page with a title and the SPEC-101 disclaimer as
 * vector text. Hand-rolled so the export adds no dependency: PDF 1.4 with
 * the 14 standard fonts needs only ASCII string assembly plus a byte
 * offset table.
 *
 * SPEC-052: the page prints on one sheet with no clipped content.
 */

export type PdfPageSize = 'letter' | 'a4';

/** Page sizes in points. */
export const PDF_PAGE_SIZES: Record<PdfPageSize, { w: number; h: number }> = {
	letter: { w: 612, h: 792 },
	a4: { w: 595, h: 842 }
};

export interface PdfCardInput {
	/** Card image bytes (JPEG). Embedded as-is via DCTDecode. */
	jpeg: Uint8Array;
	/** Card image dimensions in px (for aspect-correct placement). */
	imgW: number;
	imgH: number;
	page: PdfPageSize;
	/** Title line above the image. */
	title: string;
	/** Disclaimer lines below the image (already wrapped by the caller). */
	footer: string[];
}

const MARGIN = 36;
const TITLE_SIZE = 16;
const FOOTER_SIZE = 10;

/** Escape a string for a PDF literal. */
function pdfString(s: string): string {
	return `(${s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)')})`;
}

function enc(s: string): number[] {
	const out: number[] = [];
	for (let i = 0; i < s.length; i++) out.push(s.charCodeAt(i) & 0xff);
	return out;
}

/**
 * Build the PDF bytes. Layout: title at top, card image fitted into the
 * remaining space with the margin kept on all sides (nothing clipped),
 * disclaimer lines at the bottom. Exactly one page.
 */
export function buildCardPdf(input: PdfCardInput): Uint8Array {
	const { w: pageW, h: pageH } = PDF_PAGE_SIZES[input.page];
	const imgAspect = input.imgW / input.imgH;

	const titleY = pageH - MARGIN - TITLE_SIZE;
	const footerTop = MARGIN + input.footer.length * (FOOTER_SIZE + 4);
	const imgTop = titleY - 12;
	const imgBottom = footerTop + 12;
	const availW = pageW - MARGIN * 2;
	const availH = Math.max(10, imgTop - imgBottom);
	let drawW = availW;
	let drawH = drawW / imgAspect;
	if (drawH > availH) {
		drawH = availH;
		drawW = drawH * imgAspect;
	}
	const imgX = (pageW - drawW) / 2;
	const imgY = imgBottom + (availH - drawH) / 2;

	const content: string[] = [];
	content.push(`BT /F1 ${TITLE_SIZE} Tf ${MARGIN} ${titleY} Td ${pdfString(input.title)} Tj ET`);
	content.push(
		`q ${drawW.toFixed(2)} 0 0 ${drawH.toFixed(2)} ${imgX.toFixed(2)} ${imgY.toFixed(2)} cm /Im0 Do Q`
	);
	input.footer.forEach((line, i) => {
		const y = footerTop - i * (FOOTER_SIZE + 4);
		content.push(`BT /F1 ${FOOTER_SIZE} Tf ${MARGIN} ${y.toFixed(2)} Td ${pdfString(line)} Tj ET`);
	});
	const contentStr = content.join('\n') + '\n';

	const objects: string[] = [];
	// 1: catalog
	objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
	// 2: pages
	objects.push('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');
	// 3: page
	objects.push(
		`3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] ` +
			`/Resources << /XObject << /Im0 4 0 R >> /Font << /F1 5 0 R >> >> /Contents 6 0 R >>\nendobj\n`
	);
	// 4: image XObject (binary appended separately)
	const imgDict =
		`4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${input.imgW} /Height ${input.imgH} ` +
		`/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${input.jpeg.length} >>\nstream\n`;
	// 5: font
	objects.push('5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n');
	// 6: content
	const contentBytes = enc(contentStr);
	objects.push(
		`6 0 obj\n<< /Length ${contentBytes.length} >>\nstream\n${contentStr}endstream\nendobj\n`
	);

	const out: number[] = [];
	out.push(...enc('%PDF-1.4\n'));
	const offsets: number[] = [];
	// Objects 1..3
	for (const obj of objects.slice(0, 3)) {
		offsets.push(out.length);
		out.push(...enc(obj));
	}
	// Object 4: dict + binary + endstream/endobj
	offsets.push(out.length);
	out.push(...enc(imgDict));
	for (const b of input.jpeg) out.push(b);
	out.push(...enc('\nendstream\nendobj\n'));
	// Objects 5, 6
	for (const obj of objects.slice(3)) {
		offsets.push(out.length);
		out.push(...enc(obj));
	}

	const xrefPos = out.length;
	out.push(...enc(`xref\n0 7\n`));
	out.push(...enc('0000000000 65535 f \n'));
	for (const off of offsets) {
		out.push(...enc(`${String(off).padStart(10, '0')} 00000 n \n`));
	}
	out.push(...enc(`trailer\n<< /Size 7 /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`));
	return new Uint8Array(out);
}

/**
 * Count pages in PDF bytes (test helper): counts `/Type /Page` objects
 * without matching `/Type /Pages`.
 */
export function pdfPageCount(bytes: Uint8Array): number {
	const text = new TextDecoder('latin1').decode(bytes.subarray(0, Math.min(bytes.length, 65536)));
	const matches = text.match(/\/Type\s*\/Page(?!s)/g);
	return matches ? matches.length : 0;
}

/** Read the MediaBox of the first page (test helper). */
export function pdfMediaBox(bytes: Uint8Array): [number, number, number, number] | null {
	const text = new TextDecoder('latin1').decode(bytes.subarray(0, Math.min(bytes.length, 65536)));
	const m = text.match(/\/MediaBox\s*\[\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*\]/);
	if (!m) return null;
	return [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])];
}
