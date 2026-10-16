// WP-00 eval static server.
// Serves spike/dist (or spike/ in dev), /eval/* assets, and the labelling API.
// Run: bun eval/server.ts [port]
import { readdir } from 'node:fs/promises';
import { join, extname } from 'node:path';

const PORT = parseInt(process.argv[2] || '8901', 10);
const REPO = new URL('../../', import.meta.url).pathname.replace(/\/$/, '');
const SPIKE_DIST = join(REPO, 'spike', 'dist');
const SPIKE_SRC = join(REPO, 'spike');

const MIME: Record<string, string> = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.json': 'application/json', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.wasm': 'application/wasm',
  '.task': 'application/octet-stream', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
};

async function serveFile(path: string): Promise<Response | null> {
  try {
    const f = Bun.file(path);
    if (!(await f.exists())) return null;
    return new Response(f, {
      headers: {
        'Content-Type': MIME[extname(path)] || 'application/octet-stream',
        // Needed for WASM threads / SharedArrayBuffer if ever used.
        'Cross-Origin-Opener-Policy': 'same-origin',
        'Cross-Origin-Embedder-Policy': 'require-corp',
      },
    });
  } catch {
    return null;
  }
}

const server = Bun.serve({
  port: PORT,
  async fetch(req) {
    const url = new URL(req.url);
    const p = decodeURIComponent(url.pathname);

    // --- API ---
    if (p === '/api/images' && req.method === 'GET') {
      const files = (await readdir(join(REPO, 'eval', 'images')))
        .filter((f) => f.endsWith('.jpg'))
        .sort();
      return Response.json(files);
    }
    if (p === '/api/pairs' && req.method === 'GET') {
      const { readFile } = await import('node:fs/promises');
      try {
        const manifest = JSON.parse(
          await readFile(join(REPO, 'eval', 'pairs', 'manifest.json'), 'utf8')
        );
        return Response.json(manifest);
      } catch {
        return Response.json([]);
      }
    }
    if (p === '/api/labels' && req.method === 'POST') {
      const body = (await req.json()) as { name: string; data: unknown };
      if (!/^[a-zA-Z0-9._-]+\.json$/.test(body.name)) {
        return new Response('bad name', { status: 400 });
      }
      await Bun.write(join(REPO, 'eval', 'labels', body.name), JSON.stringify(body.data, null, 2));
      return Response.json({ ok: true });
    }
    const labelGet = p.match(/^\/api\/labels\/([a-zA-Z0-9._-]+\.json)$/);
    if (labelGet && req.method === 'GET') {
      const r = await serveFile(join(REPO, 'eval', 'labels', labelGet[1]));
      return r ?? new Response('not found', { status: 404 });
    }
    if (p === '/api/ratings' && req.method === 'POST') {
      const body = (await req.json()) as { name: string; data: unknown };
      if (!/^[a-zA-Z0-9._-]+\.json$/.test(body.name)) {
        return new Response('bad name', { status: 400 });
      }
      await Bun.write(join(REPO, 'eval', 'ratings', body.name), JSON.stringify(body.data, null, 2));
      return Response.json({ ok: true });
    }

    // --- Static ---
    if (p.startsWith('/eval/')) {
      const r = await serveFile(join(REPO, p));
      if (r) return r;
    }
    if (p.startsWith('/wasm/')) {
      const r = await serveFile(join(SPIKE_DIST, '..', 'public', p));
      if (r) return r;
    }
    // label.html / index.html routes
    if (p === '/label.html' || p === '/label') {
      const r = (await serveFile(join(SPIKE_DIST, 'label.html'))) ?? (await serveFile(join(SPIKE_SRC, 'label.html')));
      if (r) return r;
    }
    let r = await serveFile(join(SPIKE_DIST, p === '/' ? 'index.html' : p.slice(1)));
    if (r) return r;
    // Fallback to spike source dir (dev without build).
    r = await serveFile(join(SPIKE_SRC, p === '/' ? 'index.html' : p.slice(1)));
    if (r) return r;
    return new Response('not found', { status: 404 });
  },
});

console.log(`eval server on http://127.0.0.1:${server.port}`);
