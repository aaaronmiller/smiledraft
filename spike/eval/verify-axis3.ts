// AXIS 3 verify: dump warp diagnostics + ROI-resolution renders of problem pairs.
import { chromium } from 'playwright';

const REPO = '/home/hatch/workspace/repos/smiledraft-wp00f';
const DIST = `${REPO}/spike/dist`;
const FACES = ['synthetic-01.jpg', 'synthetic-02.jpg', 'synthetic-03.jpg', 'synthetic-04.jpg',
  'synthetic-05.jpg', 'synthetic-06.jpg', 'synthetic-07.jpg', 'synthetic-08.jpg',
  'synthetic-09.jpg', 'synthetic-10.jpg'];
const PROBES: Array<[string, { s: number; g: number }]> = [
  ['synthetic-05.jpg', { s: 0, g: -1 }],
  ['synthetic-07.jpg', { s: 0, g: 1 }],
  ['synthetic-07.jpg', { s: 0, g: -1 }],
  ['synthetic-08.jpg', { s: 0, g: 1 }],
];

const browser = await chromium.launch({
  executablePath: '/opt/meta-chromium/chrome',
  args: ['--enable-unsafe-swiftshader', '--use-gl=swiftshader', '--no-sandbox',
    '--allow-file-access-from-files', '--disable-features=LocalNetworkAccessChecks', '--no-proxy-server'],
});
const page = await browser.newPage();
page.on('pageerror', (e) => console.log('PAGEERROR', String(e).slice(0, 150)));
await Bun.write(`${DIST}/model/face_landmarker.task`, Bun.file(`${REPO}/eval/models/face_landmarker.task`));
await page.goto(`file://${DIST}/index.html`);
await page.waitForFunction(() => (window as any).__spike !== undefined, { timeout: 30000 });
await page.evaluate(async () => { await (window as any).__spike.init(); });
console.log('init ok');

for (const face of FACES) {
  const dbg = await page.evaluate(
    async (u: string) => (window as any).__spike.debugWarp(u),
    `file://${REPO}/eval/images/${face}`);
  const line = dbg.arches.map((a: any) =>
    `${a.isUpper ? 'U' : 'L'}[${a.gaps.map((g: number) => Math.round(g)).join(',')}]`).join(' ');
  console.log(`${face}: ${line}`);
}
for (const [face, params] of PROBES) {
  const key = params.g > 0 ? 'spacing-open' : 'spacing-close';
  const dataUrl = await page.evaluate(
    async ({ u, p }: any) => (window as any).__spike.debugRoiVariant(u, p),
    { u: `file://${REPO}/eval/images/${face}`, p: params });
  await Bun.write(`/tmp/axis3-roi2-${face.replace('.jpg', '')}-${key}.png`,
    Buffer.from(dataUrl.split(',')[1], 'base64'));
  console.log(`roi render ${face} ${key}`);
}
await browser.close();
