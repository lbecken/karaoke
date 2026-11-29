/// <reference lib="webworker" />
// Whisper transcription of the vocal stem with transformers.js.
import '../metrics/probe'; // must be first
import { configureOrt, defaultThreads } from '../lib/ort'; // before transformers.js (wasm paths)
import { WhisperPreTrainedModel, env, pipeline, type AutomaticSpeechRecognitionPipeline } from '@huggingface/transformers';
import { normalizeRms } from '../audio/pcm';
import { segmentByLoudness } from '../audio/segment';
import { modelById } from '../models';
import { Probe, forwardConsole, handle, log, newStats, post, progress } from './kit';
import type { TranscribeRequest, TranscribeResult, TranscribedWord } from './protocol';

forwardConsole();

env.allowLocalModels = false;
env.useBrowserCache = true;
// Otherwise transformers.js re-fetches the ORT loader and runs it from a blob: URL, and the
// WASM thread workers would then start from that blob instead of our self-hosted file.
env.useWasmCache = false;

// transformers.js 4.3.2 keeps the KV cache alive in word-timestamp mode and leaks ~100 MB per
// window on WebGPU (huggingface/transformers.js#1967). Dispose it when the caller did not ask
// for it. Remove once the upstream fix (PR #1968) ships.
const originalGenerate = WhisperPreTrainedModel.prototype.generate;
WhisperPreTrainedModel.prototype.generate = async function (this: unknown, args: Record<string, unknown>) {
  const out = (await originalGenerate.call(this, args as never)) as { sequences?: unknown; past_key_values?: { dispose?: () => Promise<void> } };
  if (out && typeof out === 'object' && 'sequences' in out && !('past_key_values' in args)) await out.past_key_values?.dispose?.();
  return out as never;
} as typeof originalGenerate;

interface ChunkOutput {
  text: string;
  chunks?: Array<{ text: string; timestamp: [number, number | null] }>;
}

handle(async (data) => {
  const request = data as TranscribeRequest;
  const model = modelById(request.modelId);
  const threads = request.threads > 0 ? (self.crossOriginIsolated ? request.threads : 1) : defaultThreads();
  configureOrt(threads);
  const stats = newStats(request.backend, threads);
  const probe = new Probe();

  // Download + load (one call in transformers.js; split by the time the last file finished).
  const t0 = performance.now();
  const loaded = new Map<string, number>();
  let lastDone = t0;
  let networkSeen = false;
  const transcriber = (await pipeline('automatic-speech-recognition', model.repo, {
    revision: model.revision,
    device: request.backend,
    dtype: model.dtype as never,
    ...(request.optLevel !== 'auto' ? { session_options: { graphOptimizationLevel: request.optLevel } } : {}),
    progress_callback: (event: { status: string; file?: string; loaded?: number; total?: number }) => {
      if (event.status === 'download') networkSeen = true;
      if (event.status === 'progress' && event.file) {
        loaded.set(event.file, event.loaded ?? 0);
        const sum = [...loaded.values()].reduce((a, b) => a + b, 0);
        progress('download', sum, model.bytes, event.file);
      }
      if (event.status === 'done') lastDone = performance.now();
    },
  })) as AutomaticSpeechRecognitionPipeline;
  const t1 = performance.now();
  stats.downloadMs = lastDone - t0;
  stats.loadMs = t1 - lastDone;
  stats.downloadBytes = model.bytes;
  stats.fromCache = !networkSeen;
  progress('load', 1, 1);
  probe.sample();

  // Segment on vocal loudness: never fixed 30 s windows, and skip silence entirely.
  const h0 = performance.now();
  const segments = segmentByLoudness(request.audio, 16000);
  stats.hostMs += performance.now() - h0;
  const voicedSeconds = segments.reduce((sum, s) => sum + (s.end - s.start) / 16000, 0);
  log(`${segments.length} voiced chunks, ${voicedSeconds.toFixed(1)} s of ${(request.audio.length / 16000).toFixed(1)} s`);

  const result: TranscribeResult = { text: '', words: [], chunks: [] };
  for (const [i, seg] of segments.entries()) {
    progress('run', i, segments.length, `chunk ${i + 1}/${segments.length}`);
    const h1 = performance.now();
    const chunk = normalizeRms(request.audio.subarray(seg.start, seg.end), 0.1);
    const r0 = performance.now();
    stats.hostMs += r0 - h1;
    const out = (await transcriber(chunk, {
      language: request.language,
      task: 'transcribe',
      return_timestamps: 'word',
    } as never)) as ChunkOutput;
    const ms = performance.now() - r0;
    stats.runMs += ms;
    const offset = seg.start / 16000;
    const words: TranscribedWord[] = (out.chunks ?? []).map((w) => ({
      text: w.text.trim(),
      start: offset + w.timestamp[0],
      end: offset + (w.timestamp[1] ?? w.timestamp[0]),
    }));
    result.words.push(...words);
    result.chunks.push({ start: offset, end: seg.end / 16000, text: out.text.trim(), ms: Math.round(ms) });
    probe.sample();
  }
  result.text = result.chunks.map((c) => c.text).join('\n');
  await transcriber.dispose();

  probe.stop();
  stats.peak = probe.peak;
  stats.extra.chunks = segments.length;
  stats.extra.voicedSeconds = Math.round(voicedSeconds * 10) / 10;
  stats.extra.words = result.words.length;
  stats.extra.kvCacheLeakFix = true;
  post({ type: 'done', result, stats });
});
