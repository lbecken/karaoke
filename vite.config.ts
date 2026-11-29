import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const version = JSON.parse(readFileSync(resolve(import.meta.dirname, 'package.json'), 'utf8')).version as string;
function commit(): string {
  if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA.slice(0, 7);
  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  } catch {
    return 'dev';
  }
}

// Cross-origin isolation (needed for SharedArrayBuffer, i.e. multi-threaded WASM).
// The dev and preview servers can send the headers directly. GitHub Pages cannot,
// so production relies on public/sw.js (see public/coi.js and DECISIONS.md).
const isolationHeaders = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
};

export default defineConfig({
  // Relative asset URLs: works on GitHub Pages (/<repo>/) and any other static host.
  base: './',
  plugins: [react()],
  resolve: {
    alias: [
      // Use onnxruntime-web's build with an external loader (.mjs) instead of the "bundle"
      // build. In the bundle build, ORT starts its WASM thread workers from its own script
      // URL, which inside a bundled worker is our worker file, so multi-threaded sessions
      // hang. With the external loader the threads load ORT's own .mjs. See DECISIONS.md D3.
      { find: /^onnxruntime-web\/webgpu$/, replacement: resolve(import.meta.dirname, 'node_modules/onnxruntime-web/dist/ort.webgpu.min.mjs') },
    ],
  },
  define: {
    __APP_VERSION__: JSON.stringify(version),
    __APP_COMMIT__: JSON.stringify(commit()),
  },
  server: { headers: isolationHeaders },
  preview: { headers: isolationHeaders },
  build: {
    target: 'es2022',
    sourcemap: true,
    chunkSizeWarningLimit: 4000,
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        bench: resolve(import.meta.dirname, 'bench/index.html'),
      },
    },
  },
  worker: { format: 'es' },
  // Pre-bundling breaks onnxruntime-web's import.meta.url-relative asset lookups.
  optimizeDeps: { exclude: ['onnxruntime-web', '@huggingface/transformers'] },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
