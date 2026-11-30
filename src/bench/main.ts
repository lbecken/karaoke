/** Phase 0 benchmark page controller. Deliberately plain DOM code: no UI polish in Phase 0. */

import { decodeFile } from '../audio/decode';
import { downmixToMono, encodeWav } from '../audio/pcm';
import { resample } from '../audio/resample';
import { clearModelCache } from '../lib/model-cache';
import { getEnvInfo, type EnvInfo } from '../metrics/env';
import { MainMemorySampler } from '../metrics/main-memory';
import { canRun, fileUrl, formatBytes, modelById, modelsFor, type Backend, type ModelEntry, type Task } from '../models';
import type { AlignResult, OptLevel, SeparateResult, TranscribeResult, WorkerRequest } from '../workers/protocol';
import { lineAgreement, parseLrc } from '../lyrics/lrc';
import { LrclibRateLimitError, lrclibSearchPageUrl, lyricsOf, rankResults, searchLrclib, type LrclibTrack } from '../lyrics/lrclib';
import { LyricsCheck } from './lyrics-check';
import { formatReport, type BenchRun, type StageName, type StageRecord } from './report';
import { CancelledError, runStage } from '../core/workers';

declare const __APP_VERSION__: string;
declare const __APP_COMMIT__: string;

const CURRENT_KEY = 'canta-bench-current';
const HISTORY_KEY = 'canta-bench-history';
const HISTORY_MAX = 20;

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const ui = {
  env: $('env'),
  form: $<HTMLFormElement>('form'),
  file: $<HTMLInputElement>('file'),
  limit: $<HTMLSelectElement>('limit'),
  backend: $<HTMLSelectElement>('backend'),
  threads: $<HTMLSelectElement>('threads'),
  optLevel: $<HTMLSelectElement>('opt-level'),
  doSeparate: $<HTMLInputElement>('do-separate'),
  doTranscribe: $<HTMLInputElement>('do-transcribe'),
  doAlign: $<HTMLInputElement>('do-align'),
  sepModel: $<HTMLSelectElement>('sep-model'),
  asrModel: $<HTMLSelectElement>('asr-model'),
  alignModel: $<HTMLSelectElement>('align-model'),
  alignWindow: $<HTMLSelectElement>('align-window'),
  language: $<HTMLSelectElement>('language'),
  lyrics: $<HTMLTextAreaElement>('lyrics'),
  lyricsQuery: $<HTMLInputElement>('lyrics-query'),
  lyricsSearch: $<HTMLAnchorElement>('lyrics-search'),
  lyricsLookup: $<HTMLButtonElement>('lyrics-lookup'),
  lyricsStatus: $('lyrics-status'),
  lyricsResults: $('lyrics-results'),
  downloadSize: $('download-size'),
  run: $<HTMLButtonElement>('run'),
  cancel: $<HTMLButtonElement>('cancel'),
  clearCache: $<HTMLButtonElement>('clear-cache'),
  stages: $('stages'),
  listen: $('listen'),
  makeAudio: $<HTMLButtonElement>('make-audio'),
  players: $('players'),
  report: $('report'),
  copy: $<HTMLButtonElement>('copy'),
  copyAll: $<HTMLButtonElement>('copy-all'),
  historyCount: $('history-count'),
  downloadJson: $<HTMLButtonElement>('download-json'),
  clearHistory: $<HTMLButtonElement>('clear-history'),
  log: $('log'),
  interrupted: $('interrupted'),
  interruptedText: $('interrupted-text'),
  interruptedReport: $('interrupted-report'),
  copyInterrupted: $<HTMLButtonElement>('copy-interrupted'),
  dismissInterrupted: $<HTMLButtonElement>('dismiss-interrupted'),
  check: {
    section: $('check'),
    play: $<HTMLButtonElement>('check-play'),
    vocal: $<HTMLInputElement>('check-vocal'),
    offset: $<HTMLInputElement>('check-offset'),
    time: $('check-time'),
    lyrics: $('check-lyrics'),
  },
};

let env: EnvInfo;
let abort: AbortController | undefined;
let lastRun: BenchRun | undefined;
let stems: { vocals: [Float32Array, Float32Array]; instrumental: [Float32Array, Float32Array]; sampleRate: number } | undefined;
const playerUrls: string[] = [];
let lyricsCheck: LyricsCheck | undefined;
let fileDuration: number | undefined;

// ---------- storage helpers (localStorage may throw in private modes) ----------

function readJson<T>(key: string): T | undefined {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : undefined;
  } catch {
    return undefined;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    if (value === undefined) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage unavailable: the run still works, it just can't survive a crash */
  }
}

function history(): BenchRun[] {
  return readJson<BenchRun[]>(HISTORY_KEY) ?? [];
}

function pushHistory(run: BenchRun): void {
  const all = [run, ...history()].slice(0, HISTORY_MAX);
  writeJson(HISTORY_KEY, all);
  ui.historyCount.textContent = String(all.length);
}

// ---------- logging ----------

function log(text: string, level = 'info'): void {
  const time = new Date().toISOString().slice(11, 23);
  ui.log.textContent += `${time} ${level === 'info' ? '' : level.toUpperCase() + ' '}${text}\n`;
  if (ui.log.textContent!.length > 200_000) ui.log.textContent = ui.log.textContent!.slice(-150_000);
}

// ---------- backend and model selection ----------

const hasF16 = () => env.gpu.features?.includes('shader-f16') ?? false;

function resolveBackend(): Backend {
  const choice = ui.backend.value;
  if (choice === 'webgpu' || choice === 'wasm') return choice;
  // A software fallback adapter (e.g. SwiftShader) is far slower than WASM.
  return env.gpu.available && !env.gpu.isFallbackAdapter ? 'webgpu' : 'wasm';
}

const isMobile = () => env.isIOS || env.isAndroid;

function preferences(task: Task, backend: Backend): string[] {
  if (task === 'separation') return ['demucs-chain-fp16', 'demucs-fp16', 'demucs-fp32'];
  if (task === 'alignment') return backend === 'webgpu' ? ['mms-fa-q4', 'mms-fa-q4f16'] : ['mms-fa-q4', 'mms-fa-int8'];
  if (isMobile() || backend === 'wasm') return ['whisper-base-q8', 'whisper-tiny-q8'];
  return ['whisper-small-fp32-q4', 'whisper-small-q8', 'whisper-base-q8'];
}

function whyNot(model: ModelEntry, backend: Backend): string {
  if (!model.backends.includes(backend)) return `not for ${backend}`;
  if (model.requires.shaderF16 && !hasF16()) return 'needs shader-f16';
  return '';
}

function fillSelect(select: HTMLSelectElement, task: Task): void {
  const backend = resolveBackend();
  const previous = select.value;
  select.replaceChildren();
  for (const model of modelsFor(task)) {
    const option = document.createElement('option');
    option.value = model.id;
    const reason = whyNot(model, backend);
    option.textContent = `${model.name} — ${formatBytes(model.bytes)}${reason ? ` (${reason})` : ''}`;
    option.disabled = !!reason;
    select.append(option);
  }
  const runnable = (id: string) => {
    try {
      return canRun(modelById(id), backend, hasF16());
    } catch {
      return false;
    }
  };
  const pick = (previous && runnable(previous) ? previous : undefined) ?? preferences(task, backend).find(runnable) ?? modelsFor(task).find((m) => runnable(m.id))?.id;
  if (pick) select.value = pick;
}

function fillModels(): void {
  fillSelect(ui.sepModel, 'separation');
  fillSelect(ui.asrModel, 'transcription');
  fillSelect(ui.alignModel, 'alignment');
  void updateDownloadSize();
}

function selectedModels(): ModelEntry[] {
  const out: ModelEntry[] = [];
  if (ui.doSeparate.checked && ui.sepModel.value) out.push(modelById(ui.sepModel.value));
  if (ui.doTranscribe.checked && ui.asrModel.value) out.push(modelById(ui.asrModel.value));
  if (ui.doAlign.checked && ui.alignModel.value) out.push(modelById(ui.alignModel.value));
  return out;
}

async function bytesToDownload(models: ModelEntry[]): Promise<number> {
  let missing = 0;
  let ours: Cache | undefined;
  let theirs: Cache | undefined;
  try {
    ours = await caches.open('canta-models-v1');
    theirs = await caches.open('transformers-cache');
  } catch {
    return models.reduce((sum, m) => sum + m.bytes, 0);
  }
  for (const model of models) {
    for (const file of model.files) {
      const url = fileUrl(model, file.path);
      const hit = (await ours.match(url)) ?? (await theirs.match(url));
      if (!hit) missing += file.bytes;
    }
  }
  return missing;
}

async function updateDownloadSize(): Promise<number> {
  const models = selectedModels();
  const total = models.reduce((sum, m) => sum + m.bytes, 0);
  const missing = await bytesToDownload(models);
  ui.downloadSize.textContent =
    `Selected models: ${formatBytes(total)}. ` +
    (missing > 0 ? `To download now: ${formatBytes(missing)} (then cached on this device).` : 'All cached on this device.');
  return missing;
}

// ---------- environment ----------

function describeEnv(e: EnvInfo): string {
  const gpu = e.gpu.available
    ? `${[e.gpu.vendor, e.gpu.architecture, e.gpu.description].filter(Boolean).join(' / ') || 'adapter'}; shader-f16 ${hasF16() ? 'yes' : 'no'}${e.gpu.isFallbackAdapter ? '; software fallback' : ''}`
    : `not available (${e.gpu.error})`;
  return [
    `Browser:      ${e.userAgent}`,
    `Cores:        ${e.hardwareConcurrency ?? '?'}   Device memory hint: ${e.deviceMemoryGB ?? '?'} GB   iOS: ${e.isIOS ? 'yes' : 'no'}`,
    `Isolation:    crossOriginIsolated ${e.crossOriginIsolated ? 'yes (multi-threaded WASM)' : 'NO (single-threaded WASM)'}`,
    `WebGPU:       ${gpu}`,
    `Storage:      ${e.storage ? `${e.storage.usageMB} MB used of ${e.storage.quotaMB} MB; persistent ${e.storage.persisted ? 'yes' : 'no'}` : 'unknown'}`,
  ].join('\n');
}

// ---------- stage UI ----------

interface StageView {
  li: HTMLLIElement;
  status: HTMLSpanElement;
  bar: HTMLProgressElement;
  started: number;
  /** First 'run' progress event: time and units done, to estimate the remaining time. */
  runStarted?: number;
  runStartDone?: number;
  timer: ReturnType<typeof setInterval>;
  text: string;
  fraction: number;
}

function stageView(name: string): StageView {
  const li = document.createElement('li');
  const label = document.createElement('span');
  label.className = 'name';
  label.textContent = name;
  const status = document.createElement('span');
  status.className = 'status';
  const bar = document.createElement('progress');
  bar.max = 1;
  bar.value = 0;
  li.append(label, status, bar);
  ui.stages.append(li);
  const view: StageView = { li, status, bar, started: performance.now(), timer: 0 as never, text: 'starting', fraction: 0 };
  view.timer = setInterval(() => renderStage(view), 250);
  renderStage(view);
  return view;
}

function renderStage(view: StageView): void {
  const elapsed = (performance.now() - view.started) / 1000;
  let eta = '';
  if (view.runStarted !== undefined && view.runStartDone !== undefined && view.fraction > view.runStartDone && view.fraction < 1) {
    // Rate measured from the first progress event on, so model loading is not counted.
    const rate = (view.fraction - view.runStartDone) / ((performance.now() - view.runStarted) / 1000);
    eta = `, about ${Math.ceil((1 - view.fraction) / rate)} s left`;
  }
  view.status.textContent = `${view.text} — ${elapsed.toFixed(0)} s${eta}`;
}

function endStage(view: StageView, ok: boolean, text: string): void {
  clearInterval(view.timer);
  view.status.textContent = text;
  view.status.className = `status ${ok ? 'ok' : 'error'}`;
  view.bar.value = ok ? 1 : view.bar.value;
}

// ---------- running ----------

function saveCurrent(run: BenchRun): void {
  writeJson(CURRENT_KEY, run);
}

function render(run: BenchRun): void {
  ui.report.textContent = formatReport(run);
}

async function runWorkerStage<T>(run: BenchRun, name: StageName, modelId: string, request: WorkerRequest, transfer: Transferable[]): Promise<T> {
  const record: StageRecord = { stage: name, status: 'running', modelId, wallMs: 0, notes: [] };
  run.stages.push(record);
  saveCurrent(run); // if the page dies now, the next load reports this stage
  const view = stageView(name);
  const sampler = new MainMemorySampler();
  sampler.start();
  // Save progress at most once a second: if the browser kills the page (out of memory), the
  // next load reports how far this stage got.
  let lastSave = 0;
  const saveSoon = () => {
    const now = performance.now();
    if (now - lastSave < 1000) return;
    lastSave = now;
    saveCurrent(run);
  };
  try {
    const outcome = await runStage<T>(
      request,
      transfer,
      {
        onProbe: (sample) => {
          const p = record.livePeak ?? { wasmBytes: 0, gpuLiveBytes: 0, gpuPeakBytes: 0 };
          record.livePeak = {
            wasmBytes: Math.max(p.wasmBytes, sample.wasmBytes),
            gpuLiveBytes: Math.max(p.gpuLiveBytes, sample.gpuLiveBytes),
            gpuPeakBytes: Math.max(p.gpuPeakBytes, sample.gpuPeakBytes),
          };
          saveSoon();
        },
        onProgress: (phase, done, total, detail) => {
          record.progress = `${phase} ${phase === 'download' ? `${formatBytes(done)} / ${formatBytes(total)}` : `${done}/${total}`}${detail ? ` (${detail})` : ''}`;
          if (phase !== 'download' || done === total) {
            lastSave = 0; // phase changes are always saved
          }
          saveSoon();
          view.fraction = total > 0 ? done / total : 0;
          if (phase === 'run' && view.runStarted === undefined) {
            view.runStarted = performance.now();
            view.runStartDone = view.fraction;
          }
          view.bar.value = view.fraction;
          view.text = phase === 'download' ? `downloading ${formatBytes(done)} / ${formatBytes(total)}` : phase === 'load' ? 'loading model' : `running ${detail ?? ''}`;
        },
        onLog: (level, text) => log(`[${name}] ${text}`, level),
      },
      abort!.signal,
    );
    record.status = 'ok';
    record.wallMs = outcome.wallMs;
    record.stats = outcome.stats;
    endStage(view, true, `done in ${(outcome.wallMs / 1000).toFixed(1)} s on ${outcome.stats.backend}`);
    return outcome.result;
  } catch (error) {
    record.wallMs = performance.now() - view.started;
    const cancelled = error instanceof CancelledError;
    record.status = cancelled ? 'cancelled' : 'error';
    record.error = cancelled ? 'cancelled by user' : (error as Error).message;
    endStage(view, false, cancelled ? 'cancelled' : `failed: ${record.error}`);
    if (!cancelled) log(`[${name}] ${(error as Error & { workerStack?: string }).workerStack ?? (error as Error).stack ?? ''}`, 'error');
    throw error;
  } finally {
    record.main = sampler.stop();
    saveCurrent(run);
    render(run);
  }
}

async function runLocalStage<T>(run: BenchRun, name: StageName, fn: (record: StageRecord) => Promise<T> | T): Promise<T> {
  const record: StageRecord = { stage: name, status: 'running', wallMs: 0, notes: [] };
  run.stages.push(record);
  saveCurrent(run);
  const view = stageView(name);
  const t0 = performance.now();
  try {
    await new Promise((r) => setTimeout(r, 0)); // let the UI paint first
    const value = await fn(record);
    record.status = 'ok';
    record.wallMs = performance.now() - t0;
    endStage(view, true, `done in ${(record.wallMs / 1000).toFixed(1)} s`);
    return value;
  } catch (error) {
    record.status = 'error';
    record.wallMs = performance.now() - t0;
    record.error = (error as Error).message;
    endStage(view, false, `failed: ${record.error}`);
    throw error;
  } finally {
    saveCurrent(run);
    render(run);
  }
}

async function start(): Promise<void> {
  const file = ui.file.files?.[0];
  if (!file) return;
  const backend = resolveBackend();
  const missing = await updateDownloadSize();
  if (missing > 0 && isMobile() && !confirm(`This run will download ${formatBytes(missing)} of models. Continue?`)) return;
  if (missing > 0) await navigator.storage?.persist?.().catch(() => false);

  abort = new AbortController();
  ui.run.disabled = true;
  ui.cancel.disabled = false;
  ui.stages.replaceChildren();
  ui.listen.hidden = true;
  stems = undefined;
  lyricsCheck?.dispose();
  lyricsCheck = undefined;
  for (const url of playerUrls.splice(0)) URL.revokeObjectURL(url);
  ui.players.replaceChildren();

  const limit = Number(ui.limit.value);
  const threads = Number(ui.threads.value);
  const optLevel = ui.optLevel.value as OptLevel;
  const run: BenchRun = {
    app: { version: __APP_VERSION__, commit: __APP_COMMIT__ },
    startedAt: new Date().toISOString(),
    env,
    config: {
      backend,
      backendChoice: ui.backend.value,
      threads: threads || 'auto',
      optLevel,
      limitS: limit || 'none',
      separate: ui.doSeparate.checked ? ui.sepModel.value : 'off',
      transcribe: ui.doTranscribe.checked ? ui.asrModel.value : 'off',
      language: ui.language.value,
      align: ui.doAlign.checked ? ui.alignModel.value : 'off',
      alignWindowS: Number(ui.alignWindow.value),
      lyricsGiven: ui.lyrics.value.trim().length > 0,
      lyricsSynced: false,
    },
    stages: [],
    outcome: 'running',
  };
  lastRun = run;
  log(`Run started: ${JSON.stringify(run.config)}`);

  try {
    const pcm = await runLocalStage(run, 'decode', async (record) => {
      const decoded = await decodeFile(file, 44100);
      const total = decoded.left.length / decoded.sampleRate;
      const n = limit > 0 ? Math.min(decoded.left.length, Math.round(limit * decoded.sampleRate)) : decoded.left.length;
      run.input = { durationS: total, processedS: n / decoded.sampleRate, sampleRate: decoded.sampleRate };
      record.notes.push(`decoded ${total.toFixed(1)} s`);
      return { ...decoded, left: decoded.left.subarray(0, n).slice(), right: decoded.right.subarray(0, n).slice() };
    });

    let vocals: [Float32Array, Float32Array] = [pcm.left, pcm.right];
    if (ui.doSeparate.checked) {
      const left = pcm.left.slice();
      const right = pcm.right.slice();
      const result = await runWorkerStage<SeparateResult>(run, 'separate', ui.sepModel.value, { type: 'separate', modelId: ui.sepModel.value, backend, threads, optLevel, left, right }, [left.buffer, right.buffer]);
      vocals = result.vocals;
      stems = { vocals: result.vocals, instrumental: result.instrumental, sampleRate: pcm.sampleRate };
      ui.listen.hidden = false;
    }

    let mono16: Float32Array | undefined;
    if (ui.doTranscribe.checked || ui.doAlign.checked) {
      mono16 = await runLocalStage(run, 'prepare', (record) => {
        if (!ui.doSeparate.checked) record.notes.push('no separation: using the full mix');
        return resample(downmixToMono(vocals[0], vocals[1]), pcm.sampleRate, 16000);
      });
    }

    let transcript = '';
    if (ui.doTranscribe.checked && mono16) {
      const audio = mono16.slice();
      const result = await runWorkerStage<TranscribeResult>(run, 'transcribe', ui.asrModel.value, { type: 'transcribe', modelId: ui.asrModel.value, backend, threads, optLevel, language: ui.language.value as 'en' | 'pt', audio }, [audio.buffer]);
      transcript = result.text;
      run.transcript = transcript;
      log(`Transcript:\n${transcript}`);
    }

    if (ui.doAlign.checked && mono16) {
      // Pasted synced lyrics (LRC): align the text only; keep the line times as hints to compare.
      const pasted = parseLrc(ui.lyrics.value);
      run.config.lyricsSynced = pasted.timed;
      const lyrics = pasted.lines.length ? pasted.lines.map((l) => l.text).join('\n') : transcript;
      if (!lyrics) {
        run.stages.push({ stage: 'align', status: 'error', wallMs: 0, notes: [], error: 'no lyrics: paste lyrics or enable transcription' });
        throw new Error('no lyrics to align');
      }
      const audio = mono16.slice();
      const result = await runWorkerStage<AlignResult>(run, 'align', ui.alignModel.value, { type: 'align', modelId: ui.alignModel.value, backend, threads, optLevel, audio, lyrics, language: ui.language.value === 'pt' ? 'pt-BR' : 'en', windowSeconds: Number(ui.alignWindow.value) }, [audio.buffer]);
      run.aligned = result.words;
      log(`Aligned ${result.words.length} words over ${result.frames} frames`);
      if (pasted.timed) {
        const lineStarts = pasted.lines.map((_, i) => result.words.find((w) => w.line === i)?.start);
        const agreement = lineAgreement(lineStarts, pasted.lines.map((l) => l.time));
        const record = run.stages[run.stages.length - 1];
        if (agreement) {
          const pct = (x: number) => `${Math.round(x * 100)}%`;
          record.notes.push(
            `vs LRC line times: ${agreement.lines} lines, offset ${agreement.medianOffset >= 0 ? '+' : ''}${agreement.medianOffset.toFixed(2)} s, ` +
              `median error ${(agreement.medianError * 1000).toFixed(0)} ms after offset, ${pct(agreement.within200)} within 200 ms, ${pct(agreement.within500)} within 500 ms`,
          );
          render(run);
        }
      }
      lyricsCheck = new LyricsCheck(
        ui.check,
        stems ? { sampleRate: stems.sampleRate, main: stems.instrumental, vocals: stems.vocals } : { sampleRate: pcm.sampleRate, main: [pcm.left, pcm.right] },
        result.words,
      );
    }
    run.outcome = 'complete';
  } catch (error) {
    run.outcome = error instanceof CancelledError ? 'cancelled' : 'failed';
    log(`Run ${run.outcome}: ${(error as Error).message}`, 'error');
  } finally {
    writeJson(CURRENT_KEY, undefined);
    pushHistory(run);
    render(run);
    ui.run.disabled = false;
    ui.cancel.disabled = true;
    abort = undefined;
    void updateDownloadSize();
  }
}

// ---------- results ----------

async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    log('Copied to clipboard');
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    document.body.append(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    log(ok ? 'Copied to clipboard' : 'Copy failed: select the text and copy it by hand', ok ? 'info' : 'warn');
  }
}

function makePlayers(): void {
  if (!stems) return;
  for (const url of playerUrls.splice(0)) URL.revokeObjectURL(url);
  ui.players.replaceChildren();
  const add = (label: string, channels: Float32Array[]) => {
    const url = URL.createObjectURL(new Blob([encodeWav(channels, stems!.sampleRate)], { type: 'audio/wav' }));
    playerUrls.push(url);
    const p = document.createElement('p');
    p.textContent = label;
    const audio = document.createElement('audio');
    audio.controls = true;
    audio.src = url;
    ui.players.append(p, audio);
  };
  add('Instrumental', stems.instrumental);
  add('Vocals (guide)', stems.vocals);
}

function checkInterrupted(): void {
  const current = readJson<BenchRun>(CURRENT_KEY);
  if (!current) return;
  current.outcome = 'interrupted';
  const stage = current.stages.find((s) => s.status === 'running');
  ui.interruptedText.textContent = stage
    ? `The page stopped during the "${stage.stage}" stage. This usually means the browser ran out of memory and reloaded the page.`
    : 'The page stopped before the run finished.';
  ui.interruptedReport.textContent = formatReport(current);
  ui.interrupted.hidden = false;
  pushHistory(current);
  writeJson(CURRENT_KEY, undefined);
  ui.copyInterrupted.onclick = () => copyText(formatReport(current));
  ui.dismissInterrupted.onclick = () => (ui.interrupted.hidden = true);
}

// ---------- lyrics lookup ----------

/** Duration from the file's metadata, without decoding it (used to rank LRCLIB results). */
function readDuration(file: File): Promise<number | undefined> {
  return new Promise((resolve) => {
    const audio = document.createElement('audio');
    const url = URL.createObjectURL(file);
    const done = (value?: number) => {
      URL.revokeObjectURL(url);
      resolve(value && Number.isFinite(value) ? value : undefined);
    };
    audio.preload = 'metadata';
    audio.onloadedmetadata = () => done(audio.duration);
    audio.onerror = () => done(undefined);
    audio.src = url;
  });
}

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

async function lookupLyrics(): Promise<void> {
  const query = ui.lyricsQuery.value.trim();
  if (!query) {
    ui.lyricsStatus.textContent = 'Type the title and artist first.';
    return;
  }
  ui.lyricsLookup.disabled = true;
  ui.lyricsStatus.textContent = 'Searching LRCLIB…';
  ui.lyricsResults.replaceChildren();
  try {
    const results = rankResults(await searchLrclib(query), fileDuration).slice(0, 10);
    ui.lyricsStatus.textContent = results.length
      ? `${results.length} result${results.length > 1 ? 's' : ''}. Pick the one that matches your recording${fileDuration ? ` (your file: ${mmss(fileDuration)})` : ''}.`
      : 'Nothing found. Try other words, or paste the lyrics by hand.';
    for (const track of results) ui.lyricsResults.append(resultItem(track));
    log(`LRCLIB: ${results.length} results for the search`);
  } catch (error) {
    ui.lyricsStatus.textContent = error instanceof LrclibRateLimitError ? error.message : `Search failed: ${(error as Error).message}. You can still paste lyrics by hand.`;
  } finally {
    ui.lyricsLookup.disabled = false;
  }
}

function resultItem(track: LrclibTrack): HTMLLIElement {
  const li = document.createElement('li');
  const info = document.createElement('div');
  const title = document.createElement('strong');
  title.textContent = `${track.trackName} — ${track.artistName}`;
  const meta = document.createElement('div');
  meta.className = 'meta';
  const off = fileDuration !== undefined ? Math.abs(track.duration - fileDuration) : 0;
  meta.textContent = `${track.albumName ?? 'unknown album'} · ${mmss(track.duration)}${off > 3 ? ' (different length)' : ''}`;
  for (const [flag, label] of [
    [!!track.syncedLyrics, 'synced'],
    [!!track.hasWordSync, 'word-synced'],
    [track.instrumental, 'instrumental'],
  ] as const) {
    if (!flag) continue;
    const tag = document.createElement('span');
    tag.className = 'tag';
    tag.textContent = label;
    meta.append(tag);
  }
  info.append(title, meta);
  const use = document.createElement('button');
  use.type = 'button';
  use.textContent = 'Use';
  use.disabled = !lyricsOf(track);
  use.onclick = () => {
    ui.lyrics.value = lyricsOf(track);
    for (const el of ui.lyricsResults.querySelectorAll('li.chosen')) el.classList.remove('chosen');
    li.classList.add('chosen');
    ui.lyricsStatus.textContent = `Using ${track.syncedLyrics ? 'synced' : 'plain'} lyrics: ${track.trackName} — ${track.artistName} (${track.albumName ?? 'unknown album'}).`;
    log(`LRCLIB: using track ${track.id} (${track.syncedLyrics ? 'synced' : 'plain'})`);
  };
  li.append(info, use);
  return li;
}

// ---------- wiring ----------

async function init(): Promise<void> {
  env = await getEnvInfo();
  ui.env.textContent = describeEnv(env);
  checkInterrupted();
  ui.historyCount.textContent = String(history().length);
  fillModels();

  ui.backend.onchange = fillModels;
  const updateSearchLink = () => (ui.lyricsSearch.href = lrclibSearchPageUrl(ui.lyricsQuery.value));
  ui.lyricsQuery.oninput = updateSearchLink;
  ui.lyricsQuery.onkeydown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      void lookupLyrics();
    }
  };
  ui.lyricsLookup.onclick = () => void lookupLyrics();
  ui.file.addEventListener('change', () => {
    const file = ui.file.files?.[0];
    fileDuration = undefined;
    if (file) void readDuration(file).then((d) => (fileDuration = d));
    const name = file?.name;
    if (!name || ui.lyricsQuery.value.trim()) return;
    // A first guess from the file name; tags are read in Phase 1.
    ui.lyricsQuery.value = name.replace(/\.[^.]+$/, '').replace(/^\d+[\s._-]+/, '').replace(/[_]+/g, ' ').trim();
    updateSearchLink();
  });
  for (const el of [ui.sepModel, ui.asrModel, ui.alignModel, ui.doSeparate, ui.doTranscribe, ui.doAlign]) el.addEventListener('change', () => void updateDownloadSize());
  ui.form.onsubmit = (event) => {
    event.preventDefault();
    void start();
  };
  ui.cancel.onclick = () => abort?.abort();
  ui.clearCache.onclick = async () => {
    if (!confirm('Delete all downloaded models from this device?')) return;
    await clearModelCache();
    await caches.delete('transformers-cache').catch(() => false);
    log('Model caches deleted');
    void updateDownloadSize();
  };
  ui.makeAudio.onclick = makePlayers;
  ui.copy.onclick = () => lastRun && copyText(formatReport(lastRun));
  ui.copyAll.onclick = () => copyText(history().map(formatReport).join('\n\n' + '='.repeat(80) + '\n\n'));
  ui.downloadJson.onclick = () => {
    const blob = new Blob([JSON.stringify(history(), null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `canta-bench-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  ui.clearHistory.onclick = () => {
    writeJson(HISTORY_KEY, undefined);
    ui.historyCount.textContent = '0';
  };
  window.addEventListener('error', (e) => log(`Page error: ${e.message}`, 'error'));
  window.addEventListener('unhandledrejection', (e) => log(`Unhandled: ${String(e.reason)}`, 'error'));
  log(`Canta ${__APP_VERSION__} (${__APP_COMMIT__}); isolated=${self.crossOriginIsolated}`);
}

void init();

