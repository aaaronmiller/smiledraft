// WP-00 spike main page: minimal UI over the pipeline.
import { initPipeline, runPipeline, runToSeed, renderSamAlpha, renderVariant, debugWarpInputs, debugRoiVariant } from './pipeline/pipeline';

const MODEL_URL = new URL('model/face_landmarker.task', document.baseURI).href;
const WASM_URL = new URL('wasm/', document.baseURI).href;
const SAM_ENCODER_URL = new URL('model/sam2-tiny-encoder.onnx', document.baseURI).href;
const SAM_DECODER_URL = new URL('model/sam2-tiny-decoder.onnx', document.baseURI).href;

const fileInput = document.getElementById('file') as HTMLInputElement;
const runBtn = document.getElementById('run') as HTMLButtonElement;
const statusEl = document.getElementById('status')!;
const photoCanvas = document.getElementById('photo') as HTMLCanvasElement;
const previewCanvas = document.getElementById('preview') as HTMLCanvasElement;
const gatesEl = document.getElementById('gates')!;
const timingsEl = document.getElementById('timings')!;
const statsEl = document.getElementById('stats')!;
const sizeInput = document.getElementById('size') as HTMLInputElement;
const spacingInput = document.getElementById('spacing') as HTMLInputElement;
const overlayChk = document.getElementById('overlay') as HTMLInputElement;

let currentUrl: string | null = null;
let currentAlpha: { data: Float32Array; w: number; h: number } | null = null;
let renderTimer: number | null = null;

async function boot() {
  try {
    await initPipeline(MODEL_URL, WASM_URL);
    statusEl.textContent = 'Models ready. Choose a photo.';
    runBtn.disabled = false;
  } catch (e) {
    statusEl.textContent = 'Model load failed: ' + (e as Error).message;
  }
}

fileInput.addEventListener('change', () => {
  const f = fileInput.files?.[0];
  if (!f) return;
  if (currentUrl) URL.revokeObjectURL(currentUrl);
  currentUrl = URL.createObjectURL(f);
  const img = new Image();
  img.onload = () => {
    photoCanvas.width = img.naturalWidth;
    photoCanvas.height = img.naturalHeight;
    photoCanvas.getContext('2d')!.drawImage(img, 0, 0);
    previewCanvas.width = img.naturalWidth;
    previewCanvas.height = img.naturalHeight;
    previewCanvas.getContext('2d')!.drawImage(img, 0, 0);
  };
  img.src = currentUrl;
});

runBtn.addEventListener('click', async () => {
  if (!currentUrl) return;
  statusEl.textContent = 'Running pipeline…';
  runBtn.disabled = true;
  try {
    const res = await runPipeline(currentUrl);
    currentAlpha = { data: res.alpha, w: res.analysisW, h: res.analysisH };
    gatesEl.innerHTML = res.gates.length
      ? res.gates.map((g) => `<div class="${g.severity}">${g.code}: ${g.detail}</div>`).join('')
      : '<div class="ok">All gates passed.</div>';
    timingsEl.innerHTML =
      '<table>' +
      Object.entries(res.timings).map(([k, v]) => `<tr><td>${k}</td><td>${v.toFixed(0)}</td></tr>`).join('') +
      '</table>';
    statsEl.innerHTML =
      `confidence: ${res.confidence.toFixed(3)}<br>` +
      `source: ${res.source}<br>` +
      `arches: ${res.arch.arches}<br>` +
      `divisions upper: ${res.divisions.upper.length}, lower: ${res.divisions.lower.length}<br>` +
      `division confidence: ${res.divisions.confidence.toFixed(2)}<br>` +
      `seed fraction: ${(res.seedStats.seedFraction * 100).toFixed(1)}%`;
    statusEl.textContent = 'Done.';
    scheduleRender();
  } catch (e: unknown) {
    const err = e as { gates?: Array<{ code: string; severity: string; detail: string }>; message: string };
    statusEl.textContent = 'Failed: ' + err.message;
    if (err.gates) {
      gatesEl.innerHTML = err.gates.map((g) => `<div class="${g.severity}">${g.code}: ${g.detail}</div>`).join('');
    }
  } finally {
    runBtn.disabled = false;
  }
});

function scheduleRender() {
  if (renderTimer) clearTimeout(renderTimer);
  renderTimer = window.setTimeout(render, 120);
}

async function render() {
  if (!currentUrl) return;
  const s = parseFloat(sizeInput.value);
  const g = parseFloat(spacingInput.value);
  (document.getElementById('sizeV') as HTMLElement).textContent = s.toFixed(2);
  (document.getElementById('spacingV') as HTMLElement).textContent = g.toFixed(2);
  const url = await renderVariant(currentUrl, { s, g });
  const img = new Image();
  img.onload = () => {
    const ctx = previewCanvas.getContext('2d')!;
    ctx.drawImage(img, 0, 0, previewCanvas.width, previewCanvas.height);
    if (overlayChk.checked && currentAlpha) drawOverlay(ctx);
  };
  img.src = url;
}

function drawOverlay(ctx: CanvasRenderingContext2D) {
  if (!currentAlpha) return;
  const { data, w, h } = currentAlpha;
  const sx = photoCanvas.width / w, sy = photoCanvas.height / h;
  ctx.save();
  ctx.strokeStyle = '#8FD3C1';
  ctx.lineWidth = 2;
  // Marching-squares-lite: stroke pixels where alpha crosses 0.5.
  ctx.beginPath();
  for (let y = 0; y < h - 1; y += 2) {
    for (let x = 0; x < w - 1; x += 2) {
      const a = data[y * w + x] > 0.5;
      const b = data[y * w + x + 1] > 0.5;
      const c = data[(y + 1) * w + x] > 0.5;
      if (a !== b || a !== c) {
        ctx.rect(x * sx, y * sy, sx * 2, sy * 2);
      }
    }
  }
  ctx.stroke();
  ctx.restore();
}

sizeInput.addEventListener('input', scheduleRender);
spacingInput.addEventListener('input', scheduleRender);
overlayChk.addEventListener('change', scheduleRender);

// Headless eval hooks.
(window as unknown as { __spike: unknown }).__spike = {
  init: () => initPipeline(MODEL_URL, WASM_URL, SAM_ENCODER_URL, SAM_DECODER_URL),
  runPipeline,
  runToSeed,
  renderSamAlpha,
  renderVariant,
  debugWarp: debugWarpInputs,
  debugRoiVariant,
  setImage: (url: string) => { currentUrl = url; },
};

boot();
