#!/usr/bin/env node
// App smoke test (Phase 1): add a song → remove vocals → library → play; an interrupted run and
// lyrics-only mode; language switch; delete. Serves dist/ with `vite preview` (run
// `npm run build` and `npm run fixture` first) and drives headless Chromium.
//
//   node scripts/smoke-app.mjs [--webgpu-flags] [--timeout 20]
import { spawn } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const args = process.argv.slice(2);
const timeout = Number(args[args.indexOf('--timeout') + 1] || 20) * 60_000;
const port = 4180;
const ALLOWED = [/^https:\/\/huggingface\.co\//, /^https:\/\/[a-z0-9.-]+\.hf\.co\//, /^https:\/\/lrclib\.net\/api\//];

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
  step('processing; adding lyrics while the vocals are removed');
  await page.click('text=While you wait, add the lyrics');
  await page.waitForSelector('#lyrics-text');
  check((await page.inputValue('form[role=search] input')).includes('Morning Light'), 'lyrics search prefilled with title and artist');
  await page.fill('form[role=search] input', 'Sailing Christopher Cross');
  await page.click('text=Search LRCLIB');
  await page.waitForSelector('.results li', { timeout: 30000 });
  const resultCount = await page.$$eval('.results li', (lis) => lis.length);
  await page.click('.results li button >> nth=0');
  const fromLrclib = await page.inputValue('#lyrics-text');
  check(resultCount > 0 && /\[\d\d:\d\d/.test(fromLrclib), `LRCLIB search shows results and fills synced lyrics (${resultCount} results)`);
  await page.fill('#lyrics-text', readFileSync('test-results/fixture/lyrics.txt', 'utf8'));
  check((await page.inputValue('#lyrics-text + * select, form:not([role]) select')) === 'en', 'song language detected as English');
  await page.click('text=Save and sync');
  await page.waitForURL(/#\/process\//);
  await page.waitForSelector('text=Done. The song is in your library.', { timeout });
  step(`separated and synced in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  const stored = await page.evaluate(
    () =>
      new Promise((resolve) => {
        const req = indexedDB.open('canta');
        req.onsuccess = () => {
          const all = req.result.transaction('songs').objectStore('songs').getAll();
          all.onsuccess = () => resolve(all.result.map((s) => ({ title: s.title, status: s.status, files: s.files, stage: s.stages.separate, align: s.stages.align, lyrics: s.lyrics })));
        };
      }),
  );
  const a = stored.find((s) => s.title === 'Morning Light');
  check(a?.status === 'ready' && a.files.instrumental?.codec === 'opus' && a.files.vocals?.codec === 'opus', `stems stored as Opus (${a?.files.instrumental?.bytes} + ${a?.files.vocals?.bytes} bytes)`);
  check(a?.align?.status === 'done' && a.files.timing?.bytes > 0 && a.lyrics?.language === 'en', `lyrics kept through separation and aligned (${a?.align?.modelId}, ${Math.round(a?.align?.ms ?? 0)} ms)`);
  step(`separate: ${a?.stage?.modelId} on ${a?.stage?.backend}, ${Math.round(a?.stage?.ms ?? 0)} ms`);

  await page.click('text=Play now');
  await page.waitForSelector('button.play:not([disabled])', { timeout: 60000 });
  await page.waitForSelector('.lyrics-view');
  await page.click('button.play');
  await page.waitForFunction(() => /0:0[3-9]/.test(document.querySelector('.clock').textContent), null, { timeout: 15000 });
  const lineAt3 = await page.textContent('.lyrics-view .current');
  const fills = await page.$$eval('.lyrics-view .current .syl', (ws) => ws.map((w) => w.style.getPropertyValue('--fill')));
  const clock = await page.textContent('.clock');
  await page.click('button.play');
  const played = Number(clock.split('/')[0].split(':')[1]);
  check(played >= 1, `player advances with the audio clock (${clock.trim()})`);
  check(/morning light/i.test(lineAt3), `line 1 shown at ${clock.split('/')[0].trim()} ("${lineAt3.trim()}")`);
  check(fills.some((f) => f === '100.0%') && fills.some((f) => f !== '100.0%'), `words fill as they are sung (${fills.join(' ')})`);
  const seekTo = async (t) =>
    page.evaluate((value) => {
      const el = document.querySelector('.transport input[type=range]');
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(value));
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }, t);
  await seekTo(7.9);
  await page.waitForTimeout(200);
  const lineAt8 = await page.textContent('.lyrics-view .current');
  check(/sing together/i.test(lineAt8), `seeking to 7.9 s shows line 2 ("${lineAt8.trim()}")`);
  await seekTo(0.5);
  await page.waitForTimeout(200);
  check((await page.textContent('.lyrics-view .current')).includes('♪') && /morning light/i.test(await page.textContent('.lyrics-view .next')), 'intro shows a rest and the first line as next');

  // Phase 3: syllables and the ball. Read the stored timing to know the onsets.
  const timingDoc = await page.evaluate(
    () =>
      new Promise((resolve) => {
        const req = indexedDB.open('canta');
        req.onsuccess = () => {
          const songs = req.result.transaction('songs').objectStore('songs').getAll();
          songs.onsuccess = () => {
            const song = songs.result.find((x) => x.title === 'Morning Light');
            const file = req.result.transaction('files').objectStore('files').get(`${song.id}/timing`);
            file.onsuccess = () => file.result.blob.text().then((text) => resolve(JSON.parse(text)));
          };
        };
      }),
  );
  const syl0 = timingDoc.lines[0].words.flatMap((w) => w.syllables);
  check(timingDoc.version === 2 && syl0.map((x) => x.text).join('|').includes('morn|ing'), `timing has syllables (${syl0.map((x) => x.text).join('|')})`);
  const k = syl0.findIndex((x) => x.text === 'ing');
  const ballAtSyllable = async (time, index) => {
    await seekTo(time);
    await page.waitForTimeout(250);
    return page.evaluate((i) => {
      const view = document.querySelector('.lyrics-view').getBoundingClientRect();
      const syl = document.querySelectorAll('.lyrics-view .current .syl')[i].getBoundingClientRect();
      const ball = document.querySelector('.lyrics-view .ball');
      const m = /translate\(([-\d.]+)px, ([-\d.]+)px\)/.exec(ball.style.transform);
      return { ballX: Number(m?.[1]), ballY: Number(m?.[2]), sylX: syl.left - view.left + syl.width / 2, sylTop: syl.top - view.top, opacity: ball.style.opacity };
    }, index);
  };
  const landed = await ballAtSyllable(syl0[k].start + 0.005, k);
  check(landed.opacity === '1' && Math.abs(landed.ballX - landed.sylX) < 3 && Math.abs(landed.ballY - landed.sylTop) < 3, `ball rests on "ing" at its onset (ball x ${landed.ballX.toFixed(0)}, syllable x ${landed.sylX.toFixed(0)})`);
  const flying = await ballAtSyllable(syl0[k].start - 0.1, k);
  check(flying.ballY < flying.sylTop - 2, `ball is in the air just before the onset (${(flying.sylTop - flying.ballY).toFixed(0)} px up)`);

  // Offset: +1 s makes the lyrics later, so 7.9 s shows what 6.9 s showed.
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('canta-settings') ?? '{}');
    localStorage.setItem('canta-settings', JSON.stringify({ ...s, offsetMs: 1000 }));
  });
  await page.reload();
  await page.waitForSelector('.lyrics-view');
  await page.waitForSelector('button.play:not([disabled])');
  // At 7.4 s line 2 is showing; with +1 s the lyrics read 6.4 s: the rest between lines 1 and 2.
  await seekTo(7.4);
  await page.waitForTimeout(250);
  const offsetLine = await page.textContent('.lyrics-view .current');
  check((await page.textContent('.offset-value')).includes('+1000'), 'offset setting shown in the player');
  check(offsetLine.includes('♪'), `offset +1000 ms shifts the lyrics later (rest at 7.4 s: "${offsetLine.trim()}")`);
  await page.click('.offset button.quiet'); // Reset
  await page.waitForTimeout(250);
  await seekTo(7.4);
  await page.waitForTimeout(250);
  check(/sing together/i.test(await page.textContent('.lyrics-view .current')), 'offset reset restores the timing (line 2 at 7.4 s)');
  const before = Number((await page.textContent('.clock')).split('/')[0].split(':')[1]);
  await page.click('button[aria-label="Forward 5 seconds"]');
  const jumped = Number((await page.textContent('.clock')).split('/')[0].split(':')[1]);
  check(jumped >= before + 4, `+5 s jumps forward (${before} → ${jumped})`);
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press('Space');
  await page.waitForTimeout(300);
  check((await page.textContent('button.play')) === 'Pause', 'Space starts playback');
  await page.keyboard.press('Space');
  check(await page.isVisible('text=Guide vocal'), 'guide-vocal slider shown in karaoke mode');

  // Phase 5: the timing editor.
  step('timing editor: nudge, tap along, export, re-align keeps hand timing, import');
  const songAId = decodeURIComponent(page.url().split('#/song/')[1] ?? '');
  const readTiming = () =>
    page.evaluate(
      (id) =>
        new Promise((resolve) => {
          const req = indexedDB.open('canta');
          req.onsuccess = () => {
            const f = req.result.transaction('files').objectStore('files').get(`${id}/timing`);
            f.onsuccess = () => f.result.blob.text().then((text) => resolve(JSON.parse(text)));
          };
        }),
      songAId,
    );
  const timing0 = await readTiming();
  await page.click('text=Edit timing');
  await page.waitForSelector('.edit-lines li');
  check((await page.$$eval('.edit-lines li', (lis) => lis.length)) === 3, 'editor lists the three lines');
  await page.waitForSelector('button[aria-label="Play line 1"]:not([disabled])');
  await page.click('button[aria-label="Line 2 0.1 s later"]');
  await page.click('button[aria-label="Line 2 0.1 s later"]');
  check(await page.isVisible('.edit-lines li:nth-child(2) >> text=timed by hand'), 'nudged line marked as timed by hand');
  await page.click('text=Undo');
  await page.click('button[aria-label="Line 2 0.1 s later"]');
  await page.click('text=Save timing');
  await page.waitForSelector('text=Saved.');
  let after = await readTiming();
  const nudged = after.lines[1].start - timing0.lines[1].start;
  check(Math.abs(nudged - 0.2) < 0.011 && after.lines[1].words.every((w) => w.edited), `nudge + undo + nudge saved line 2 0.2 s later (${nudged.toFixed(3)} s)`);

  // Tap along from line 3: playback starts 3 s before it; tap 0.4 s after its old start.
  await page.click('.edit-lines li:nth-child(3) .edit-text');
  await page.click('text=Tap along from line 3');
  await page.waitForSelector('.tap-panel');
  await page.waitForTimeout(3400);
  await page.keyboard.press('Space');
  await page.waitForSelector('.tap-panel', { state: 'detached', timeout: 5000 });
  await page.click('text=Save timing');
  await page.waitForSelector('text=Saved.');
  after = await readTiming();
  const tapShift = after.lines[2].start - timing0.lines[2].start;
  check(tapShift > 0.1 && tapShift < 1.2 && after.lines[2].words.every((w) => w.edited), `tap along moved line 3 by the tap (${tapShift.toFixed(2)} s; tapped 0.4 s late plus start-up)`);

  // Export .lrc.
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('text=Export .lrc')]);
  const exported = readFileSync(await download.path(), 'utf8');
  check(download.suggestedFilename() === 'Canta Fixture Band - Morning Light.lrc' && exported.includes('[ti:Morning Light]') && /\[00:0\d\.\d\d\]<00:0\d\.\d\d>we /.test(exported) && (exported.match(/^\[\d\d:/gm) ?? []).length === 3, `exported enhanced LRC (${download.suggestedFilename()})`);

  // Edit a word in line 1: alignment runs again; hand-timed lines 2 and 3 keep their timing.
  await page.goto(`${base}#/lyrics/${encodeURIComponent(songAId)}`);
  await page.waitForSelector('#lyrics-text');
  await page.fill('#lyrics-text', (await page.inputValue('#lyrics-text')).replace('the morning light', 'the morning sun'));
  await page.click('text=Save and sync');
  await page.waitForURL(/#\/song\//);
  await page.waitForFunction(() => !/Syncing the lyrics/.test(document.body.innerText) && document.querySelector('.lyrics-view'), null, { timeout });
  const realigned = await readTiming();
  check(/morning sun/.test(realigned.lines[0].text) && Math.abs(realigned.lines[1].start - after.lines[1].start) < 1e-6 && Math.abs(realigned.lines[2].start - after.lines[2].start) < 1e-6, 'after a text edit, hand-timed lines kept their timing');

  // Import the exported file with its own timing, shifted 1 s later.
  const shiftedLrc = exported.replace(/(\[|<)(\d\d):(\d\d\.\d\d)/g, (m, b, mm, ss) => { const t = Number(mm) * 60 + Number(ss) + 1; return `${b}${String(Math.floor(t / 60)).padStart(2, '0')}:${(t % 60).toFixed(2).padStart(5, '0')}`; });
  const lrcPath = `${dir}/shifted.lrc`;
  (await import('node:fs')).writeFileSync(lrcPath, shiftedLrc);
  await page.goto(`${base}#/edit/${encodeURIComponent(songAId)}`);
  await page.waitForSelector('.edit-lines li');
  await page.setInputFiles('.editor input[type=file]', lrcPath);
  await page.waitForSelector('text=Imported.');
  const imported = await readTiming();
  check(imported.timing === 'imported' && Math.abs(imported.lines[1].start - (after.lines[1].start + 1)) < 0.011, `imported LRC used as is (line 2 at ${imported.lines[1].start.toFixed(2)} s)`);
  await page.goto(`${base}#/song/${encodeURIComponent(songAId)}`);
  await page.waitForSelector('.lyrics-view');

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
  await page.waitForURL(/#\/lyrics\//);
  step('lyrics-only song: pasting synced lyrics and aligning on the original');
  await page.fill('#lyrics-text', readFileSync('test-results/fixture/lyrics.lrc', 'utf8'));
  await page.click('text=Save and sync');
  await page.waitForURL(/#\/song\//);
  await page.waitForSelector('button.play:not([disabled])', { timeout: 60000 });
  await page.waitForSelector('.lyrics-view', { timeout });
  check(true, 'lyrics-only song aligned on the original recording');
  await seekTo(13.4);
  await page.waitForTimeout(200);
  check(/hold on to me/i.test(await page.textContent('.lyrics-view .current')), 'lyrics-only song shows line 3 at 13.4 s');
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
  check(rows.every((r) => /lyrics/.test(r)), 'both songs show synced lyrics in the library');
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
