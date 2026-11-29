/**
 * Windowed acoustic-model inference for CTC alignment of long audio. wav2vec2/MMS frames
 * are 20 ms (320 samples) with a 400-sample receptive field and no padding, so frame g of
 * the whole song always covers samples [g·320, g·320+400). Each window is run with some
 * context on both sides and only its central frames are kept, which keeps attention memory
 * bounded (it grows with the square of the window length).
 */

export interface Window {
  /** Input sample range. */
  sampleStart: number;
  sampleEnd: number;
  /** Global frames [frameStart, frameEnd) kept from this window. */
  frameStart: number;
  frameEnd: number;
  /** Local frame index of frameStart. */
  localOffset: number;
}

export function frameCount(samples: number, frameSamples = 320, receptiveField = 400): number {
  return samples < receptiveField ? 0 : Math.floor((samples - receptiveField) / frameSamples) + 1;
}

export function planWindows(
  totalSamples: number,
  windowSeconds: number,
  contextSeconds: number,
  sampleRate = 16000,
  frameSamples = 320,
  receptiveField = 400,
): Window[] {
  const total = frameCount(totalSamples, frameSamples, receptiveField);
  const keep = Math.max(1, Math.round((windowSeconds * sampleRate) / frameSamples));
  const context = Math.round((contextSeconds * sampleRate) / frameSamples);
  const windows: Window[] = [];
  for (let g0 = 0; g0 < total; g0 += keep) {
    const g1 = Math.min(total, g0 + keep);
    const first = Math.max(0, g0 - context);
    const sampleStart = first * frameSamples;
    const sampleEnd = Math.min(totalSamples, (Math.min(total, g1 + context) - 1) * frameSamples + receptiveField);
    windows.push({ sampleStart, sampleEnd, frameStart: g0, frameEnd: g1, localOffset: g0 - first });
  }
  return windows;
}

/** Zero mean, unit variance (Wav2Vec2FeatureExtractor do_normalize), over the whole input. */
export function normalizeWaveform(x: Float32Array): Float32Array {
  let mean = 0;
  for (let i = 0; i < x.length; i++) mean += x[i];
  mean /= x.length || 1;
  let variance = 0;
  for (let i = 0; i < x.length; i++) variance += (x[i] - mean) ** 2;
  variance /= x.length || 1;
  const inv = 1 / Math.sqrt(variance + 1e-7);
  const out = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) out[i] = (x[i] - mean) * inv;
  return out;
}

/** In-place log-softmax per row over the `allowed` columns; other columns become -Infinity. */
export function logSoftmaxRows(logits: Float32Array, rows: number, cols: number, allowed: Uint8Array): void {
  for (let r = 0; r < rows; r++) {
    const o = r * cols;
    let max = -Infinity;
    for (let c = 0; c < cols; c++) if (allowed[c] && logits[o + c] > max) max = logits[o + c];
    let sum = 0;
    for (let c = 0; c < cols; c++) if (allowed[c]) sum += Math.exp(logits[o + c] - max);
    const lse = max + Math.log(sum);
    for (let c = 0; c < cols; c++) logits[o + c] = allowed[c] ? logits[o + c] - lse : -Infinity;
  }
}
