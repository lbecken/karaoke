import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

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

/**
 * Writes the app's file list and a hash of their contents into dist/sw.js, so the service worker
 * can cache the app for offline use (public/sw.js, DECISIONS.md D39). Source maps are left out.
 */
function precacheManifest(): Plugin {
  let outDir = 'dist';
  return {
    name: 'canta-precache-manifest',
    apply: 'build',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      const files: string[] = [];
      const walk = (dir: string) => {
        for (const name of readdirSync(dir).sort()) {
          const path = join(dir, name);
          if (statSync(path).isDirectory()) walk(path);
          else files.push(relative(outDir, path).split('\\').join('/'));
        }
      };
      walk(outDir);
      const precached = files.filter((f) => f !== 'sw.js' && !f.endsWith('.map'));
      const hash = createHash('sha256');
      let bytes = 0;
      for (const file of precached) {
        const data = readFileSync(join(outDir, file));
        bytes += data.byteLength;
        hash.update(file).update('\0').update(data);
      }
      const build = { version: hash.digest('hex').slice(0, 12), files: precached, bytes };
      const swPath = join(outDir, 'sw.js');
      const sw = readFileSync(swPath, 'utf8');
      if (!sw.includes('const BUILD = null;')) throw new Error('public/sw.js: BUILD placeholder not found');
      writeFileSync(swPath, sw.replace('const BUILD = null;', `const BUILD = ${JSON.stringify(build)};`));
    },
  };
}

export default defineConfig({
  // Relative asset URLs: works on GitHub Pages (/<repo>/) and any other static host.
  base: './',
  plugins: [react(), precacheManifest()],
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
