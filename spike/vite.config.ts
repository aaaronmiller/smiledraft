import { defineConfig } from 'vite';

export default defineConfig({
  // Relative base so the built app also runs from file:// (headless eval
  // without a local HTTP server, which this Chromium build blocks).
  base: './',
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
