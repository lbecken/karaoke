/** Benchmark run records and their plain-text form (what the owner copies and sends). */

import type { EnvInfo } from '../metrics/env';
import type { MainMemoryPeak } from '../metrics/main-memory';
import type { ProbeSample } from '../metrics/probe';
import type { StageStats } from '../workers/protocol';

export type StageName = 'decode' | 'separate' | 'prepare' | 'transcribe' | 'align';

export interface StageRecord {
  stage: StageName;
  status: 'ok' | 'error' | 'cancelled' | 'running';
  modelId?: string;
  wallMs: number;
  stats?: StageStats;
  error?: string;
  main?: MainMemoryPeak;
  notes: string[];
  /** Saved while running, so an interrupted run shows how far the stage got. */
  progress?: string;
  livePeak?: ProbeSample;
}

export interface BenchRun {
  app: { version: string; commit: string };
  startedAt: string;
  env: EnvInfo;
  input?: { durationS: number; processedS: number; sampleRate: number };
  config: Record<string, string | number | boolean>;
  stages: StageRecord[];
  transcript?: string;
  aligned?: Array<{ text: string; start: number; end: number; confidence: number }>;
  outcome: 'running' | 'complete' | 'failed' | 'cancelled' | 'interrupted';
}

const mb = (bytes?: number) => (bytes === undefined ? '-' : `${Math.round(bytes / 2 ** 20)} MB`);
const sec = (ms?: number) => (ms === undefined ? '-' : `${(ms / 1000).toFixed(1)} s`);
const pad = (s: string, n: number) => (s.length >= n ? s + ' ' : s + ' '.repeat(n - s.length));

function gpuLine(env: EnvInfo): string {
  const g = env.gpu;
  if (!g.available) return `no (${g.error ?? 'unavailable'})`;
  const f16 = g.features?.includes('shader-f16') ? 'yes' : 'no';
  const name = [g.vendor, g.architecture, g.device, g.description].filter(Boolean).join(' / ') || 'unknown adapter';
  return `yes: ${name}; shader-f16 ${f16}; maxBufferSize ${mb(g.limits?.maxBufferSize)}; maxStorageBinding ${mb(g.limits?.maxStorageBufferBindingSize)}${g.isFallbackAdapter ? '; FALLBACK ADAPTER' : ''}`;
}

export function formatReport(run: BenchRun): string {
  const e = run.env;
  const lines: string[] = [];
  lines.push(`Canta Phase 0 benchmark ${run.app.version} (${run.app.commit}) — ${run.startedAt} — outcome: ${run.outcome.toUpperCase()}`);
  lines.push(`Browser   ${e.userAgent}`);
  lines.push(`Device    platform ${e.platform ?? '?'}; iOS ${e.isIOS ? 'yes' : 'no'}; Android ${e.isAndroid ? 'yes' : 'no'}; cores ${e.hardwareConcurrency ?? '?'}; deviceMemory ${e.deviceMemoryGB ?? '?'} GB; screen ${e.screen}`);
  lines.push(`Isolation crossOriginIsolated ${e.crossOriginIsolated ? 'yes' : 'NO'}; SharedArrayBuffer ${e.sharedArrayBuffer ? 'yes' : 'no'}; WASM SIMD ${e.wasmSimd ? 'yes' : 'no'}`);
  lines.push(`WebGPU    ${gpuLine(e)}`);
  if (e.storage) lines.push(`Storage   quota ${e.storage.quotaMB ?? '?'} MB; used ${e.storage.usageMB ?? '?'} MB; persisted ${e.storage.persisted ? 'yes' : 'no'}`);
  if (run.input) lines.push(`Input     ${run.input.durationS.toFixed(1)} s at ${run.input.sampleRate} Hz; processed ${run.input.processedS.toFixed(1)} s`);
  lines.push(`Config    ${Object.entries(run.config).map(([k, v]) => `${k}=${v}`).join('; ')}`);
  lines.push('');
  lines.push(pad('Stage', 11) + pad('Status', 10) + pad('Backend', 8) + pad('Thr', 4) + pad('Model', 26) + pad('Download', 20) + pad('Load', 8) + pad('Run', 9) + pad('Host', 8) + pad('Wall', 9) + pad('xRT', 7) + pad('WASM', 9) + pad('GPU buf', 9) + 'Main heap / UA mem');
  const audioS = run.input?.processedS ?? 0;
  for (const s of run.stages) {
    const st = s.stats;
    const download = st ? `${mb(st.downloadBytes)} ${st.fromCache ? 'cached' : sec(st.downloadMs)}` : '-';
    const compute = st ? st.runMs + st.hostMs : s.wallMs;
    const xrt = audioS > 0 && compute > 0 && s.stage !== 'decode' && s.stage !== 'prepare' ? `${(audioS / (compute / 1000)).toFixed(2)}x` : '-';
    lines.push(
      pad(s.stage, 11) +
        pad(s.status, 10) +
        pad(st?.backend ?? '-', 8) +
        pad(st ? String(st.threads) : '-', 4) +
        pad(s.modelId ?? '-', 26) +
        pad(download, 20) +
        pad(sec(st?.loadMs), 8) +
        pad(sec(st?.runMs), 9) +
        pad(sec(st?.hostMs), 8) +
        pad(sec(s.wallMs), 9) +
        pad(xrt, 7) +
        pad(mb(st?.peak.wasmBytes), 9) +
        pad(st ? mb(st.peak.gpuPeakBytes) : '-', 9) +
        `${mb(s.main?.jsHeapBytes)} / ${mb(s.main?.uaSpecificBytes)}`,
    );
  }
  for (const s of run.stages) {
    const extra = s.stats ? Object.entries(s.stats.extra).map(([k, v]) => `${k}=${v}`) : [];
    const notes = [...extra, ...s.notes];
    if (s.status === 'running') {
      if (s.progress) notes.push(`last progress: ${s.progress}`);
      if (s.livePeak) notes.push(`peak so far: WASM ${mb(s.livePeak.wasmBytes)}, GPU buffers ${mb(s.livePeak.gpuPeakBytes)}`);
    }
    if (s.error) notes.unshift(`ERROR: ${s.error}`);
    if (notes.length) lines.push(`  ${s.stage}: ${notes.join('; ')}`);
  }
  if (run.transcript !== undefined) {
    lines.push('');
    lines.push(`Transcript (first 400 chars): ${run.transcript.replace(/\s+/g, ' ').slice(0, 400)}`);
  }
  if (run.aligned?.length) {
    lines.push('');
    lines.push('Aligned words (first 12): ' + run.aligned.slice(0, 12).map((w) => `${w.text}@${w.start.toFixed(2)}-${w.end.toFixed(2)}(${w.confidence.toFixed(2)})`).join(' '));
  }
  lines.push('');
  lines.push('xRT = audio seconds processed per second of compute (run + host). Memory columns are peaks: WASM = WebAssembly memory in the worker; GPU buf = live WebGPU buffers created by the worker (a lower bound); Main heap / UA mem = Chromium-only page heap / whole-page measurement.');
  return lines.join('\n');
}
