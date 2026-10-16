// WP-00g: dump MediaPipe FaceLandmarker landmarks for the 16 synthetic faces.
// Uses the repo's existing @mediapipe/tasks-vision bundle + face_landmarker.task.
// Chromium in this sandbox cannot reach localhost HTTP, so all resources are
// served via Playwright request interception (page.route -> local files).
// Output: eval/landmarks/<stem>.json with landmarks in ORIGINAL image pixel coords.
// Run: bun spike/eval/landmarks-dump.ts   (repo root)
import { chromium } from 'playwright';
import { writeFile, mkdir, readdir } from 'node:fs/promises';
import { join } from 'node:path';

const REPO = '/home/hatch/workspace/repos/smiledraft';
const VISION_DIR = `${REPO}/spike/node_modules/@mediapipe/tasks-vision`;
const WASM_DIR = `${REPO}/spike/dist/wasm`;
const MODEL_PATH = `${REPO}/eval/models/face_landmarker.task`;
const IMG_DIR = `${REPO}/eval/images`;
const OUT_DIR = `${REPO}/eval/landmarks`;

// Fake origin; every request is intercepted and fulfilled from disk.
const VISION_URL = 'https://mp.local/vision_bundle.mjs';
const WASM_URL = 'https://mp.local/wasm/';
const MODEL_URL = 'https://mp.local/face_landmarker.task';

const browser = await chromium.launch({
  executablePath: '/opt/meta-chromium/chrome',
  args: ['--no-sandbox'],
});
const page = await browser.newPage();

await page.route('https://mp.local/', (r) =>
  r.fulfill({ body: '<html><body></body></html>', contentType: 'text/html' }));
await page.route('https://mp.local/vision_bundle.mjs', (r) =>
  r.fulfill({ path: join(VISION_DIR, 'vision_bundle.mjs'), contentType: 'text/javascript' }));
await page.route('https://mp.local/wasm/**', (r) => {
  const name = r.request().url().split('/').pop()!;
  const ct = name.endsWith('.wasm') ? 'application/wasm' : 'text/javascript';
  return r.fulfill({ path: join(WASM_DIR, name), contentType: ct });
});
await page.route('https://mp.local/face_landmarker.task', (r) =>
  r.fulfill({ path: MODEL_PATH, contentType: 'application/octet-stream' }));
await page.route('https://mp.local/img/**', (r) => {
  const name = r.request().url().split('/').pop()!;
  return r.fulfill({ path: join(IMG_DIR, name), contentType: 'image/jpeg' });
});

await page.goto('https://mp.local/');
await mkdir(OUT_DIR, { recursive: true });
// Only the 16 labelled faces (eval/labels), matching the wp-00c eval set.
const labelled = new Set(
  (await readdir(`${REPO}/eval/labels`)).filter((f) => f.endsWith('.json')).map((f) => f.replace(/\.json$/, '.jpg'))
);
const images = (await readdir(IMG_DIR)).filter((f) => f.endsWith('.jpg') && labelled.has(f)).sort();

const results = await page.evaluate(
  async ({ visionUrl, wasmUrl, modelUrl, images }) => {
    const vision = await import(visionUrl);
    const fileset = await vision.FilesetResolver.forVisionTasks(wasmUrl);
    const landmarker = await vision.FaceLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: modelUrl, delegate: 'CPU' },
      runningMode: 'IMAGE',
      numFaces: 1,
    });
    const out: Array<{ image: string; w: number; h: number; landmarks: Array<{ x: number; y: number; z: number }> | null; error?: string }> = [];
    for (const image of images) {
      try {
        const img = new Image();
        await new Promise<void>((res, rej) => {
          img.onload = () => res();
          img.onerror = () => rej(new Error('load failed'));
          img.src = `https://mp.local/img/${image}`;
        });
        const W = img.naturalWidth, H = img.naturalHeight;
        const res2 = landmarker.detect(img);
        const lm = res2.faceLandmarks && res2.faceLandmarks[0];
        out.push({
          image, w: W, h: H,
          landmarks: lm ? lm.map((p: { x: number; y: number; z?: number }) => ({ x: p.x * W, y: p.y * H, z: p.z ?? 0 })) : null,
        });
      } catch (e) {
        out.push({ image, w: 0, h: 0, landmarks: null, error: String(e).slice(0, 200) });
      }
    }
    return out;
  },
  { visionUrl: VISION_URL, wasmUrl: WASM_URL, modelUrl: MODEL_URL, images }
);

let ok = 0;
for (const r of results) {
  const stem = r.image.replace(/\.jpg$/, '');
  await writeFile(join(OUT_DIR, `${stem}.json`), JSON.stringify(r));
  if (r.landmarks) {
    ok++;
    const p78 = r.landmarks[78], p308 = r.landmarks[308];
    const mw = Math.hypot(p308.x - p78.x, p308.y - p78.y);
    const cx = (p78.x + p308.x) / 2, cy = (p78.y + p308.y) / 2;
    console.log(`  ${r.image}: 478 landmarks, mouthW=${mw.toFixed(0)}px center=(${cx.toFixed(0)},${cy.toFixed(0)})`);
  } else {
    console.log(`  ${r.image}: NO LANDMARKS ${r.error ?? ''}`);
  }
}
console.log(`landmarks dumped: ${ok}/${results.length}`);
await browser.close();
if (ok !== results.length) process.exit(1);
