#!/usr/bin/env node
// Browser smoke test: builds nothing itself; run `npm run build` first. Serves dist/ with
// `vite preview`, opens the benchmark in headless Chromium, runs it on the fixture and checks
// that the only external requests went to Hugging Face.
//
//   node scripts/smoke.mjs --backend wasm --sep demucs-fp32 --asr whisper-tiny-q8 --align mms-fa-q4
//
// Options: --backend auto|webgpu|wasm  --sep <id|off>  --asr <id|off>  --align <id|off>
//          --file <audio>  --lyrics <txt>  --limit 0|30|60  --webgpu-flags  --timeout <minutes>
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';

// Playwright is pre-installed globally in some environments; resolve it like CommonJS does.
const { chromium } = createRequire(import.meta.url)('playwright');

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, arg, i, all) => {
    if (arg.startsWith('--')) acc.push([arg.slice(2), all[i + 1] && !all[i + 1].startsWith('--') ? all[i + 1] : 'true']);
    return acc;
  }, []),
);
const opt = {
  backend: args.backend ?? 'wasm',
  sep: args.sep ?? 'demucs-fp32',
  asr: args.asr ?? 'whisper-tiny-q8',
  align: args.align ?? 'mms-fa-q4',
  file: args.file ?? 'test-results/fixture/song.mp3',
  lyrics: args.lyrics ?? 'test-results/fixture/lyrics.txt',
  limit: args.limit ?? '0',
  timeout: Number(args.timeout ?? 40) * 60_000,
  port: Number(args.port ?? 4173),
};

const ALLOWED = [/^https:\/\/huggingface\.co\//, /^https:\/\/[a-z0-9.-]+\.hf\.co\//];
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(opt.port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((resolve, reject) => {
  server.stdout.on('data', (d) => String(d).includes('localhost') && resolve());
  server.on('exit', (code) => reject(new Error(`vite preview exited ${code}`)));
});

const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' } : undefined;
const launchArgs = args['webgpu-flags'] ? ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-webgpu-adapter=swiftshader', '--disable-vulkan-fallback-to-gl-for-testing'] : [];
const browser = await chromium.launch({ proxy, args: [...launchArgs, '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage();
const external = new Set();
page.context().on('request', (r) => {
  const url = r.url();
  if (!url.startsWith(`http://localhost:${opt.port}`) && !url.startsWith('blob:') && !url.startsWith('data:')) external.add(url.split('?')[0]);
});
page.on('console', (m) => (args.verbose || m.type() === 'error') && console.log(`[console.${m.type()}]`, m.text().slice(0, 300)));
page.on('worker', (w) => args.verbose && console.log('[worker started]', w.url()));

let exitCode = 0;
try {
  await page.goto(`http://localhost:${opt.port}/bench/`);
  await page.waitForFunction(() => !document.getElementById('env').textContent.startsWith('Detecting'));
  console.log(await page.textContent('#env'));
  await page.selectOption('#backend', opt.backend);
  await page.selectOption('#limit', opt.limit);
  if (args.threads) await page.selectOption('#threads', args.threads);
  if (args.window) await page.selectOption('#align-window', args.window);
  if (args.opt) await page.selectOption('#opt-level', args.opt);
  for (const [id, value, box] of [['#sep-model', opt.sep, '#do-separate'], ['#asr-model', opt.asr, '#do-transcribe'], ['#align-model', opt.align, '#do-align']]) {
    if (value === 'off') await page.uncheck(box);
    else await page.selectOption(id, value);
  }
  await page.setInputFiles('#file', opt.file);
  if (opt.lyrics !== 'none') await page.fill('#lyrics', readFileSync(opt.lyrics, 'utf8'));
  page.on('dialog', (d) => d.accept());
  await page.click('#run');
  let logSeen = 0;
  const ticker = setInterval(async () => {
    const stages = await page.$$eval('#stages li', (lis) => lis.map((li) => li.textContent.trim())).catch(() => []);
    console.log(`[${new Date().toISOString().slice(11, 19)}] ${stages.join(' | ')}`);
    if (args.verbose) {
      const text = (await page.textContent('#log').catch(() => '')) ?? '';
      if (text.length > logSeen) process.stdout.write(text.slice(logSeen));
      logSeen = text.length;
    }
  }, Number(args.tick ?? 15) * 1000);
  page.once('close', () => clearInterval(ticker));
  await page.waitForFunction(() => /outcome: (COMPLETE|FAILED|CANCELLED)/.test(document.getElementById('report').textContent), null, { timeout: opt.timeout, polling: 2000 });
  clearInterval(ticker);
  const report = await page.textContent('#report');
  console.log('\n' + report);
  mkdirSync('test-results', { recursive: true });
  writeFileSync('test-results/smoke-report.txt', report);
  writeFileSync('test-results/smoke-log.txt', await page.textContent('#log'));
  if (!report.includes('outcome: COMPLETE')) exitCode = 1;
  if (await page.isVisible('#check')) {
    // Alignment check player: play ~3.5 s and confirm words are highlighted by the audio clock.
    await page.click('#check-play');
    await page.waitForTimeout(3500);
    const state = await page.evaluate(() => ({
      time: document.getElementById('check-time').textContent,
      now: [...document.querySelectorAll('#check-lyrics .word.now')].map((w) => w.textContent),
      sung: document.querySelectorAll('#check-lyrics .word.sung').length,
    }));
    await page.locator('#check').screenshot({ path: 'test-results/check-player.png' });
    await page.click('#check-play');
    console.log(`Check player after 3.5 s: ${state.time} | now=${state.now.join(' ') || '-'} | sung=${state.sung}`);
    if (state.sung + state.now.length === 0) {
      console.error('Check player did not highlight any word');
      exitCode = 1;
    }
  }
  const run = await page.evaluate(() => JSON.parse(localStorage.getItem('canta-bench-history') ?? '[]')[0]);
  writeFileSync('test-results/smoke-run.json', JSON.stringify(run, null, 2));
  // With the generated fixture, compare each line's first aligned word with the known start.
  const truthPath = opt.file.replace(/[^/]+$/, 'truth.json');
  if (run?.aligned?.length && existsSync(truthPath)) {
    const truth = JSON.parse(readFileSync(truthPath, 'utf8'));
    const firsts = truth.lineStarts.map((_, line) => run.aligned.find((w) => w.line === line)?.start);
    const errors = firsts.map((t, i) => (t === undefined ? NaN : Math.round((t - truth.lineStarts[i]) * 1000)));
    console.log(`Line-start error vs fixture (ms): ${errors.join(', ')}`);
    if (errors.some((e) => !(Math.abs(e) <= 300))) {
      console.error('Alignment line starts are off by more than 300 ms');
      exitCode = 1;
    }
  }
} catch (error) {
  console.error('Smoke test failed:', error.message);
  console.error((await page.textContent('#log').catch(() => '')).slice(-4000));
  exitCode = 1;
} finally {
  const bad = [...external].filter((u) => !ALLOWED.some((re) => re.test(u)));
  console.log(`\nExternal requests: ${external.size} (${[...new Set([...external].map((u) => new URL(u).host))].join(', ') || 'none'})`);
  if (bad.length) {
    console.error('Requests to hosts outside the allowed list:\n' + bad.join('\n'));
    exitCode = 1;
  }
  await browser.close();
  server.kill();
}
process.exit(exitCode);
