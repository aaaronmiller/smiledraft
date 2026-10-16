import { defineConfig } from 'vite';
import path from 'path';

export default defineConfig({
  // Relative base so the built app also runs from file:// (headless eval
  // without a local HTTP server, which this Chromium build blocks).
  base: './',
  resolve: {
    // onnxruntime-web@1.18.0 ships no ESM exports map (main points at the
    // node build); alias to the browser ESM build directly. Pinned at 1.18.0
    // because 1.19+ ship only threaded WASM builds, which need
    // SharedArrayBuffer — unavailable over file:// (crossOriginIsolated=false).
    alias: {
      'onnxruntime-web': path.resolve(__dirname, 'node_modules/onnxruntime-web/dist/esm/ort.wasm.min.js'),
    },
  },
  build: {
    rollupOptions: {
      input: {
        main: 'index.html',
        label: 'label.html',
      },
    },
    outDir: 'dist',
  },
  server: {
    // Dev proxy for the eval API (the bun server also serves dist directly).
    proxy: {
      '/api': 'http://127.0.0.1:8901',
      '/eval': 'http://127.0.0.1:8901',
    },
  },
});
