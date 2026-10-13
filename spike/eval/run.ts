// WP-00b headless eval over file:// (this Chromium build blocks localhost HTTP).
// Hybrid SAM path: browser runs face/ROI/seed (MediaPipe + canvas); Node
// (Bun) runs SAM 2.1 tiny via onnxruntime-node. The browser onnxruntime-web
// path is blocked in this environment (no SharedArrayBuffer over file://);
// the model, prompts, and fusion tiers are identical — only the runtime
// differs. Production will use onnxruntime-web over HTTPS with COOP/COEP.
// Computes IoU vs labels, renders before/after pairs, writes eval/report.json.
// Run: bun run eval (from spike/)
import { readdir, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { initSamNode, samRefineNode } from './sam-node';

const REPO = '/home/hatch/workspace/repos/smiledraft';
const DIST = join(REPO, 'spike', 'dist');

interface PerPhoto {
  image: string;
  ok: boolean;
  iou: number | null;
  confidence: number;
  gates: Array<{ code: string; severity: string; detail: string }>;
  timings: Record<string, number>;
  samTier?: string;
  samAgreement?: number;
  error?: string;
}

interface SeedData {
  ok: boolean;
  roiRgbB64: string;
  w: number;
  h: number;
  seedB64: string;
  tB64: string;
  gumB64: string;
  cavityB64: string;
  mOpenB64: string;
  mLipB64: string;
}

function b64ToU8(b64: string): Uint8Array {
  return new Uint8Array(Buffer.from(b64, 'base64'));
}

function f32ToB64(f32: Float32Array): string {
  return Buffer.from(f32.buffer, f32.byteOffset, f32.byteLength).toString('base64');
}

function b64ToF32(b64: string): Float32Array {
  const buf = Buffer.from(b64, 'base64');
  return new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4);
}

/** Rasterize label polygons and compute IoU vs an analysis-res alpha mask. */
function computeIou(
  alpha: Float32Array, aw: number, ah: number,
  labelJson: string
): number {
  const lab = JSON.parse(labelJson) as {
    width: number; height: number;
    teeth: Array<{ points: Array<[number, number]> }>;
  };
  const sx = aw / lab.width, sy = ah / lab.height;
  const mask = new Uint8Array(aw * ah);
  for (const t of lab.teeth) {
    const pts = t.points.map(([x, y]) => [x * sx, y * sy] as [number, number]);
    let minY = ah, maxY = 0;
    for (const [, y] of pts) { if (y < minY) minY = y; if (y > maxY) maxY = y; }
    minY = Math.max(0, Math.floor(minY)); maxY = Math.min(ah - 1, Math.ceil(maxY));
    const n = pts.length;
    for (let y = minY; y <= maxY; y++) {
      const xs: number[] = [];
      for (let i = 0; i < n; i++) {
        const [x1, y1] = pts[i], [x2, y2] = pts[(i + 1) % n];
        if ((y1 <= y && y2 > y) || (y2 <= y && y1 > y)) xs.push(x1 + ((y - y1) / (y2 - y1)) * (x2 - x1));
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        for (let x = Math.max(0, Math.ceil(xs[k])); x <= Math.min(aw - 1, Math.floor(xs[k + 1])); x++) {
          mask[y * aw + x] = 1;
        }
      }
    }
  }
  let inter = 0, union = 0;
  for (let i = 0; i < mask.length; i++) {
    const p = alpha[i] > 0.5 ? 1 : 0;
    const l = mask[i];
    if (p && l) inter++;
    if (p || l) union++;
  }
  return union ? inter / union : 0;
}

async function main() {
  console.log('building spike app…');
  const build = Bun.spawnSync(['/opt/hatch-image/bin/bun', 'x', 'vite', 'build'], {
    cwd: join(REPO, 'spike'),
    env: { ...process.env, PATH: `/opt/hatch-image/bin:${process.env.PATH}` },
  });
  if (build.exitCode !== 0) {
    console.error(build.stderr.toString());
    throw new Error('vite build failed');
  }
  await mkdir(join(DIST, 'model'), { recursive: true });
  await Bun.write(join(DIST, 'model', 'face_landmarker.task'), Bun.file(join(REPO, 'eval', 'models', 'face_landmarker.task')));
  for (const f of ['sam2-tiny-encoder.onnx', 'sam2-tiny-decoder.onnx']) {
    await Bun.write(join(DIST, 'model', f), Bun.file(join(REPO, 'eval', 'models', f)));
  }
  // onnxruntime-web 1.18.0 loads its WASM workers at runtime from
  // ort.env.wasm.wasmPaths (set to 'ort/' in sam.ts); copy the SIMD builds.
  await mkdir(join(DIST, 'ort'), { recursive: true });
  const ortDist = join(REPO, 'spike', 'node_modules', 'onnxruntime-web', 'dist');
  for (const f of ['ort-wasm-simd.wasm', 'ort-wasm-simd-threaded.wasm']) {
    await Bun.write(join(DIST, 'ort', f), Bun.file(join(ortDist, f)));
  }
  console.log('build ok');

  console.log('initialising SAM in Node (onnxruntime-node)…');
  await initSamNode();
  console.log('SAM ready');

  const images = (await readdir(join(REPO, 'eval', 'images')))
    .filter((f) => f.endsWith('.jpg'))
    .sort();
  console.log(`${images.length} images`);

  const browser = await chromium.launch({
    executablePath: '/opt/meta-chromium/chrome',
    args: [
      '--enable-unsafe-swiftshader',
      '--use-gl=swiftshader',
      '--no-sandbox',
      '--allow-file-access-from-files',
      '--disable-features=LocalNetworkAccessChecks',
      '--no-proxy-server',
    ],
  });
  const page = await browser.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 200));
  });

  await page.goto(`file://${DIST}/index.html`);
  await page.waitForFunction(
    () => (window as unknown as { __spike?: unknown }).__spike !== undefined,
    { timeout: 30000 }
  );
  console.log('initialising pipeline…');
  await page.evaluate(async () => {
    await (window as unknown as { __spike: { init: () => Promise<void> } }).__spike.init();
  });
  console.log('pipeline initialised');

  const perPhoto: PerPhoto[] = [];
  const pairManifest: Array<{
    image: string;
    variants: Array<{ key: string; label: string; file: string }>;
  }> = [];

  const pairFaces = images.slice(0, 10);
  const variants = [
    { key: 'size-plus', label: 'Size +1', params: { s: 1, g: 0 } },
    { key: 'size-minus', label: 'Size -1', params: { s: -1, g: 0 } },
    { key: 'spacing-open', label: 'Spacing +1 (open)', params: { s: 0, g: 1 } },
    { key: 'spacing-close', label: 'Spacing -1 (close)', params: { s: 0, g: -1 } },
  ];

  for (const image of images) {
    const imageUrl = `file://${REPO}/eval/images/${image}`;
    const labelName = image.replace(/\.jpg$/, '.json');
    console.log(`eval ${image}…`);
    let labelJson: string | null = null;
    try {
      labelJson = await Bun.file(join(REPO, 'eval', 'labels', labelName)).text();
    } catch { /* unlabelled */ }
    try {
      // 1. Browser: face + ROI + seed.
      const seedData = (await page.evaluate(
        async ({ imageUrl }: { imageUrl: string }) => {
          const spike = (window as unknown as {
            __spike: { runToSeed: (u: string) => Promise<SeedData> };
          }).__spike;
          return spike.runToSeed(imageUrl);
        },
        { imageUrl }
      )) as SeedData;
      if (!seedData.ok) throw new Error('runToSeed failed (face not found?)');

      // 2. Node: SAM refinement.
      const tSam = performance.now();
      const tQuant = b64ToU8(seedData.tB64);
      const tF32 = new Float32Array(tQuant.length);
      for (let i = 0; i < tQuant.length; i++) tF32[i] = tQuant[i] / 255;
      const sam = await samRefineNode(
        image,
        b64ToU8(seedData.roiRgbB64), seedData.w, seedData.h,
        b64ToU8(seedData.seedB64), tF32,
        b64ToU8(seedData.gumB64), b64ToU8(seedData.cavityB64),
        b64ToU8(seedData.mOpenB64), b64ToU8(seedData.mLipB64)
      );
      const samTotalMs = performance.now() - tSam;

      // 3. Browser: render SAM alpha back to analysis resolution.
      const analysis = (await page.evaluate(
        async ({ alphaHardB64 }: { alphaHardB64: string }) => {
          const spike = (window as unknown as {
            __spike: {
              renderSamAlpha: (a: string) => { alphaB64: string; w: number; h: number };
            };
          }).__spike;
          return spike.renderSamAlpha(alphaHardB64);
        },
        { alphaHardB64: f32ToB64(sam.alphaHard) }
      )) as { alphaB64: string; w: number; h: number };
      const analysisAlpha = b64ToF32(analysis.alphaB64);

      // 4. Node: IoU vs label.
      const iou = labelJson ? computeIou(analysisAlpha, analysis.w, analysis.h, labelJson) : null;

      perPhoto.push({
        image, ok: true, iou, confidence: sam.confidence, gates: [],
        timings: { samEncMs: sam.encMs, samDecMs: sam.decMs, samTotalMs },
        samTier: sam.tier, samAgreement: sam.agreement,
      });
      console.log(`  iou=${iou === null ? 'n/a' : iou.toFixed(3)} tier=${sam.tier} agree=${sam.agreement.toFixed(3)} conf=${sam.confidence.toFixed(3)} enc=${sam.encMs.toFixed(0)}ms dec=${sam.decMs.toFixed(0)}ms`);
    } catch (e) {
      perPhoto.push({ image, ok: false, iou: null, confidence: 0, gates: [], timings: {}, error: String(e).slice(0, 300) });
      console.log(`  FAILED: ${String(e).slice(0, 200)}`);
    }

    if (pairFaces.includes(image)) {
      const entry = { image, variants: [] as Array<{ key: string; label: string; file: string }> };
      for (const v of variants) {
        const dataUrl: string = await page.evaluate(
          async ({ imageUrl, params }: { imageUrl: string; params: { s: number; g: number } }) => {
            const spike = (window as unknown as {
              __spike: { renderVariant: (u: string, p: { s: number; g: number }) => Promise<string> };
            }).__spike;
            return spike.renderVariant(imageUrl, params);
          },
          { imageUrl, params: v.params }
        );
        const buf = Buffer.from(dataUrl.split(',')[1], 'base64');
        const file = `${image.replace(/\.jpg$/, '')}_${v.key}.png`;
        await Bun.write(join(REPO, 'eval', 'pairs', file), buf);
        entry.variants.push({ key: v.key, label: v.label, file });
      }
      const origFile = `${image.replace(/\.jpg$/, '')}_original.png`;
      await Bun.write(join(REPO, 'eval', 'pairs', origFile), Bun.file(join(REPO, 'eval', 'images', image)));
      entry.variants.unshift({ key: 'original', label: 'Original', file: origFile });
      pairManifest.push(entry);
      console.log(`  pairs rendered for ${image}`);
    }
  }

  await Bun.write(join(REPO, 'eval', 'pairs', 'manifest.json'), JSON.stringify(pairManifest, null, 2));

  const ious = perPhoto.filter((p) => p.iou !== null).map((p) => p.iou as number);
  const meanIou = ious.length ? ious.reduce((a, b) => a + b, 0) / ious.length : null;

  const report = {
    generatedAt: new Date().toISOString(),
    spike: 'wp-00b',
    note: 'Synthetic faces + agent-produced labels: IoU is a self-consistency signal, NOT a real accuracy claim. The 0.88-on-30-real-photos gate must be re-run by the owner with real fixtures.',
    environment: 'Chromium 152 headless via file:// (localhost HTTP blocked by Local Network Access checks in this build); SAM 2.1 tiny via onnxruntime-node (CPU) in the eval harness — browser onnxruntime-web blocked by missing SharedArrayBuffer over file://; no GPU.',
    sam: {
      model: 'SharpAI/sam2-hiera-tiny-onnx (community export, verified by loading + running)',
      prompts: 'imaging-pipeline.md §5: box (M_open bbox dilated) + k-means medoids (t>0.8, per arch) + negatives (gum above upper teeth, cavity, 2 lip corners); multimask select 0.5*IoU+0.5*pred_iou; fusion tiers 0.8/0.6',
    },
    nPhotos: perPhoto.length,
    meanIou,
    perPhoto,
    pairs: pairManifest.flatMap((p) => p.variants.filter((v) => v.key !== 'original').map((v) => ({ image: p.image, variant: v.key, file: v.file }))),
  };
  await Bun.write(join(REPO, 'eval', 'report.json'), JSON.stringify(report, null, 2));
  console.log(`\nmean IoU: ${meanIou === null ? 'n/a' : meanIou.toFixed(3)} over ${ious.length} labelled photos`);
  if (errors.length) {
    console.log('page errors (first 5):');
    errors.slice(0, 5).forEach((e) => console.log('  ' + e));
  }
  await browser.close();
  console.log('eval/report.json written');
}

main().catch((e) => {
  console.error('EVAL FAILED:', e);
  process.exit(1);
});
