// Debug: draw predicted alpha (red) + label polygon (green) on the image.
import { chromium } from 'playwright';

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

for (const name of ['synthetic-01.jpg', 'synthetic-07.jpg']) {
  const labelJson = await Bun.file(`${REPO}/eval/labels/${name.replace('.jpg', '.json')}`).text();
  const dataUrl = await page.evaluate(async ({ imgUrl, labelJson }: { imgUrl: string; labelJson: string }) => {
    const spike = (window as unknown as {
      __spike: {
        runPipeline: (u: string) => Promise<{
          alpha: ArrayLike<number>; analysisW: number; analysisH: number;
        }>;
      };
    }).__spike;
    const r = await spike.runPipeline(imgUrl);
    const { alpha, analysisW: aw, analysisH: ah } = r;
    const lab = JSON.parse(labelJson) as {
      width: number; height: number;
      teeth: Array<{ arch: string; points: Array<[number, number]> }>;
    };
    const img = new Image();
    await new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = rej; img.src = imgUrl; });
    const c = document.createElement('canvas');
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    const ctx = c.getContext('2d')!;
    ctx.drawImage(img, 0, 0);
    // Red: predicted alpha.
    const a = alpha as unknown as ArrayLike<number>;
    const ov = ctx.createImageData(aw, ah);
    for (let i = 0; i < aw * ah; i++) {
      ov.data[i * 4] = 255; ov.data[i * 4 + 1] = 0; ov.data[i * 4 + 2] = 0;
      ov.data[i * 4 + 3] = Math.round(a[i] * 150);
    }
    const tmp = document.createElement('canvas');
    tmp.width = aw; tmp.height = ah;
    tmp.getContext('2d')!.putImageData(ov, 0, 0);
    ctx.drawImage(tmp, 0, 0, c.width, c.height);
    // Green: label polygons.
    const sx = c.width / lab.width, sy = c.height / lab.height;
    ctx.strokeStyle = '#00FF00';
    ctx.lineWidth = 6;
    for (const t of lab.teeth) {
      ctx.beginPath();
      t.points.forEach(([x, y], i) => {
        if (i === 0) ctx.moveTo(x * sx, y * sy);
        else ctx.lineTo(x * sx, y * sy);
      });
      ctx.closePath();
      ctx.stroke();
    }
    return c.toDataURL('image/png');
  }, { imgUrl: `file://${REPO}/eval/images/${name}`, labelJson });
  await Bun.write(`/tmp/debug-both-${name.replace('.jpg', '.png')}`, Buffer.from(dataUrl.split(',')[1], 'base64'));
  console.log('wrote', name);
}
await browser.close();
