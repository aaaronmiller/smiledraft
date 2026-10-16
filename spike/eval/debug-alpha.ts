// Debug: render predicted alpha as red overlay on the original image.
import { chromium } from 'playwright';

const REPO = '/home/hatch/workspace/repos/smiledraft';
const DIST = `${REPO}/spike/dist`;
const IMG = `${REPO}/eval/images/synthetic-01.jpg`;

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

const dataUrl = await page.evaluate(async (imgUrl: string) => {
  const spike = (window as unknown as {
    __spike: {
      runPipeline: (u: string) => Promise<{
        alpha: ArrayLike<number>; analysisW: number; analysisH: number;
      }>;
    };
  }).__spike;
  const r = await spike.runPipeline(imgUrl);
  const { alpha, analysisW: aw, analysisH: ah } = r;
  // Draw original image + red alpha overlay.
  const img = new Image();
  await new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = rej; img.src = imgUrl; });
  const c = document.createElement('canvas');
  c.width = img.naturalWidth; c.height = img.naturalHeight;
  const ctx = c.getContext('2d')!;
  ctx.drawImage(img, 0, 0);
  // Overlay alpha in red at analysis resolution, scaled to image size.
  const a = alpha as unknown as ArrayLike<number>;
  const ov = ctx.createImageData(aw, ah);
  for (let i = 0; i < aw * ah; i++) {
    ov.data[i * 4] = 255;
    ov.data[i * 4 + 1] = 0;
    ov.data[i * 4 + 2] = 0;
    ov.data[i * 4 + 3] = Math.round(a[i] * 160);
  }
  const tmp = document.createElement('canvas');
  tmp.width = aw; tmp.height = ah;
  tmp.getContext('2d')!.putImageData(ov, 0, 0);
  ctx.drawImage(tmp, 0, 0, c.width, c.height);
  return c.toDataURL('image/png');
}, `file://${IMG}`);

await Bun.write('/tmp/debug-alpha-01.png', Buffer.from(dataUrl.split(',')[1], 'base64'));
console.log('wrote /tmp/debug-alpha-01.png');
await browser.close();
