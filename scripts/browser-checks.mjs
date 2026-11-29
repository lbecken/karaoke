#!/usr/bin/env node
// Browser checks of modules that need real browser APIs (WebCodecs). Runs the Vite dev server
// and opens tests/browser/*.html in headless Chromium.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const port = 4190;
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((resolve) => server.stdout.on('data', (d) => String(d).includes('localhost') && resolve()));
const browser = await chromium.launch();
let failed = false;
try {
  const page = await browser.newPage();
  page.on('console', (m) => m.type() === 'error' && console.log('[console]', m.text()));
  await page.goto(`http://localhost:${port}/tests/browser/codec.html`);
  await page.waitForFunction(() => document.getElementById('out').textContent !== 'running', null, { timeout: 60000 });
  const result = JSON.parse(await page.textContent('#out'));
  console.log(JSON.stringify(result, null, 1));
  for (const [codec, r] of Object.entries(result)) {
    const worst = Math.max(...r.clickOffsetsMs.map(Math.abs));
    if (worst > 2) {
      console.error(`${codec}: clicks moved by up to ${worst} ms`);
      failed = true;
    }
    if (Math.abs(r.frames / r.sampleRate - r.expectedSeconds) > 0.01) {
      console.error(`${codec}: length ${r.frames / r.sampleRate} s, expected ${r.expectedSeconds} s`);
      failed = true;
    }
  }
} finally {
  await browser.close();
  server.kill();
}
process.exit(failed ? 1 : 0);
