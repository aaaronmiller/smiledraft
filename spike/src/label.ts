// WP-00 labelling helper: draw teeth polygons, save to eval/labels/;
// rate before/after pairs to eval/ratings/.
import type { LabelFile } from './pipeline/types';

const imgSelect = document.getElementById('imgSelect') as HTMLSelectElement;
const archSelect = document.getElementById('archSelect') as HTMLSelectElement;
const canvas = document.getElementById('labelCanvas') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;
const statusEl = document.getElementById('status')!;
const ptCountEl = document.getElementById('ptCount')!;

const tabOutline = document.getElementById('tabOutline')!;
const tabRate = document.getElementById('tabRate')!;
const viewOutline = document.getElementById('viewOutline')!;
const viewRate = document.getElementById('viewRate')!;

tabOutline.addEventListener('click', () => {
  tabOutline.classList.add('active'); tabRate.classList.remove('active');
  viewOutline.style.display = ''; viewRate.style.display = 'none';
});
tabRate.addEventListener('click', () => {
  tabRate.classList.add('active'); tabOutline.classList.remove('active');
  viewRate.style.display = ''; viewOutline.style.display = 'none';
  loadPairs();
});

// ---------- Outline mode ----------
let imgW = 0, imgH = 0;
let displayScale = 1;
const polys: Record<'upper' | 'lower', Array<[number, number]>> = { upper: [], lower: [] };
let current: Array<[number, number]> = [];

async function loadImages() {
  const res = await fetch('/api/images');
  const files: string[] = await res.json();
  imgSelect.innerHTML = files.map((f) => `<option value="${f}">${f}</option>`).join('');
  if (files.length) loadImage(files[0]);
}

function loadImage(name: string) {
  const img = new Image();
  img.onload = () => {
    imgW = img.naturalWidth; imgH = img.naturalHeight;
    const maxW = 900;
    displayScale = Math.min(1, maxW / imgW);
    canvas.width = Math.round(imgW * displayScale);
    canvas.height = Math.round(imgH * displayScale);
    polys.upper = []; polys.lower = [];
    current = [];
    redraw(img);
    canvas.dataset.loaded = '1';
    (canvas as unknown as { _img: HTMLImageElement })._img = img;
    // Try to load an existing label.
    fetch(`/api/labels/${name.replace(/\.jpg$/, '.json')}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((label: LabelFile | null) => {
        if (label) {
          polys.upper = label.teeth.find((t) => t.arch === 'upper')?.points ?? [];
          polys.lower = label.teeth.find((t) => t.arch === 'lower')?.points ?? [];
          redraw(img);
          statusEl.textContent = 'Loaded existing label.';
        }
      })
      .catch(() => {});
  };
  img.src = `/eval/images/${name}`;
}

function redraw(img?: HTMLImageElement) {
  const im = img ?? (canvas as unknown as { _img?: HTMLImageElement })._img;
  if (!im) return;
  ctx.drawImage(im, 0, 0, canvas.width, canvas.height);
  for (const arch of ['upper', 'lower'] as const) {
    drawPoly(polys[arch], arch === 'upper' ? '#8FD3C1' : '#E5B45C');
  }
  drawPoly(current, '#E58C9B');
  ptCountEl.textContent = `${polys.upper.length + polys.lower.length + current.length} points`;
}

function drawPoly(pts: Array<[number, number]>, color: string) {
  if (!pts.length) return;
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  pts.forEach(([x, y], i) => {
    const dx = x * displayScale, dy = y * displayScale;
    if (i === 0) ctx.moveTo(dx, dy);
    else ctx.lineTo(dx, dy);
    ctx.fillRect(dx - 2, dy - 2, 4, 4);
  });
  if (pts.length > 2) ctx.closePath();
  ctx.stroke();
}

canvas.addEventListener('click', (e) => {
  const r = canvas.getBoundingClientRect();
  const x = (e.clientX - r.left) / displayScale;
  const y = (e.clientY - r.top) / displayScale;
  current.push([Math.round(x), Math.round(y)]);
  redraw();
});

canvas.addEventListener('dblclick', (e) => {
  e.preventDefault();
  closePoly();
});

document.addEventListener('keydown', (e) => {
  if (viewOutline.style.display === 'none') return;
  if (e.key === 'Enter') closePoly();
});

function closePoly() {
  if (current.length >= 3) {
    const arch = archSelect.value as 'upper' | 'lower';
    polys[arch] = current;
    current = [];
    redraw();
  }
}

(document.getElementById('undoPt') as HTMLButtonElement).addEventListener('click', () => {
  if (current.length) current.pop();
  else {
    const arch = archSelect.value as 'upper' | 'lower';
    polys[arch].pop();
  }
  redraw();
});
(document.getElementById('clearPoly') as HTMLButtonElement).addEventListener('click', () => {
  const arch = archSelect.value as 'upper' | 'lower';
  polys[arch] = [];
  current = [];
  redraw();
});
imgSelect.addEventListener('change', () => loadImage(imgSelect.value));

(document.getElementById('saveLabel') as HTMLButtonElement).addEventListener('click', async () => {
  closePoly();
  const name = imgSelect.value;
  const label: LabelFile = {
    image: name,
    width: imgW,
    height: imgH,
    synthetic: true,
    labelledBy: 'agent (Muse subagent, by-eye via helper)',
    teeth: (['upper', 'lower'] as const)
      .filter((a) => polys[a].length >= 3)
      .map((a) => ({ arch: a, points: polys[a] })),
    notes: 'Synthetic face; agent-produced label = self-consistency signal only.',
  };
  const res = await fetch('/api/labels', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: name.replace(/\.jpg$/, '.json'), data: label }),
  });
  statusEl.textContent = res.ok ? `Saved ${name} label.` : `Save failed: ${res.status}`;
});

// ---------- Rate mode ----------
const pairSelect = document.getElementById('pairSelect') as HTMLSelectElement;
const pairGrid = document.getElementById('pairGrid')!;
const rateBtns = document.getElementById('rateBtns')!;
const rateStatus = document.getElementById('rateStatus')!;

interface PairSet {
  image: string;
  variants: Array<{ key: string; label: string; file: string }>;
}

let pairSets: PairSet[] = [];
const ratings: Record<string, Record<string, 'acceptable' | 'unacceptable'>> = {};

async function loadPairs() {
  if (pairSets.length) return;
  const res = await fetch('/api/pairs');
  pairSets = await res.json();
  pairSelect.innerHTML = pairSets.map((p, i) => `<option value="${i}">${p.image}</option>`).join('');
  if (pairSets.length) showPair(0);
}

function showPair(i: number) {
  const set = pairSets[i];
  pairGrid.innerHTML = '';
  rateBtns.innerHTML = '';
  for (const v of set.variants) {
    const fig = document.createElement('figure');
    const img = document.createElement('img');
    img.src = `/eval/pairs/${v.file}`;
    img.alt = v.label;
    const cap = document.createElement('figcaption');
    cap.textContent = v.label;
    fig.appendChild(img);
    fig.appendChild(cap);
    pairGrid.appendChild(fig);

    const wrap = document.createElement('div');
    const lab = document.createElement('span');
    lab.textContent = v.label + ': ';
    const ok = document.createElement('button');
    ok.className = 'action';
    ok.textContent = 'Acceptable';
    ok.dataset.variant = v.key;
    ok.dataset.verdict = 'acceptable';
    const no = document.createElement('button');
    no.className = 'action';
    no.textContent = 'Unacceptable';
    no.dataset.variant = v.key;
    no.dataset.verdict = 'unacceptable';
    const mark = (b: HTMLButtonElement) => {
      const r = ratings[set.image] ?? (ratings[set.image] = {});
      r[v.key] = b.dataset.verdict as 'acceptable' | 'unacceptable';
      ok.style.outline = r[v.key] === 'acceptable' ? '3px solid #8FD3C1' : '';
      no.style.outline = r[v.key] === 'unacceptable' ? '3px solid #E58C9B' : '';
      updateRateStatus();
    };
    ok.addEventListener('click', () => mark(ok));
    no.addEventListener('click', () => mark(no));
    const cur = ratings[set.image]?.[v.key];
    if (cur === 'acceptable') ok.style.outline = '3px solid #8FD3C1';
    if (cur === 'unacceptable') no.style.outline = '3px solid #E58C9B';
    wrap.appendChild(lab); wrap.appendChild(ok); wrap.appendChild(no);
    rateBtns.appendChild(wrap);
  }
  updateRateStatus();
}

function updateRateStatus() {
  const done = Object.keys(ratings).length;
  rateStatus.textContent = `${done}/${pairSets.length} faces rated.`;
  if (done === pairSets.length && pairSets.length) {
    rateStatus.innerHTML += ' <button class="action" id="saveRatings">Save all ratings</button>';
    (document.getElementById('saveRatings') as HTMLButtonElement).addEventListener('click', saveRatings);
  }
}

async function saveRatings() {
  const res = await fetch('/api/ratings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'ratings.json',
      data: {
        ratedBy: 'agent (Muse subagent, by-eye via helper)',
        synthetic: true,
        note: 'Ratings of synthetic-face variants = plausibility signal only.',
        ratings,
      },
    }),
  });
  rateStatus.textContent = res.ok ? 'Ratings saved.' : `Save failed: ${res.status}`;
}

pairSelect.addEventListener('change', () => showPair(parseInt(pairSelect.value, 10)));

// Only try the API when served over http(s); on file:// the headless hooks drive it.
if (location.protocol.startsWith('http')) {
  loadImages();
}

// Headless labelling hook (for the agent annotator: points are chosen by eye
// from the image; the helper handles display mapping; Node writes the file).
(window as unknown as { __label: unknown }).__label = {
  setPolygon: (arch: 'upper' | 'lower', points: Array<[number, number]>) => {
    polys[arch] = points;
    const im = (canvas as unknown as { _img?: HTMLImageElement })._img;
    if (im) redraw(im);
  },
  loadImageUrl: (url: string, name: string) => {
    imgSelect.innerHTML = `<option value="${name}">${name}</option>`;
    // Bypass the /eval/images prefix: load directly.
    const img = new Image();
    img.onload = () => {
      imgW = img.naturalWidth; imgH = img.naturalHeight;
      const maxW = 900;
      displayScale = Math.min(1, maxW / imgW);
      canvas.width = Math.round(imgW * displayScale);
      canvas.height = Math.round(imgH * displayScale);
      polys.upper = []; polys.lower = [];
      current = [];
      (canvas as unknown as { _img: HTMLImageElement })._img = img;
      redraw(img);
    };
    img.src = url;
    return new Promise<void>((resolve) => {
      const check = () => {
        if ((canvas as unknown as { _img?: HTMLImageElement })._img?.complete &&
            (canvas as unknown as { _img?: HTMLImageElement })._img?.naturalWidth) resolve();
        else setTimeout(check, 100);
      };
      check();
    });
  },
  getLabelJson: () => {
    const name = imgSelect.value;
    const label: LabelFile = {
      image: name,
      width: imgW,
      height: imgH,
      synthetic: true,
      labelledBy: 'agent (Muse subagent, by-eye via helper)',
      teeth: (['upper', 'lower'] as const)
        .filter((a) => polys[a].length >= 3)
        .map((a) => ({ arch: a, points: polys[a] })),
      notes: 'Synthetic face; agent-produced label = self-consistency signal only.',
    };
    return label;
  },
  loadImage,
  imageSize: () => ({ w: imgW, h: imgH }),
};
