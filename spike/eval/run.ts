// WP-00 headless eval over file:// (this Chromium build blocks localhost HTTP).
// Runs the spike pipeline in Playwright Chromium over the eval set, computes
// IoU vs labels, renders before/after pairs, writes eval/report.json.
// Run: bun run eval (from spike/)
import { readdir, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';

const REPO = '/home/hatch/workspace/repos/smiledraft';
const DIST = join(REPO, 'spike', 'dist');

interface PerPhoto {
  image: string;
  ok: boolean;
  iou: number | null;
  confidence: number;
  gates: Array<{ code: string; severity: string; detail: string }>;
  timings: Record<string, number>;
  error?: string;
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
  await Bun.write(join(DIST, 'model', 'face_landmarker.task'), Bun.file(join(REPO, 'eval', 'models', 'face_landmarker.task')));
  console.log('build ok');

  await mkdir(join(REPO, 'eval', 'labels'), { recursive: true });
  await mkdir(join(REPO, 'eval', 'pairs'), { recursive: true });

  const images = (await readdir(join(REPO, 'eval', 'images')))
    .filter((f) => f.endsWith('.jpg'))
    .sort();
  console.log(`${images.length} images`);

  const browser = await chromium.launch({
    executablePath: '/opt/meta-chromium/chrome',
    args: [
      '--enable-unsafe-swiftshader', '--use-gl=swiftshader', '--no-sandbox',
      '--allow-file-access-from-files',
      '--disable-features=LocalNetworkAccessChecks', '--no-proxy-server',
    ],
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));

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
    // Load the label in Node (file:// fetch of JSON is unreliable; pass it in).
    let labelJson: string | null = null;
    try {
      labelJson = await Bun.file(join(REPO, 'eval', 'labels', labelName)).text();
    } catch { /* unlabelled */ }
    try {
      const res = await page.evaluate(
        async ({ imageUrl, labelJson }: { imageUrl: string; labelJson: string | null }) => {
          const spike = (window as unknown as {
            __spike: {
              runPipeline: (u: string) => Promise<{
                ok: boolean;
                gates: Array<{ code: string; severity: string; detail: string }>;
                timings: Record<string, number>;
                confidence: number;
                analysisW: number;
                analysisH: number;
                alpha: ArrayLike<number>;
              }>;
            };
          }).__spike;
          const r = await spike.runPipeline(imageUrl);
          let iou: number | null = null;
          if (labelJson) {
            const lab = JSON.parse(labelJson) as {
              width: number; height: number;
              teeth: Array<{ points: Array<[number, number]> }>;
            };
            const { alpha, analysisW: aw, analysisH: ah } = r;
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
            const a = alpha as unknown as ArrayLike<number>;
            for (let i = 0; i < mask.length; i++) {
              const p = a[i] > 0.5 ? 1 : 0;
              const l = mask[i];
              if (p && l) inter++;
              if (p || l) union++;
            }
            iou = union ? inter / union : 0;
          }
          return {
            ok: r.ok,
            gates: r.gates,
            timings: r.timings,
            confidence: r.confidence,
            iou,
          };
        },
        { imageUrl, labelJson }
      );
      perPhoto.push({
        image, ok: res.ok, iou: res.iou, confidence: res.confidence, gates: res.gates, timings: res.timings,
      });
      console.log(`  iou=${res.iou === null ? 'n/a' : res.iou.toFixed(3)} conf=${res.confidence.toFixed(3)} total=${(res.timings.totalMs || 0).toFixed(0)}ms gates=${res.gates.map((g) => g.code).join(',') || 'none'}`);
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
    spike: 'wp-00',
    note: 'Synthetic faces + agent-produced labels: IoU is a self-consistency signal, NOT a real accuracy claim. The 0.88-on-30-real-photos gate must be re-run by the owner with real fixtures.',
    environment: 'Chromium 152 headless via file:// (localhost HTTP blocked by Local Network Access checks in this build); CPU/WASM only, no GPU.',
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
