#!/usr/bin/env node
// App smoke test (Phase 1): add a song → remove vocals → library → play; an interrupted run and
// lyrics-only mode; language switch; delete. Serves dist/ with `vite preview` (run
// `npm run build` and `npm run fixture` first) and drives headless Chromium.
//
//   node scripts/smoke-app.mjs [--webgpu-flags] [--timeout 20]
import { spawn } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync } from 'node:fs';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const args = process.argv.slice(2);
const timeout = Number(args[args.indexOf('--timeout') + 1] || 20) * 60_000;
const port = 4180;
const ALLOWED = [/^https:\/\/huggingface\.co\//, /^https:\/\/[a-z0-9.-]+\.hf\.co\//];

const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((resolve, reject) => {
  server.stdout.on('data', (d) => String(d).includes('localhost') && resolve());
  server.on('exit', (code) => reject(new Error(`vite preview exited ${code}`)));
});
const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' } : undefined;
const browser = await chromium.launch({ proxy, args: ['--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage();
page.on('dialog', (d) => d.accept());
page.on('console', (m) => m.type() === 'error' && console.log('[console.error]', m.text().slice(0, 300)));
const external = new Set();
page.on('request', (r) => {
  const url = r.url();
  if (!url.startsWith(`http://localhost:${port}`) && !/^(blob|data):/.test(url)) external.add(url.split('?')[0]);
});

const dir = mkdtempSync('test-results/smoke-app-');
mkdirSync(dir, { recursive: true });
const songA = `${dir}/untitled-track.mp3`;
const songB = `${dir}/Second Song.mp3`;
copyFileSync('test-results/fixture/song-tagged.mp3', songA);
copyFileSync('test-results/fixture/song.mp3', songB);

const step = (text) => console.log(`[${new Date().toISOString().slice(11, 19)}] ${text}`);
const failures = [];
const check = (ok, text) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${text}`);
  if (!ok) failures.push(text);
};
const base = `http://localhost:${port}/`;

async function addSong(file) {
  await page.goto(`${base}#/add`);
  await page.setInputFiles('#song-file', file);
  await page.waitForSelector('form.card');
}

try {
  await page.goto(base);
  await page.waitForSelector('#library-title');
  check((await page.textContent('#library-title')) === 'Your songs', 'library opens in English');

  // 1. Add → process → play
  step('adding song A');
  await addSong(songA);
  const title = await page.inputValue('form.card input >> nth=0');
  const artist = await page.inputValue('form.card input >> nth=1');
  check(title === 'Morning Light' && artist === 'Canta Fixture Band', `title/artist from ID3 tags (${title} / ${artist})`);
  const notice = await page.textContent('.notice');
  check(/remove the vocals/.test(notice), `karaoke mode offered (${notice.slice(0, 80)}…)`);
  const t0 = Date.now();
  await page.click('form.card button[type=submit]');
  await page.waitForURL(/#\/process\//);
  step('processing…');
  await page.waitForSelector('text=Done. The song is in your library.', { timeout });
  step(`processed in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  const stored = await page.evaluate(
    () =>
      new Promise((resolve) => {
        const req = indexedDB.open('canta');
        req.onsuccess = () => {
          const all = req.result.transaction('songs').objectStore('songs').getAll();
          all.onsuccess = () => resolve(all.result.map((s) => ({ title: s.title, status: s.status, files: s.files, stage: s.stages.separate })));
        };
      }),
  );
  const a = stored.find((s) => s.title === 'Morning Light');
  check(a?.status === 'ready' && a.files.instrumental?.codec === 'opus' && a.files.vocals?.codec === 'opus', `stems stored as Opus (${a?.files.instrumental?.bytes} + ${a?.files.vocals?.bytes} bytes)`);
  step(`separate: ${a?.stage?.modelId} on ${a?.stage?.backend}, ${Math.round(a?.stage?.ms ?? 0)} ms`);

  await page.click('text=Play now');
  await page.waitForSelector('button.play:not([disabled])', { timeout: 60000 });
  await page.click('button.play');
  await page.waitForTimeout(2500);
  const clock = await page.textContent('.clock');
  await page.click('button.play');
  const played = Number(clock.split('/')[0].split(':')[1]);
  check(played >= 1, `player advances with the audio clock (${clock.trim()})`);
  await page.click('button[aria-label="Forward 5 seconds"]');
  const jumped = Number((await page.textContent('.clock')).split('/')[0].split(':')[1]);
  check(jumped >= played + 4, `+5 s jumps forward (${played} → ${jumped})`);
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press('Space');
  await page.waitForTimeout(300);
  check((await page.textContent('button.play')) === 'Pause', 'Space starts playback');
  await page.keyboard.press('Space');
  check(await page.isVisible('text=Guide vocal'), 'guide-vocal slider shown in karaoke mode');

  // 2. Cancel, then an interrupted run → lyrics-only. Song B is added by dropping the file.
  step('dropping song B, then cancelling');
  await page.goto(`${base}#/add`);
  await page.waitForSelector('.dropzone');
  const bytes = [...(await import('node:fs')).readFileSync(songB)];
  await page.evaluate((data) => {
    const transfer = new DataTransfer();
    transfer.items.add(new File([new Uint8Array(data)], 'Second Song.mp3', { type: 'audio/mpeg' }));
    window.dispatchEvent(new DragEvent('drop', { dataTransfer: transfer, bubbles: true, cancelable: true }));
  }, bytes);
  await page.waitForSelector('form.card');
  check((await page.inputValue('form.card input >> nth=0')) === 'Second Song', 'dropped file opens the add form');
  await page.click('form.card button[type=submit]');
  await page.waitForSelector('text=Removing the vocals', { timeout: 60000 });
  await page.click('text=Cancel');
  await page.waitForSelector('text=Processing cancelled', { timeout: 30000 });
  check(await page.isVisible('text=Try again'), 'cancel stops processing and offers Try again');
  step('trying again, then reloading mid-run');
  await page.click('text=Try again');
  await page.waitForSelector('text=Removing the vocals', { timeout: 60000 });
  await page.waitForFunction(() => /Removing the vocals ·|Loading the model/.test(document.body.innerText), null, { timeout: 120000 });
  await page.reload();
  await page.waitForSelector('text=Processing stopped', { timeout: 30000 });
  check(await page.isVisible('text=Try again'), 'interrupted run offers Try again');
  check(await page.isVisible('text=Use lyrics-only mode'), 'interrupted run offers lyrics-only mode');
  await page.click('text=Use lyrics-only mode');
  await page.waitForURL(/#\/song\//);
  await page.waitForSelector('button.play:not([disabled])', { timeout: 60000 });
  check(await page.isVisible('text=Lyrics-only mode'), 'lyrics-only note shown');
  check(!(await page.isVisible('text=Guide vocal')), 'no guide-vocal slider in lyrics-only mode');
  await page.click('button.play');
  await page.waitForTimeout(1500);
  const clockB = await page.textContent('.clock');
  await page.click('button.play');
  check(Number(clockB.split('/')[0].split(':')[1]) >= 1, `lyrics-only playback advances (${clockB.trim()})`);

  // 3. Library, language, delete
  await page.goto(base);
  await page.waitForSelector('.song');
  const rows = await page.$$eval('.song', (els) => els.map((e) => e.innerText.replace(/\s+/g, ' ')));
  console.log('library rows:', rows);
  check(rows.length === 2 && rows.some((r) => /Lyrics only/.test(r)) && rows.some((r) => /Karaoke/.test(r)), 'library lists both songs with their modes');
  await page.goto(`${base}#/settings`);
  await page.selectOption('select >> nth=0', 'pt-BR');
  await page.waitForSelector('text=Configurações');
  check(await page.isVisible('nav >> text=Biblioteca'), 'interface switches to Brazilian Portuguese');
  await page.goto(base);
  await page.waitForSelector('#library-title');
  for (let i = 0; i < 2; i++) {
    await page.click('.song-actions button.quiet >> nth=0');
    await page.waitForTimeout(300);
  }
  await page.waitForSelector('.empty');
  check(true, 'songs deleted');
  await page.screenshot({ path: `${dir}/library-empty-pt.png` });
} catch (error) {
  failures.push(String(error));
  console.error('Smoke test error:', error);
  await page.screenshot({ path: `${dir}/failure.png` }).catch(() => {});
} finally {
  const bad = [...external].filter((u) => !ALLOWED.some((re) => re.test(u)));
  console.log(`External hosts: ${[...new Set([...external].map((u) => new URL(u).host))].join(', ') || 'none'}`);
  if (bad.length) failures.push(`requests outside the allowed hosts: ${bad.join(', ')}`);
  await browser.close();
  server.kill();
}
console.log(failures.length ? `\n${failures.length} FAILED:\n- ${failures.join('\n- ')}` : '\nAll app smoke checks passed');
process.exit(failures.length ? 1 : 0);
