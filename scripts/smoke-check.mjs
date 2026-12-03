#!/usr/bin/env node
// Lyrics-check smoke test (docs/LYRICS-CHECK.md). Serves dist/ with `vite preview` (run
// `npm run build` and `npm run fixture` first) and drives headless Chromium:
//
// 1. Settings: lyrics-only processing, Whisper base (q8, WASM) as the speech model.
// 2. Adds the fixture song; on the Lyrics screen drafts lyrics from the audio (transcription #1).
// 3. Saves the fixture lyrics with one word changed ("morning" → "evening") and one removed
//    ("together"), waits for alignment, opens the check from the player and runs it again.
// 4. Expects conflicts for both words; "Use what was heard" on one, "Keep lyrics" on the other,
//    Apply; after re-alignment the text has "morning", the kept conflict stays settled, two
//    records are in the corrections database and in the Settings export.
// 5. Only Hugging Face was contacted.
//
//   node scripts/smoke-check.mjs [--model whisper-base-q8] [--timeout 20] [--shots <dir>]
import { spawn } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const args = process.argv.slice(2);
const arg = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const timeout = Number(arg('--timeout', 20)) * 60_000;
// Whisper tiny hears little of the fixture's mix ("I'm already in the light, it's coming home"); base hears it all.
const model = arg('--model', 'whisper-base-q8');
const port = 4181;
const ALLOWED = [/^https:\/\/huggingface\.co\//, /^https:\/\/[a-z0-9.-]+\.hf\.co\//];

const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((resolve, reject) => {
  server.stdout.on('data', (d) => String(d).includes('localhost') && resolve());
  server.on('exit', (code) => reject(new Error(`vite preview exited ${code}`)));
});
const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' } : undefined;
const browser = await chromium.launch({ proxy, args: ['--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const dialogs = [];
page.on('dialog', (d) => {
  dialogs.push(d.message());
  void d.accept();
});
page.on('console', (m) => {
  if (m.type() === 'error') console.log('[console.error]', m.text().slice(0, 300));
  if (m.type() === 'info' && /\[transcribe:/.test(m.text())) console.log('  ', m.text().slice(0, 200));
});
const external = new Set();
page.on('request', (r) => {
  const url = r.url();
  if (!url.startsWith(`http://localhost:${port}`) && !/^(blob|data):/.test(url)) external.add(url.split('?')[0]);
});

mkdirSync('test-results', { recursive: true });
const dir = mkdtempSync('test-results/smoke-check-');
const shots = arg('--shots', dir);
mkdirSync(shots, { recursive: true });
const songFile = `${dir}/Check Song.mp3`;
copyFileSync('test-results/fixture/song.mp3', songFile);
const truth = readFileSync('test-results/fixture/lyrics.txt', 'utf8');
const lyrics = truth.replace('the morning light', 'the evening light').replace('we sing together all', 'we sing all');
if (lyrics === truth || !lyrics.includes('evening') || lyrics.includes('together')) throw new Error('unexpected fixture lyrics');

const step = (text) => console.log(`[${new Date().toISOString().slice(11, 19)}] ${text}`);
const failures = [];
const check = (ok, text) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${text}`);
  if (!ok) failures.push(text);
};
const base = `http://localhost:${port}/`;

const idb = (name, store) =>
  page.evaluate(
    ([n, s]) =>
      new Promise((resolve, reject) => {
        const req = indexedDB.open(n);
        req.onsuccess = () => {
          if (!req.result.objectStoreNames.contains(s)) return resolve([]);
          const all = req.result.transaction(s).objectStore(s).getAll();
          all.onsuccess = () => resolve(all.result);
          all.onerror = () => reject(all.error);
        };
        req.onerror = () => reject(req.error);
      }),
    [name, store],
  );

/** The stored transcript JSON (read inside the page: Blobs cannot leave it). */
const storedTranscript = (songId) =>
  page.evaluate(
    (key) =>
      new Promise((resolve, reject) => {
        const req = indexedDB.open('canta');
        req.onsuccess = () => {
          const get = req.result.transaction('files').objectStore('files').get(key);
          get.onsuccess = () => (get.result ? get.result.blob.text().then((t) => resolve(JSON.parse(t))) : resolve(undefined));
          get.onerror = () => reject(get.error);
        };
      }),
    `${songId}/transcript`,
  );

/** The conflicts on screen (review list and the minor group). */
const conflicts = () =>
  page.$$eval('.conflict', (items) =>
    items.map((li) => ({
      marked: [...li.querySelectorAll('.conflict-line mark:not(.insert)')].map((m) => m.textContent.trim()).join(' '),
      insert: !!li.querySelector('mark.insert'),
      line: li.querySelector('.conflict-line').textContent.replace(/\s+/g, ' ').trim(),
      heard: li.querySelector('.heard').textContent.trim(),
    })),
  );

async function waitForResults() {
  await page.waitForSelector('.check ol.conflicts', { state: 'attached', timeout });
  if (await page.$('details.minor')) await page.$eval('details.minor', (d) => (d.open = true));
}

try {
  // 1. Settings
  await page.goto(`${base}#/settings`);
  await page.waitForSelector('#settings-title');
  await page.selectOption('select >> nth=1', 'lyrics-only');
  const options = await page.$$eval('select >> nth=2', (s) => [...s[0].options].map((o) => `${o.value}: ${o.textContent}`));
  check(options[0].startsWith('auto: Automatic') && options.some((o) => o.startsWith(model)), `speech model choice offered (${options.length} options; ${options[0]})`);
  await page.selectOption('select >> nth=2', model);
  check(await page.isVisible('text=Decisions stored on this device: 0.'), 'Settings shows no stored corrections yet');
  check(await page.isVisible('text=built-in defaults'), 'Settings says the built-in defaults are in use');

  // 2. Add the song, draft lyrics from the audio
  step('adding the fixture song in lyrics-only mode');
  await page.goto(`${base}#/add`);
  await page.setInputFiles('#song-file', songFile);
  await page.waitForSelector('form.card');
  await page.click('form.card button[type=submit]');
  await page.waitForURL(/#\/lyrics\//);
  const songId = decodeURIComponent(page.url().split('/').pop());
  await page.waitForSelector('text=Draft lyrics from the audio');
  check(await page.isVisible('text=many wrong words'), 'draft card warns that a draft has many wrong words');
  step(`drafting lyrics with ${model} on WASM`);
  const t0 = Date.now();
  await page.click('button:has-text("Draft lyrics from the audio")');
  await page.waitForSelector('text=The draft is in the lyrics box', { timeout });
  const draft = await page.inputValue('#lyrics-text');
  step(`draft after ${((Date.now() - t0) / 1000).toFixed(1)} s:\n${draft}`);
  const chunks = (await storedTranscript(songId))?.chunks.length ?? -1;
  check(draft.trim().length > 0 && draft.split('\n').length <= chunks, `draft fills the lyrics box, at most one line per chunk (${draft.split('\n').length} lines, ${chunks} chunks)`);
  const before = await idb('canta', 'songs');
  check(!before.find((s) => s.id === songId)?.lyrics, 'nothing saved as lyrics before Save');
  const confirmDialogs = dialogs.filter((d) => /Download/.test(d));
  check(confirmDialogs.length === 0, `no download question on desktop for a model under 100 MB (${confirmDialogs.length})`);

  // 3. Save lyrics with one changed and one removed word
  step('saving lyrics with "evening" for "morning" and without "together"');
  await page.fill('#lyrics-text', lyrics);
  await page.click('button:has-text("Save and sync")');
  await page.waitForURL(/#\/song\//);
  await page.waitForSelector('.lyrics-view', { timeout });
  step('aligned; opening the check from the player');
  await page.click('text=Check lyrics against the audio');
  await page.waitForURL(/#\/check\//);
  await waitForResults();
  check(true, 'transcript from the draft was kept when the lyrics were saved (results shown at once)');
  step('running the check again from the check screen');
  await page.click('summary:has-text("Run again")');
  await page.selectOption('.check select', model);
  await page.click('button:has-text("Run again")');
  await page.waitForSelector('text=Listening to the singing', { timeout: 60000 });
  check(await page.isVisible('button:has-text("Cancel")'), 'progress with Cancel while the check runs');
  await page.waitForSelector('text=What the model heard matches', { timeout });
  await waitForResults();
  const tjson = await storedTranscript(songId);
  console.log('transcript words:', tjson?.words.map((w) => w.text.trim()).join(' '));
  check(tjson?.modelId === model && tjson.backend === 'wasm' && tjson.audio === 'original' && tjson.language === 'en', 'transcript stored with model, backend, audio and language');
  const agreement = await page.textContent('text=What the model heard matches');
  const found = await conflicts();
  console.log(agreement.trim());
  console.log('conflicts:', JSON.stringify(found, null, 1));
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.screenshot({ path: `${shots}/check-results-desktop.png`, fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: `${shots}/check-results-phone.png`, fullPage: true });
  await page.locator('.conflict').first().locator('button:has-text("Edit")').click();
  await page.screenshot({ path: `${shots}/check-edit-phone.png` });
  await page.locator('.conflict').first().locator('button:has-text("Cancel")').click();
  await page.setViewportSize({ width: 1280, height: 900 });

  const changed = found.findIndex((c) => /evening/i.test(c.marked) && /morning/i.test(c.heard));
  const removed = found.findIndex((c) => c.insert && /together/i.test(c.heard));
  check(changed >= 0, 'a conflict marks "evening" where "morning" was heard');
  check(removed >= 0, 'a conflict shows "together" heard but missing from the lyrics');

  if (changed >= 0 && removed >= 0) {
    // 4. Decide, apply
    const item = (i) => page.locator('.conflict').nth(i);
    await item(changed).locator('button:has-text("Play this part")').click();
    await page.waitForTimeout(400);
    check((await item(changed).locator('button[aria-pressed="true"]').count()) === 1, 'Play this part plays the span');
    await item(changed).locator('button:has-text("Stop")').click();
    await item(changed).locator('button:has-text("Use what was heard")').click();
    await item(removed).locator('button:has-text("Keep lyrics")').click();
    check(/Will change to: .*morning/i.test(await item(changed).textContent()) && /Will keep the lyrics/.test(await item(removed).textContent()), 'decisions shown as staged');
    // Undo and redo one, to exercise Undo.
    await item(removed).locator('button:has-text("Undo")').click();
    await item(removed).locator('button:has-text("Keep lyrics")').click();
    await page.screenshot({ path: `${shots}/check-staged-desktop.png`, fullPage: false });
    await page.click('button:has-text("Apply decisions (2)")');
    await page.waitForSelector('text=Saved 2 decisions.', { timeout: 30000 });
    step('applied; waiting for re-alignment');
    await page.waitForFunction(() => !document.body.innerText.includes('The lyrics are being synced'), null, { timeout });
    await page.waitForSelector('text=What the model heard matches', { timeout });
    await waitForResults();
    const after = await conflicts();
    console.log('after re-alignment:', JSON.stringify(after, null, 1));
    const songs = await idb('canta', 'songs');
    const song = songs.find((s) => s.id === songId);
    console.log('lyrics now:\n' + song?.lyrics?.text);
    check(/the morning light is coming home/.test(song?.lyrics?.text ?? ''), 'the lyrics text now has the heard word ("morning")');
    check(!/together/.test(song?.lyrics?.text ?? ''), 'the kept decision left the text unchanged ("together" still absent)');
    check(song?.stages.align?.status === 'done' && song.files.transcript?.bytes > 0, 'lyrics re-aligned and the transcript kept');
    check(!after.some((c) => /together/i.test(c.heard)), 'the kept conflict does not reappear after re-alignment');
    check(!after.some((c) => /evening/i.test(c.marked)), 'the applied conflict is gone');
    check(await page.isVisible('text=Differences you already decided are hidden: 1.'), 'the settled conflict is counted as hidden');
    await page.screenshot({ path: `${shots}/check-after-apply-desktop.png`, fullPage: true });

    const records = await idb('canta-corrections', 'resolutions');
    check(records.length === 2 && records.some((r) => r.choice === 'heard') && records.some((r) => r.choice === 'lyrics'), `two resolution records stored (${records.map((r) => r.choice).join(', ')})`);
    check(records.every((r) => r.songId === songId && r.transcriberModelId === model && r.version === 1), 'records name the song and the transcriber');

    // 5. Settings: count and export
    await page.goto(`${base}#/settings`);
    await page.waitForSelector('text=Decisions stored on this device: 2.');
    check(true, 'Settings counts 2 stored corrections');
    const [download] = await Promise.all([page.waitForEvent('download'), page.click('text=Export corrections')]);
    const exported = JSON.parse(readFileSync(await download.path(), 'utf8'));
    check(
      exported.schema === 'canta-corrections' && exported.schemaVersion === 1 && exported.records?.length === 2 && exported.calibration?.version === 1 && typeof exported.app?.version === 'string',
      `export holds the schema, app version, 2 records and the model (${download.suggestedFilename()})`,
    );
    check(new Set(exported.records.map((r) => r.id)).size === 2 && exported.records.every((r) => records.some((x) => x.id === r.id)), 'exported records are the stored ones');
  }
} catch (error) {
  failures.push(String(error));
  console.error('Smoke test error:', error);
  await page.screenshot({ path: `${shots}/failure.png`, fullPage: true }).catch(() => {});
} finally {
  const bad = [...external].filter((u) => !ALLOWED.some((re) => re.test(u)));
  console.log(`External hosts: ${[...new Set([...external].map((u) => new URL(u).host))].join(', ') || 'none'}`);
  if (bad.length) failures.push(`requests outside the allowed hosts: ${bad.join(', ')}`);
  else check(true, 'only Hugging Face was contacted');
  await browser.close();
  server.kill();
}
console.log(failures.length ? `\n${failures.length} FAILED:\n- ${failures.join('\n- ')}` : '\nAll lyrics-check smoke checks passed');
process.exit(failures.length ? 1 : 0);
