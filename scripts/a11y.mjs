#!/usr/bin/env node
// Accessibility check (Phase 6): runs axe-core on every screen, in light and dark mode and in both
// interface languages, plus keyboard checks (skip link, focus moves to a new screen, visible
// focus). Serves dist/ with `vite preview` (run `npm run build` and `npm run fixture` first).
// Downloads nothing: model and lyrics requests are blocked; the song gets its timing from its
// synced (LRC) lyrics.
//
//   node scripts/a11y.mjs
import { spawn } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const AXE = require.resolve('axe-core/axe.min.js');
const port = 4182;

const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((resolve, reject) => {
  server.stdout.on('data', (d) => String(d).includes('localhost') && resolve());
  server.on('exit', (code) => reject(new Error(`vite preview exited ${code}`)));
});
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1000, height: 900 } });
await context.route(/huggingface\.co|\.hf\.co|lrclib\.net/, (route) => route.abort());
// Lyrics-only mode, so a song needs no separation model.
await context.addInitScript(() => {
  const s = JSON.parse(localStorage.getItem('canta-settings') ?? '{}');
  if (!s.tier) localStorage.setItem('canta-settings', JSON.stringify({ ...s, tier: 'lyrics-only' }));
});
const page = await context.newPage();
page.on('dialog', (d) => d.accept());
page.on('pageerror', (e) => console.log('[pageerror]', e.message));

const dir = mkdtempSync('test-results/a11y-');
mkdirSync(dir, { recursive: true });
const song = `${dir}/morning-light.mp3`;
copyFileSync('test-results/fixture/song-tagged.mp3', song);
const base = `http://localhost:${port}/`;

const failures = [];
const check = (ok, text) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${text}`);
  if (!ok) failures.push(text);
};
let runs = 0;
async function axe(name) {
  await page.waitForTimeout(150);
  if (!(await page.evaluate(() => 'axe' in window))) await page.addScriptTag({ path: AXE });
  const result = await page.evaluate(() => window.axe.run(document, { resultTypes: ['violations'] }));
  runs++;
  const violations = result.violations;
  if (violations.length) {
    for (const v of violations) {
      console.log(`  ${v.id} (${v.impact}): ${v.help}`);
      for (const n of v.nodes.slice(0, 4)) console.log(`    ${n.target.join(' ')} — ${n.failureSummary?.split('\n').slice(1, 3).join(' ')}`);
    }
    await page.screenshot({ path: `${dir}/${name.replace(/\W+/g, '-')}.png`, fullPage: true });
  }
  check(violations.length === 0, `axe: ${name}${violations.length ? ` (${violations.length} violations)` : ''}`);
}
async function go(hash, selector) {
  await page.goto(`${base}${hash}`);
  await page.waitForSelector(selector);
}

try {
  // A song with synced lyrics: lyrics-only, alignment blocked, so it uses the LRC line timing.
  await go('', '#library-title');
  await axe('library, empty (en, light)');
  await go('#/add', '#song-file');
  await page.setInputFiles('#song-file', song);
  await page.waitForSelector('form.card');
  await axe('add song form (en, light)');
  await page.click('form.card button[type=submit]');
  await page.waitForSelector('#lyrics-text');
  const id = decodeURIComponent(page.url().split('#/lyrics/')[1]);
  await page.fill('#lyrics-text', readFileSync('test-results/fixture/lyrics.lrc', 'utf8'));
  await axe('lyrics with text (en, light)');
  await page.click('text=Save and sync');
  await page.waitForSelector('text=Use LRCLIB’s line timing', { timeout: 60000 });
  await axe('player, sync failed (en, light)');
  await go(`#/process/${encodeURIComponent(id)}`, 'text=Use LRCLIB’s line timing');
  await axe('process, sync failed (en, light)');
  await page.click('text=Use LRCLIB’s line timing');
  await page.waitForSelector('.lyrics-view');

  const screens = [
    ['library', '#/', '#library-title'],
    ['add song', '#/add', '#song-file'],
    ['settings', '#/settings', '.offline-card .offline-list li'],
    ['player', `#/song/${encodeURIComponent(id)}`, '.lyrics-view'],
    ['lyrics', `#/lyrics/${encodeURIComponent(id)}`, '#lyrics-text'],
    ['process', `#/process/${encodeURIComponent(id)}`, 'main h1'],
    ['timing editor', `#/edit/${encodeURIComponent(id)}`, 'main h1'],
    ['lyrics check', `#/check/${encodeURIComponent(id)}`, 'main h1'],
  ];
  for (const lang of ['en', 'pt-BR']) {
    await page.evaluate((l) => {
      const s = JSON.parse(localStorage.getItem('canta-settings') ?? '{}');
      localStorage.setItem('canta-settings', JSON.stringify({ ...s, lang: l }));
    }, lang);
    await page.reload(); // hash-only navigation keeps the running app
    for (const scheme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme: scheme });
      for (const [name, hash, selector] of screens) {
        await go(hash, selector);
        if ((await page.getAttribute('html', 'lang')) !== lang) throw new Error(`interface is not in ${lang}`);
        await axe(`${name} (${lang}, ${scheme})`);
      }
      await go('#/add', '#song-file');
      await page.setInputFiles('#song-file', song);
      await page.waitForSelector('form.card');
      await axe(`add song form (${lang}, ${scheme})`);
    }
  }
  check((await page.getAttribute('html', 'lang')) === 'pt-BR', 'page language follows the interface language');

  // Keyboard.
  await page.emulateMedia({ colorScheme: 'light' });
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('canta-settings') ?? '{}');
    localStorage.setItem('canta-settings', JSON.stringify({ ...s, lang: 'en' }));
  });
  await go('#/', '#library-title');
  await page.reload();
  await page.waitForSelector('#library-title');
  await page.keyboard.press('Tab');
  const first = await page.evaluate(() => ({ text: document.activeElement?.textContent, visible: document.activeElement?.getBoundingClientRect().top >= 0 }));
  check(first.text === 'Skip to content' && first.visible, 'first Tab shows the skip link');
  await page.keyboard.press('Enter');
  check(await page.evaluate(() => document.activeElement?.id === 'main' && location.hash === '#/'), 'skip link moves focus to the content without changing the screen');
  await page.keyboard.press('Tab');
  const outline = await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle);
  check(outline !== 'none', `focused control has a visible outline (${outline})`);
  await page.click('nav >> text=Settings');
  await page.waitForSelector('#settings-title');
  check(await page.evaluate(() => document.activeElement?.id === 'main'), 'moving to another screen focuses its content');
  // Player by keyboard alone: Tab to Play, Enter, Space pauses.
  await go(`#/song/${encodeURIComponent(id)}`, 'button.play:not([disabled])');
  let reached = false;
  for (let i = 0; i < 40 && !reached; i++) {
    await page.keyboard.press('Tab');
    reached = await page.evaluate(() => document.activeElement?.classList.contains('play'));
  }
  await page.keyboard.press('Enter');
  await page.waitForTimeout(1500);
  const playing = (await page.textContent('button.play')) === 'Pause';
  await page.keyboard.press('Enter');
  check(reached && playing, 'player: Play reached by Tab and started with Enter');
} catch (error) {
  failures.push(String(error));
  console.log('FAIL', error);
  await page.screenshot({ path: `${dir}/failure.png`, fullPage: true }).catch(() => undefined);
} finally {
  await browser.close();
  server.kill();
}
console.log(failures.length ? `\n${failures.length} check(s) failed (${runs} axe runs)` : `\nAll accessibility checks passed (${runs} axe runs)`);
process.exit(failures.length ? 1 : 0);
