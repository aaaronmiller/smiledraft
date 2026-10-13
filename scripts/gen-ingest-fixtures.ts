#!/usr/bin/env bun
/**
 * Generate synthetic ingest fixtures (WP-04, SPEC-001/002/104).
 *
 * All fixtures are synthetic (AGENTS.md data rule) and named synthetic-*.
 * The base image is a 640x480 asymmetric "photo" with strong orientation
 * markers (text at the top, an up-arrow on the left, quadrant colours), so
 * every EXIF orientation is distinguishable after ingest.
 *
 * EXIF orientation variants: the stored pixels for variant n are the
 * INVERSE of the EXIF display transform T_n applied to the upright base,
 * with the EXIF orientation tag set to n via piexifjs. The sharp operation
 * compositions are verified numerically against a pure-JS reference model
 * of the EXIF transforms before any file is written; the script throws if
 * a composition does not match.
 *
 * HEIC is encoded with pillow-heif (python3), because the sharp prebuilt
 * libvips on this machine has no HEVC encoder.
 *
 * Output: tests/fixtures/synthetic-*.{jpg,png,webp,heic}
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import piexif from 'piexifjs';
import { $ } from 'bun';

const OUT = join(import.meta.dir, '..', 'tests', 'fixtures');
mkdirSync(OUT, { recursive: true });

const W = 640;
const H = 480;

// ---------------------------------------------------------------------------
// 1. Pure-JS reference model of the EXIF display transforms (stored -> display)
// ---------------------------------------------------------------------------

type Pixel = [number, number, number];

function makePattern(w: number, h: number): Pixel[][] {
	const rows: Pixel[][] = [];
	for (let y = 0; y < h; y++) {
		const row: Pixel[] = [];
		for (let x = 0; x < w; x++)
			row.push([(x * 37 + 11) % 256, (y * 53 + 7) % 256, (x * y * 13) % 256]);
		rows.push(row);
	}
	return rows;
}

/** T_n: stored (w x h) -> display pixels. Returns {pixels, w, h} of display. */
function referenceTransform(
	n: number,
	stored: Pixel[][],
	w: number,
	h: number
): { pixels: Pixel[][]; w: number; h: number } {
	const get = (x: number, y: number): Pixel => stored[y][x];
	const build = (dw: number, dh: number, fn: (x: number, y: number) => Pixel) => {
		const rows: Pixel[][] = [];
		for (let y = 0; y < dh; y++) {
			const row: Pixel[] = [];
			for (let x = 0; x < dw; x++) row.push(fn(x, y));
			rows.push(row);
		}
		return { pixels: rows, w: dw, h: dh };
	};
	switch (n) {
		case 1:
			return build(w, h, (x, y) => get(x, y));
		case 2:
			return build(w, h, (x, y) => get(w - 1 - x, y));
		case 3:
			return build(w, h, (x, y) => get(w - 1 - x, h - 1 - y));
		case 4:
			return build(w, h, (x, y) => get(x, h - 1 - y));
		case 5:
			return build(h, w, (x, y) => get(y, x));
		case 6:
			return build(h, w, (x, y) => get(y, h - 1 - x));
		case 7:
			return build(h, w, (x, y) => get(w - 1 - y, h - 1 - x));
		case 8:
			return build(h, w, (x, y) => get(w - 1 - y, x));
		default:
			throw new Error(`bad orientation ${n}`);
	}
}

/** Sought: stored pixels S such that T_n(S) == upright. S = T_n^-1(upright). */
function referenceInverse(n: number, upright: Pixel[][], w: number, h: number) {
	// T_2, T_3, T_4, T_5, T_7 are involutions; T_6^-1 = T_8; T_8^-1 = T_6.
	const inv: Record<number, number> = { 1: 1, 2: 2, 3: 3, 4: 4, 5: 5, 6: 8, 7: 7, 8: 6 };
	return referenceTransform(inv[n], upright, w, h);
}

type SharpOp = ['flip'] | ['flop'] | ['rotate', number];

function applySharpOps(
	png: Buffer,
	w: number,
	h: number,
	ops: SharpOp[]
): Promise<{ data: Buffer; w: number; h: number }> {
	// The SVG render is RGBA; drop alpha so the raw round-trip stays 3-channel.
	let pipeline = sharp(png).removeAlpha().raw();
	for (const op of ops) {
		if (op[0] === 'flip') pipeline = pipeline.flip();
		else if (op[0] === 'flop') pipeline = pipeline.flop();
		else pipeline = pipeline.rotate(op[1]);
	}
	return pipeline.toBuffer({ resolveWithObject: true }).then(({ data, info }) => ({
		data,
		w: info.width,
		h: info.height
	}));
}

const CANDIDATES: SharpOp[][] = [
	[],
	[['flop']],
	[['flip']],
	[['rotate', 180]],
	[['rotate', 90]],
	[['rotate', 270]],
	[['rotate', 90], ['flip']],
	[['flip'], ['rotate', 90]],
	[['rotate', 90], ['flop']],
	[['flop'], ['rotate', 90]],
	[['rotate', 270], ['flip']],
	[['flip'], ['rotate', 270]],
	[['rotate', 270], ['flop']],
	[['flop'], ['rotate', 270]]
];

function pixelsEqual(a: Pixel[][], b: Pixel[][], w: number, h: number): boolean {
	for (let y = 0; y < h; y++)
		for (let x = 0; x < w; x++) {
			const p = a[y][x];
			const q = b[y][x];
			if (p[0] !== q[0] || p[1] !== q[1] || p[2] !== q[2]) return false;
		}
	return true;
}

/** Verify each orientation's sharp composition against the reference model. */
async function verifyCompositions(): Promise<Record<number, SharpOp[]>> {
	const w = 5;
	const h = 4;
	const upright = makePattern(w, h);
	const rawUpright = Buffer.from(upright.flat().flatMap((p) => p));
	const uprightPng = await sharp(rawUpright, { raw: { width: w, height: h, channels: 3 } })
		.png()
		.toBuffer();
	const chosen: Record<number, SharpOp[]> = {};
	for (let n = 1; n <= 8; n++) {
		const expected = referenceInverse(n, upright, w, h);
		let match: SharpOp[] | null = null;
		for (const ops of CANDIDATES) {
			const got = await applySharpOps(uprightPng, w, h, ops);
			if (got.w !== expected.w || got.h !== expected.h) continue;
			const rows: Pixel[][] = [];
			for (let y = 0; y < got.h; y++) {
				const row: Pixel[] = [];
				for (let x = 0; x < got.w; x++) {
					const i = (y * got.w + x) * 3;
					row.push([got.data[i], got.data[i + 1], got.data[i + 2]]);
				}
				rows.push(row);
			}
			if (pixelsEqual(rows, expected.pixels, got.w, got.h)) {
				match = ops;
				break;
			}
		}
		if (!match) throw new Error(`no sharp composition matches EXIF orientation ${n}`);
		chosen[n] = match;
		console.log(`orientation ${n}: sharp ops ${JSON.stringify(match)} verified`);
	}
	return chosen;
}

// ---------------------------------------------------------------------------
// 2. Base synthetic photo
// ---------------------------------------------------------------------------

function baseSvg(): string {
	return `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
<defs>
<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
<stop offset="0" stop-color="#3d6b8e"/><stop offset="1" stop-color="#1d3a52"/>
</linearGradient>
</defs>
<rect width="${W}" height="${H}" fill="url(#bg)"/>
<rect x="0" y="0" width="${W / 2}" height="${H / 2}" fill="#8e3d4e" opacity="0.55"/>
<ellipse cx="${W / 2}" cy="${H / 2 + 20}" rx="150" ry="180" fill="#e8b88a"/>
<ellipse cx="${W / 2 - 55}" cy="${H / 2 - 30}" rx="22" ry="28" fill="#20242a"/>
<ellipse cx="${W / 2 + 55}" cy="${H / 2 - 30}" rx="22" ry="28" fill="#20242a"/>
<path d="M ${W / 2 - 90} ${H / 2 + 70} Q ${W / 2} ${H / 2 + 150} ${W / 2 + 90} ${H / 2 + 70}" stroke="#7a2e2e" stroke-width="26" fill="none" stroke-linecap="round"/>
<rect x="${W / 2 - 78}" y="${H / 2 + 62}" width="156" height="34" fill="#fdfdfd"/>
<text x="40" y="90" font-family="sans-serif" font-size="64" font-weight="bold" fill="#ffffff">TOP</text>
<polygon points="90,140 60,210 120,210" fill="#ffd23f"/>
<rect x="40" y="230" width="60" height="200" fill="#ffd23f"/>
<circle cx="${W - 70}" cy="${H - 70}" r="34" fill="#35d0ba"/>
<text x="${W - 120}" y="${H - 120}" font-family="sans-serif" font-size="36" fill="#ffffff">R</text>
</svg>`;
}

// ---------------------------------------------------------------------------
// 3. EXIF injection via piexifjs
// ---------------------------------------------------------------------------

function withExif(
	jpeg: Buffer,
	orientation: number,
	extraExif: Record<string, unknown> = {}
): Buffer {
	const binary = jpeg.toString('binary');
	const zeroth: Record<number, unknown> = { [piexif.ImageIFD.Orientation]: orientation };
	const exif: Record<number, unknown> = {};
	for (const [key, value] of Object.entries(extraExif)) exif[Number(key)] = value;
	const exifObj = { '0th': zeroth, Exif: exif, GPS: {}, Interop: {}, '1st': {}, thumbnail: null };
	const exifStr = piexif.dump(exifObj);
	const out = piexif.insert(exifStr, binary);
	return Buffer.from(out, 'binary');
}

// ---------------------------------------------------------------------------
// 4. Main
// ---------------------------------------------------------------------------

const ops = await verifyCompositions();

const basePng = await sharp(Buffer.from(baseSvg())).png().toBuffer();
const baseJpeg = await sharp(basePng).jpeg({ quality: 92 }).toBuffer();

writeFileSync(join(OUT, 'synthetic-face.png'), basePng);
writeFileSync(
	join(OUT, 'synthetic-face.webp'),
	await sharp(basePng).webp({ quality: 90 }).toBuffer()
);
console.log('wrote synthetic-face.png / synthetic-face.webp');

// Orientation variants 1..8
for (let n = 1; n <= 8; n++) {
	const { data, w, h } = await applySharpOps(basePng, W, H, ops[n]);
	const storedJpeg = await sharp(data, { raw: { width: w, height: h, channels: 3 } })
		.jpeg({ quality: 92 })
		.toBuffer();
	const tagged = withExif(storedJpeg, n);
	writeFileSync(join(OUT, `synthetic-orient-${n}.jpg`), tagged);
	console.log(`wrote synthetic-orient-${n}.jpg (${w}x${h} stored, EXIF orientation ${n})`);
}

// SPEC-104 fixture: front-camera indicator in LensModel (Exif sub-IFD tag 0xA434)
const frontCam = withExif(baseJpeg, 1, {
	[piexif.ExifIFD.LensModel]: 'SyntheticPhone front camera 2.2mm f/2.2'
});
writeFileSync(join(OUT, 'synthetic-front-camera.jpg'), frontCam);
console.log('wrote synthetic-front-camera.jpg (LensModel front camera)');

// Error-path fixtures (synthetic, not photos at all / too small to use)
// corrupt: a JPEG signature followed by garbage -> sniff says jpeg, decode fails.
const corruptBytes = Buffer.concat([
	Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
	Buffer.from('this is not a JPEG file, only the signature is real', 'utf8')
]);
writeFileSync(join(OUT, 'synthetic-corrupt.jpg'), corruptBytes);
writeFileSync(join(OUT, 'synthetic-not-a-photo.txt'), 'plain text, not a photo');
const tiny = await sharp({
	create: { width: 100, height: 80, channels: 3, background: { r: 120, g: 120, b: 120 } }
})
	.jpeg()
	.toBuffer();
writeFileSync(join(OUT, 'synthetic-tiny.jpg'), tiny);
console.log('wrote synthetic-corrupt.jpg / synthetic-tiny.jpg');
// HEIC via pillow-heif (sharp has no HEVC encoder here). One-line python -c:
// multi-line -c strings get mangled by the shell through bun's $.
// pillow-heif lives in /home/hatch/.pydeps (persistent; /usr/local is wiped).
writeFileSync('/tmp/synthetic-face-base.png', basePng);
await $`PYTHONPATH=/home/hatch/.pydeps python3 -c "from pillow_heif import register_heif_opener; register_heif_opener(); from PIL import Image; Image.open('/tmp/synthetic-face-base.png').save('/home/hatch/workspace/repos/smiledraft-wp04/tests/fixtures/synthetic-face.heic')"`;
console.log('wrote synthetic-face.heic');

console.log('done');
