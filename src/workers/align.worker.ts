/// <reference lib="webworker" />
// Forced alignment of known lyrics against the vocal stem with the MMS CTC aligner.
import '../metrics/probe'; // must be first
import { ctcForcedAlign } from '../align/ctc';
import { frameCount, logSoftmaxRows, normalizeWaveform, planWindows } from '../align/emissions';
import { buildTokens, parseLyrics, wordTimings } from '../align/text';
import { configureOrt, createSession, defaultThreads, ort, tensorData } from '../lib/ort';
import { alignerText } from '../lyrics/normalize';
import { modelById } from '../models';
import { downloadModel } from './download';
import { Probe, forwardConsole, handle, newStats, post, progress } from './kit';
import type { AlignRequest, AlignResult } from './protocol';

forwardConsole();

handle(async (data) => {
  const request = data as AlignRequest;
  const model = modelById(request.modelId);
  const threads = request.threads > 0 ? (self.crossOriginIsolated ? request.threads : 1) : defaultThreads();
  configureOrt(threads);
  const stats = newStats(request.backend, threads);
  const probe = new Probe();

  const files = await downloadModel(model, stats);
  const vocabJson = JSON.parse(new TextDecoder().decode(files.get('vocab.json'))) as Record<string, number>;
  const onnxPath = model.files.find((f) => f.path.endsWith('.onnx'))!.path;

  const t0 = performance.now();
  progress('load', 0, 1);
  const session = await createSession(files.get(onnxPath)!, request.backend, { optLevel: request.optLevel });
  files.clear();
  stats.loadMs = performance.now() - t0;
  probe.sample();

  // Vocabulary: blank plus single characters; pad, </s> and unk are excluded from the softmax
  // (as torchaudio's MMS_FA bundle does). The star token is virtual, one past the end.
  const vocabSize = Math.max(...Object.values(vocabJson)) + 1;
  const blankId = vocabJson['<blank>'] ?? vocabJson['-'] ?? vocabJson['<pad>'];
  const allowed = new Uint8Array(vocabSize);
  const charIds = new Map<string, number>();
  for (const [token, id] of Object.entries(vocabJson)) {
    if (id === blankId) allowed[id] = 1;
    else if ([...token].length === 1) {
      allowed[id] = 1;
      charIds.set(token, id);
    }
  }
  const starId = vocabSize;

  // Emissions, window by window.
  const h0 = performance.now();
  const audio = normalizeWaveform(request.audio);
  const frames = frameCount(audio.length, model.frameSamples, model.receptiveField);
  const windows = planWindows(audio.length, request.windowSeconds, 2, 16000, model.frameSamples, model.receptiveField);
  const logits = new Float32Array(frames * vocabSize);
  stats.hostMs += performance.now() - h0;
  for (const [i, w] of windows.entries()) {
    progress('run', i, windows.length, `window ${i + 1}/${windows.length}`);
    const input = new ort.Tensor('float32', audio.slice(w.sampleStart, w.sampleEnd), [1, w.sampleEnd - w.sampleStart]);
    const r0 = performance.now();
    const out = await session.run({ [model.inputName ?? session.inputNames[0]]: input });
    const tensor = out[session.outputNames[0]];
    const values = await tensorData(tensor);
    stats.runMs += performance.now() - r0;
    const [, localFrames, cols] = tensor.dims as number[];
    if (cols !== vocabSize) throw new Error(`Aligner returned ${cols} classes, vocab has ${vocabSize}`);
    const keep = w.frameEnd - w.frameStart;
    if (w.localOffset + keep > localFrames) throw new Error(`Window ${i}: ${localFrames} frames, needed ${w.localOffset + keep}`);
    logits.set(values.subarray(w.localOffset * cols, (w.localOffset + keep) * cols), w.frameStart * cols);
    tensor.dispose();
    probe.sample();
  }
  await session.release();

  // Viterbi.
  progress('run', windows.length, windows.length, 'Viterbi');
  const v0 = performance.now();
  logSoftmaxRows(logits, frames, vocabSize, allowed);
  const words = parseLyrics(request.lyrics, (word) => alignerText(word, request.language ?? 'en'));
  const { tokens, tokenWord, tokenChar } = buildTokens(words, charIds, starId);
  const { spans } = ctcForcedAlign({ logProbs: logits, frames, vocabSize, tokens, blankId, starId });
  const frameSeconds = (model.frameSamples ?? 320) / 16000;
  const timed = wordTimings(words, spans, tokenWord, frameSeconds);
  // Per-character onsets, for syllable timing (Phase 3).
  const charStarts = words.map((w) => new Array<number>([...w.norm].length).fill(NaN));
  for (const span of spans) {
    const w = tokenWord[span.index];
    if (w >= 0) charStarts[w][tokenChar[span.index]] = span.start * frameSeconds;
  }
  const viterbiMs = performance.now() - v0;
  stats.hostMs += viterbiMs;

  probe.stop();
  stats.peak = probe.peak;
  stats.extra.windows = windows.length;
  stats.extra.frames = frames;
  stats.extra.tokens = tokens.length;
  stats.extra.viterbiMs = Math.round(viterbiMs);
  stats.extra.backpointerMB = Math.round((frames * (2 * tokens.length + 1)) / 2 ** 20);

  const result: AlignResult = {
    words: timed.map((w, i) => ({ text: w.text, line: w.line, start: w.start, end: w.end, confidence: w.confidence, norm: w.norm, charStarts: charStarts[i] })),
    frames,
    tokens: tokens.length,
  };
  post({ type: 'done', result, stats });
});
