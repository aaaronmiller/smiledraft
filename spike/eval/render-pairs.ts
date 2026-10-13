// Re-render warp variant pairs only (no IoU, no report.json changes).
// Run: bun spike/eval/render-pairs.ts
// REPO resolves from the script location so this works in git worktrees too.
import { readdir } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const DIST = join(REPO, 'spike', 'dist');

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

  const images = (await readdir(join(REPO, 'eval', 'images')))
    .filter((f) => f.endsWith('.jpg'))
    .sort();
  const pairFaces = images.slice(0, 10);
  const variants = [
    { key: 'size-plus', params: { s: 1, g: 0 } },
    { key: 'size-minus', params: { s: -1, g: 0 } },
    { key: 'spacing-open', params: { s: 0, g: 1 } },
    { key: 'spacing-close', params: { s: 0, g: -1 } },
  ];

  const browser = await chromium.launch({
    executablePath: '/opt/meta-chromium/chrome',
    args: ['--enable-unsafe-swiftshader', '--use-gl=swiftshader', '--no-sandbox',
      '--allow-file-access-from-files', '--disable-features=LocalNetworkAccessChecks', '--no-proxy-server'],
  });
  const page = await browser.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
  await page.goto(`file://${DIST}/index.html`);
  await page.waitForFunction(() => (window as any).__spike !== undefined, { timeout: 30000 });
  await page.evaluate(async () => { await (window as any).__spike.init(); });
  console.log('pipeline initialised');

  for (const image of pairFaces) {
    const imageUrl = `file://${REPO}/eval/images/${image}`;
    for (const v of variants) {
      const dataUrl: string = await page.evaluate(
        async ({ imageUrl, params }: { imageUrl: string; params: { s: number; g: number } }) =>
          (window as any).__spike.renderVariant(imageUrl, params),
        { imageUrl, params: v.params }
      );
      const buf = Buffer.from(dataUrl.split(',')[1], 'base64');
      await Bun.write(join(REPO, 'eval', 'pairs', `${image.replace(/\.jpg$/, '')}_${v.key}.png`), buf);
    }
    console.log(`pairs rendered for ${image}`);
  }
  await browser.close();
  if (errors.length) console.log('page errors:', errors.slice(0, 5));
  console.log('done');
}

main().catch((e) => { console.error(e); process.exit(1); });
