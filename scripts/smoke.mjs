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
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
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
const server = spawn('npx', ['vite', 'preview', '--port', String(opt.port), '--strictPort'], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((resolve, reject) => {
  server.stdout.on('data', (d) => String(d).includes('localhost') && resolve());
  server.on('exit', (code) => reject(new Error(`vite preview exited ${code}`)));
});

const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' } : undefined;
const launchArgs = args['webgpu-flags'] ? ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-angle=swiftshader', '--use-webgpu-adapter=swiftshader'] : [];
const browser = await chromium.launch({ proxy, args: launchArgs });
const page = await browser.newPage();
const external = new Set();
page.context().on('request', (r) => {
  const url = r.url();
  if (!url.startsWith(`http://localhost:${opt.port}`) && !url.startsWith('blob:') && !url.startsWith('data:')) external.add(url.split('?')[0]);
});
page.on('console', (m) => m.type() === 'error' && console.log('[page error]', m.text().slice(0, 300)));

let exitCode = 0;
try {
  await page.goto(`http://localhost:${opt.port}/bench/`);
  await page.waitForFunction(() => !document.getElementById('env').textContent.startsWith('Detecting'));
  console.log(await page.textContent('#env'));
  await page.selectOption('#backend', opt.backend);
  await page.selectOption('#limit', opt.limit);
  for (const [id, value, box] of [['#sep-model', opt.sep, '#do-separate'], ['#asr-model', opt.asr, '#do-transcribe'], ['#align-model', opt.align, '#do-align']]) {
    if (value === 'off') await page.uncheck(box);
    else await page.selectOption(id, value);
  }
  await page.setInputFiles('#file', opt.file);
  if (opt.lyrics !== 'none') await page.fill('#lyrics', readFileSync(opt.lyrics, 'utf8'));
  page.on('dialog', (d) => d.accept());
  await page.click('#run');
  const ticker = setInterval(async () => {
    const stages = await page.$$eval('#stages li', (lis) => lis.map((li) => li.textContent.trim())).catch(() => []);
    console.log(`[${new Date().toISOString().slice(11, 19)}] ${stages.join(' | ')}`);
  }, 15_000);
  page.once('close', () => clearInterval(ticker));
  await page.waitForFunction(() => /outcome: (COMPLETE|FAILED|CANCELLED)/.test(document.getElementById('report').textContent), null, { timeout: opt.timeout, polling: 2000 });
  clearInterval(ticker);
  const report = await page.textContent('#report');
  console.log('\n' + report);
  mkdirSync('test-results', { recursive: true });
  writeFileSync('test-results/smoke-report.txt', report);
  writeFileSync('test-results/smoke-log.txt', await page.textContent('#log'));
  if (!report.includes('outcome: COMPLETE')) exitCode = 1;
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
