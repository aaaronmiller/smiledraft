// Crop tight mouth regions at full resolution for precise labelling.
import { chromium } from 'playwright';
import { readdir, mkdir } from 'node:fs/promises';
import { join } from 'node:path';

const REPO = '/home/hatch/workspace/repos/smiledraft';
const DIST = `${REPO}/spike/dist`;

const browser = await chromium.launch({
  executablePath: '/opt/meta-chromium/chrome',
  args: ['--enable-unsafe-swiftshader', '--use-gl=swiftshader', '--no-sandbox', '--allow-file-access-from-files'],
});
const page = await browser.newPage();
await page.goto(`file://${DIST}/index.html`);
await page.waitForFunction(
  () => (window as unknown as { __spike?: unknown }).__spike !== undefined,
  { timeout: 30000 }
);
await page.evaluate(async () => {
  await (window as unknown as { __spike: { init: () => Promise<void> } }).__spike.init();
});

await mkdir(`${REPO}/eval/crops`, { recursive: true });
const images = (await readdir(`${REPO}/eval/images`)).filter((f) => f.endsWith('.jpg')).sort();

for (const image of images) {
  const dataUrl = await page.evaluate(async (imgUrl: string) => {
    const spike = (window as unknown as {
      __spike: {
        runPipeline: (u: string) => Promise<{
          debug: { mouthW: number };
          analysisW: number; analysisH: number;
        }>;
      };
    }).__spike;
    // We need mouth centre in original pixels. Re-derive: load image, run face only.
    // Simpler: use the ROI debug via a custom hook. For now, crop a fixed
    // centre-bottom region (mouth is consistently placed in these portraits).
    const img = new Image();
    await new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = rej; img.src = imgUrl; });
    const W = img.naturalWidth, H = img.naturalHeight;
    // Mouth region: centred horizontally, ~52-68% vertically.
    const cx = W / 2, cy = H * 0.60;
    const cw = Math.round(W * 0.42), ch = Math.round(H * 0.30);
    const x0 = Math.round(cx - cw / 2), y0 = Math.round(cy - ch / 2);
    const c = document.createElement('canvas');
    c.width = cw; c.height = ch;
    c.getContext('2d')!.drawImage(img, x0, y0, cw, ch, 0, 0, cw, ch);
    return { dataUrl: c.toDataURL('image/png'), x0, y0, cw, ch };
  }, `file://${REPO}/eval/images/${image}`);
  await Bun.write(
    `${REPO}/eval/crops/${image.replace(/\.jpg$/, '.json')}`,
    JSON.stringify({ x0: dataUrl.x0, y0: dataUrl.y0, cw: dataUrl.cw, ch: dataUrl.ch })
  );
  await Bun.write(
    `${REPO}/eval/crops/${image.replace(/\.jpg$/, '.png')}`,
    Buffer.from(dataUrl.dataUrl.split(',')[1], 'base64')
  );
  console.log('cropped', image, dataUrl.x0, dataUrl.y0);
}
await browser.close();
