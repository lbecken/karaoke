#!/usr/bin/env node
// Offline smoke test (Phase 6): download for offline use in Settings, stop the server and cut
// the network, reload, add and process a song, play it, reload and play again. Then checks that
// a step needing a model that is not on the device says so instead of starting. Serves dist/ with
// `vite preview` (run `npm run build` and `npm run fixture` first) and drives headless Chromium.
//
//   node scripts/smoke-offline.mjs [--timeout 20]
import { spawn } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const args = process.argv.slice(2);
const timeout = Number(args[args.indexOf('--timeout') + 1] || 20) * 60_000;
const port = 4181;
const ALLOWED = [/^https:\/\/huggingface\.co\//, /^https:\/\/[a-z0-9.-]+\.hf\.co\//];

const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((resolve, reject) => {
  server.stdout.on('data', (d) => String(d).includes('localhost') && resolve());
  server.on('exit', (code) => reject(new Error(`vite preview exited ${code}`)));
});
const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' } : undefined;
const browser = await chromium.launch({ proxy, args: ['--autoplay-policy=no-user-gesture-required'] });
const context = await browser.newContext({ viewport: { width: 1000, height: 900 } });
const page = await context.newPage();
page.on('dialog', (d) => d.accept());
page.on('console', (m) => m.type() === 'error' && console.log('[console.error]', m.text().slice(0, 300)));
const external = new Set();
let offline = false;
const offlineRequests = new Set();
page.on('request', (r) => {
  const url = r.url();
  if (/^(blob|data):/.test(url)) return;
  if (!url.startsWith(`http://localhost:${port}`)) external.add(url.split('?')[0]);
  if (offline) offlineRequests.add(url.split('?')[0]);
});
page.on('requestfailed', (r) => offline && !/^(blob:)?http:\/\/localhost/.test(r.url()) && console.log('[offline request failed]', r.url().slice(0, 120)));

const dir = mkdtempSync('test-results/smoke-offline-');
mkdirSync(dir, { recursive: true });
const song = `${dir}/morning-light.mp3`;
copyFileSync('test-results/fixture/song-tagged.mp3', song);

const step = (text) => console.log(`[${new Date().toISOString().slice(11, 19)}] ${text}`);
const failures = [];
const check = (ok, text) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${text}`);
  if (!ok) failures.push(text);
};
const base = `http://localhost:${port}/`;
const appCache = () =>
  page.evaluate(
    () =>
      new Promise((resolve) => {
        const channel = new MessageChannel();
        channel.port1.onmessage = (e) => resolve(e.data);
        navigator.serviceWorker.controller.postMessage({ type: 'app-cache' }, [channel.port2]);
      }),
  );
const clockSeconds = async () => {
  const [m, s] = (await page.textContent('.clock')).split('/')[0].trim().split(':').map(Number);
  return m * 60 + s;
};

try {
  // 1. Online: the service worker takes control; download everything ahead in Settings.
  await page.goto(base);
  await page.waitForSelector('#library-title');
  await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 30000 });
  check(await page.evaluate(() => crossOriginIsolated), 'service worker controls the page, which is isolated');

  step('downloading for offline use');
  await page.goto(`${base}#/settings`);
  await page.waitForSelector('.offline-card .offline-list li');
  await page.waitForFunction(() => !document.querySelector('.offline-card')?.textContent.includes('checking'), null, { timeout: 30000 });
  const rows = await page.$$eval('.offline-card .offline-list li', (lis) => lis.map((li) => li.textContent));
  console.log(rows.map((r) => `  · ${r}`).join('\n'));
  check(rows.some((r) => r.startsWith('The app')) && rows.some((r) => r.startsWith('Vocal removal')) && rows.some((r) => /^Lyrics sync \(English, Português \(Brasil\)\)/.test(r)), 'card lists the app, the separation model and the aligner for both song languages');
  const t0 = Date.now();
  const download = await page.$('.offline-card button.primary');
  if (download) await download.click();
  await page.waitForSelector('.offline-card .ok:has-text("Ready for offline use.")', { timeout });
  step(`downloaded in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  const after = await page.$$eval('.offline-card .offline-list li', (lis) => lis.map((li) => li.textContent));
  check(after.filter((r) => !r.includes('optional')).every((r) => r.endsWith('on this device')), 'every required part is on this device');
  const status = await appCache();
  check(status.total > 5 && status.missing === 0, `the app's ${status.total} files are cached (${(status.bytes / 1e6).toFixed(1)} MB, version ${status.version})`);
  await page.screenshot({ path: `${dir}/settings-offline.png`, fullPage: true });

  // 2. Offline: no server, no network.
  step('going offline: server stopped, network cut');
  server.kill();
  await new Promise((r) => server.once('exit', r));
  await context.setOffline(true);
  offline = true;
  await page.goto(base);
  await page.waitForSelector('#library-title');
  check(await page.isVisible('.offline-badge'), 'app opens offline and says so');
  check(await page.evaluate(() => crossOriginIsolated), 'still isolated offline (headers added to cached files)');

  step('adding and processing a song offline');
  await page.goto(`${base}#/add`);
  await page.setInputFiles('#song-file', song);
  await page.waitForSelector('form.card');
  check(!(await page.isVisible('.notice.warn')) && (await page.isEnabled('form.card button[type=submit]')), 'adding is allowed offline when the models are on the device');
  const t1 = Date.now();
  await page.click('form.card button[type=submit]');
  await page.waitForURL(/#\/process\//);
  await page.click('text=While you wait, add the lyrics');
  await page.waitForSelector('#lyrics-text');
  check((await page.isDisabled('text=Search LRCLIB')) && (await page.textContent('form[role=search]')).includes('You are offline'), 'lyrics search disabled offline, with a note');
  await page.fill('#lyrics-text', readFileSync('test-results/fixture/lyrics.txt', 'utf8'));
  await page.click('text=Save and sync');
  await page.waitForURL(/#\/process\//);
  await page.waitForSelector('text=Done. The song is in your library.', { timeout });
  step(`separated and synced offline in ${((Date.now() - t1) / 1000).toFixed(1)} s`);

  await page.click('text=Play now');
  await page.waitForSelector('button.play:not([disabled])', { timeout: 60000 });
  await page.waitForSelector('.lyrics-view');
  await page.click('button.play');
  await page.waitForFunction(() => /0:0[3-9]/.test(document.querySelector('.clock').textContent), null, { timeout: 15000 });
  const line = await page.textContent('.lyrics-view .current');
  await page.click('button.play');
  check(/morning light/i.test(line), `plays offline with synced lyrics ("${line.trim()}" at ${await clockSeconds()} s)`);

  step('reloading offline and playing again');
  await page.reload();
  await page.waitForSelector('.lyrics-view');
  await page.waitForSelector('button.play:not([disabled])', { timeout: 60000 });
  await page.click('button.play');
  await page.waitForFunction(() => /0:0[2-9]/.test(document.querySelector('.clock').textContent), null, { timeout: 15000 });
  await page.click('button.play');
  check((await clockSeconds()) >= 2, 'after an offline reload the song plays again');

  // 3. A model missing offline: adding says why instead of starting; syncing stops with a reason.
  step('removing the models from the device');
  await page.evaluate(() => caches.delete('canta-models-v1'));
  await page.goto(`${base}#/add`);
  await page.setInputFiles('#song-file', song);
  await page.waitForSelector('form.card');
  await page.waitForSelector('.notice.warn');
  check((await page.textContent('.notice.warn')).includes('You are offline') && (await page.isDisabled('form.card button[type=submit]')), 'adding explains that the models must be downloaded first');
  await page.goto(`${base}#/`);
  await page.click('text=Morning Light');
  await page.waitForSelector('text=Edit lyrics');
  await page.click('text=Edit lyrics');
  await page.waitForSelector('#lyrics-text');
  await page.fill('#lyrics-text', readFileSync('test-results/fixture/lyrics.txt', 'utf8').replace('Morning', 'Evening'));
  await page.click('text=Save and sync');
  await page.waitForURL(/#\/(song|process)\//);
  await page.waitForSelector('text=this step needs a model that is not on this device', { timeout: 30000 });
  check(true, `syncing offline without the aligner stops at once with the reason (${page.url().includes('#/song/') ? 'player' : 'process screen'})`);
  check(offlineRequests.size === 0 || [...offlineRequests].every((u) => u.startsWith(`http://localhost:${port}`) || ALLOWED.some((re) => re.test(u))), `offline: no requests to other hosts (${offlineRequests.size} attempted)`);
} catch (error) {
  failures.push(String(error));
  console.log('FAIL', error);
  await page.screenshot({ path: `${dir}/failure.png`, fullPage: true }).catch(() => undefined);
} finally {
  const bad = [...external].filter((u) => !ALLOWED.some((re) => re.test(u)));
  console.log(`External hosts: ${[...new Set([...external].map((u) => new URL(u).host))].join(', ') || 'none'}`);
  check(bad.length === 0, `no requests outside Hugging Face (${bad.slice(0, 3).join(', ')})`);
  await browser.close();
  server.kill();
}
console.log(failures.length ? `\n${failures.length} check(s) failed` : '\nAll offline checks passed');
process.exit(failures.length ? 1 : 0);
