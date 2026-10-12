// Smoke test: run the pipeline on one image headless via file://.
import { chromium } from 'playwright';

const DIST = '/home/hatch/workspace/repos/smiledraft/spike/dist';
const IMG = '/home/hatch/workspace/repos/smiledraft/eval/images/synthetic-01.jpg';

const browser = await chromium.launch({
  executablePath: '/opt/meta-chromium/chrome',
  args: [
    '--enable-unsafe-swiftshader', '--use-gl=swiftshader', '--no-sandbox',
    '--allow-file-access-from-files',
  ],
});
const page = await browser.newPage();
page.on('console', (m) => console.log('[page]', m.type(), m.text().slice(0, 200)));
page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 300)));
await page.goto(`file://${DIST}/index.html`);
await page.waitForFunction(
  () => (window as unknown as { __spike?: unknown }).__spike !== undefined,
  { timeout: 30000 }
);
console.log('initialising…');
await page.evaluate(async () => {
  await (window as unknown as { __spike: { init: () => Promise<void> } }).__spike.init();
});
console.log('running pipeline…');
const res = await page.evaluate(async (imgUrl: string) => {
  const spike = (window as unknown as {
    __spike: {
      runPipeline: (u: string) => Promise<{
        ok: boolean;
        gates: Array<{ code: string; severity: string }>;
        timings: Record<string, number>;
        confidence: number;
        debug: Record<string, number | string | boolean>;
        seedStats: { seedFraction: number };
        divisions: { upper: number[]; lower: number[]; confidence: number };
      }>;
    };
  }).__spike;
  return spike.runPipeline(imgUrl);
}, `file://${IMG}`);
console.log('ok:', res.ok);
console.log('gates:', JSON.stringify(res.gates));
console.log('timings:', JSON.stringify(res.timings));
console.log('confidence:', res.confidence);
console.log('debug:', JSON.stringify(res.debug));
console.log('seedFraction:', res.seedStats.seedFraction);
console.log('divisions:', res.divisions.upper.length, 'upper,', res.divisions.lower.length, 'lower, conf', res.divisions.confidence.toFixed(2));
await browser.close();
