/**
 * Host-side signal processing for browser exports of HTDemucs v4 that take the
 * spectrogram as an input (the "timcsy contract", used by timcsy/demucs-web-onnx,
 * monteslu/htdemucs-web-onnx and kreiners/htdemucs-fp16-web-onnx).
 *
 * Model inputs for one 7.8 s segment (343 980 samples at 44.1 kHz):
 *   mix  float32 [1, 2, 343980]          planar L, R
 *   spec float32 [1, 4, 2048, 336]       [Lre, Lim, Rre, Rim] × bin × frame
 * Model outputs:
 *   x    float32 [1, 4, 4, 2048, 336]    per stem, same layout as spec
 *   xt   float32 [1, 4, 2, 343980]       per stem time-domain branch
 * Stem s = xt[s] + istft(x[s]). Stem order: drums, bass, other, vocals.
 *
 * STFT: n_fft 4096, hop 1024, periodic Hann, scaled 1/√n_fft; the segment is reflect-padded
 * 1536 left / 1620 right, then centre-padded 2048 each side; frames 2..337 and bins 0..2047
 * are kept. Parameters follow timcsy/demucs-web (MIT); this is an independent implementation.
 */

import { fft } from './fft';

export const SAMPLE_RATE = 44100;
export const SEGMENT = 343980;
export const N_FFT = 4096;
export const HOP = 1024;
export const BINS = 2048;
export const FRAMES = 336;
export const STEMS = ['drums', 'bass', 'other', 'vocals'] as const;
export const VOCALS = 3;

const PAD = (HOP / 2) * 3; // 1536
const PAD_RIGHT = PAD + Math.ceil(SEGMENT / HOP) * HOP - SEGMENT; // 1620
const CENTER = N_FFT / 2;
const FRAME_OFFSET = 2;
const SPEC_SIZE = BINS * FRAMES;

let hann: Float64Array | undefined;
function window(): Float64Array {
  if (!hann) {
    hann = new Float64Array(N_FFT);
    for (let i = 0; i < N_FFT; i++) hann[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / N_FFT));
  }
  return hann;
}

/** Reflect padding without repeating the edge sample (numpy/torch "reflect"). */
export function reflectPad(signal: Float32Array, left: number, right: number): Float32Array {
  const n = signal.length;
  const out = new Float32Array(left + n + right);
  const at = (i: number): number => {
    // Fold index into [0, n) by reflection.
    const period = 2 * (n - 1);
    let j = ((i % period) + period) % period;
    if (j >= n) j = period - j;
    return signal[j];
  };
  for (let i = 0; i < left; i++) out[i] = at(i - left);
  out.set(signal, left);
  for (let i = 0; i < right; i++) out[left + n + i] = at(n + i);
  return out;
}

/**
 * Builds the `spec` input for one segment (both channels at once: the left channel goes in
 * the real part and the right in the imaginary part of one complex FFT).
 */
export function segmentSpectrogram(left: Float32Array, right: Float32Array): Float32Array {
  if (left.length !== SEGMENT || right.length !== SEGMENT) throw new Error('segment length mismatch');
  const padL = reflectPad(reflectPad(left, PAD, PAD_RIGHT), CENTER, CENTER);
  const padR = reflectPad(reflectPad(right, PAD, PAD_RIGHT), CENTER, CENTER);
  const w = window();
  const scale = 1 / Math.sqrt(N_FFT);
  const re = new Float64Array(N_FFT);
  const im = new Float64Array(N_FFT);
  const spec = new Float32Array(4 * SPEC_SIZE);
  for (let f = 0; f < FRAMES; f++) {
    const start = (f + FRAME_OFFSET) * HOP;
    for (let i = 0; i < N_FFT; i++) {
      re[i] = padL[start + i] * w[i];
      im[i] = padR[start + i] * w[i];
    }
    fft(re, im);
    for (let k = 0; k < BINS; k++) {
      const nk = k === 0 ? 0 : N_FFT - k;
      // Split the two real signals: X = (Z[k] + conj Z[N-k]) / 2, Y = (Z[k] - conj Z[N-k]) / 2i.
      const lr = 0.5 * (re[k] + re[nk]);
      const li = 0.5 * (im[k] - im[nk]);
      const rr = 0.5 * (im[k] + im[nk]);
      const ri = -0.5 * (re[k] - re[nk]);
      const idx = k * FRAMES + f;
      spec[idx] = lr * scale;
      spec[SPEC_SIZE + idx] = li * scale;
      spec[2 * SPEC_SIZE + idx] = rr * scale;
      spec[3 * SPEC_SIZE + idx] = ri * scale;
    }
  }
  return spec;
}

/**
 * Inverse of `segmentSpectrogram` for one stem's spectrogram (`specs` holds [Lre, Lim, Rre,
 * Rim] × bin × frame starting at `offset`). Returns SEGMENT samples per channel.
 */
export function segmentIstft(specs: Float32Array, offset: number): { left: Float32Array; right: Float32Array } {
  const framesPadded = FRAMES + 2 * FRAME_OFFSET;
  const length = (framesPadded - 1) * HOP + N_FFT;
  const outL = new Float64Array(length);
  const outR = new Float64Array(length);
  const wsum = new Float64Array(length);
  const w = window();
  const scale = Math.sqrt(N_FFT) / N_FFT; // undo the forward scale and the unnormalised inverse
  const re = new Float64Array(N_FFT);
  const im = new Float64Array(N_FFT);
  for (let fp = 0; fp < framesPadded; fp++) {
    const start = fp * HOP;
    for (let i = 0; i < N_FFT; i++) wsum[start + i] += w[i] * w[i];
    const f = fp - FRAME_OFFSET;
    if (f < 0 || f >= FRAMES) continue; // zero frames contribute nothing but window weight
    // Z = A + iB where A, B are the Hermitian spectra of the real left and right outputs.
    re.fill(0);
    im.fill(0);
    for (let k = 0; k < BINS; k++) {
      const idx = offset + k * FRAMES + f;
      const ar = specs[idx];
      const ai = specs[idx + SPEC_SIZE];
      const br = specs[idx + 2 * SPEC_SIZE];
      const bi = specs[idx + 3 * SPEC_SIZE];
      if (k === 0) {
        // DC is real for a real signal: drop the imaginary parts (as irfft does).
        re[0] = ar;
        im[0] = br;
        continue;
      }
      re[k] = ar - bi;
      im[k] = ai + br;
      {
        // Bin N-k holds conj(A[k]) + i·conj(B[k]).
        re[N_FFT - k] = ar + bi;
        im[N_FFT - k] = -ai + br;
      }
    }
    // Nyquist bin (k = N/2) is zero in the model's output.
    fft(re, im, true);
    for (let i = 0; i < N_FFT; i++) {
      outL[start + i] += re[i] * scale * w[i];
      outR[start + i] += im[i] * scale * w[i];
    }
  }
  const crop = CENTER + PAD;
  const left = new Float32Array(SEGMENT);
  const right = new Float32Array(SEGMENT);
  for (let i = 0; i < SEGMENT; i++) {
    const j = crop + i;
    const norm = wsum[j] > 1e-8 ? 1 / wsum[j] : 0;
    left[i] = outL[j] * norm;
    right[i] = outR[j] * norm;
  }
  return { left, right };
}

/** Segment start positions with 25% overlap; the last segment may run past the end (zero-padded). */
export function planSegments(totalSamples: number, overlap = 0.25): number[] {
  const stride = Math.floor(SEGMENT * (1 - overlap));
  const starts = [0];
  while (starts[starts.length - 1] + SEGMENT < totalSamples) starts.push(starts[starts.length - 1] + stride);
  return starts;
}

/**
 * Overlap-add weight: a trapezoid with ramps of stride/2, except no ramp at the very start
 * and end of the track (so the edges keep full weight).
 */
export function segmentWeight(i: number, segmentIndex: number, segmentCount: number, overlap = 0.25): number {
  const ramp = Math.floor(SEGMENT * (1 - overlap)) / 2;
  const fadeIn = segmentIndex === 0 ? 1 : Math.min(1, (i + 1) / ramp);
  const fadeOut = segmentIndex === segmentCount - 1 ? 1 : Math.min(1, (SEGMENT - i) / ramp);
  return Math.min(fadeIn, fadeOut);
}

/** Accumulates segment outputs into full-length vocal and instrumental stems. */
export class StemAccumulator {
  readonly vocals: [Float32Array, Float32Array];
  readonly instrumental: [Float32Array, Float32Array];
  private readonly starts: number[];

  constructor(readonly totalSamples: number) {
    this.starts = planSegments(totalSamples);
    this.vocals = [new Float32Array(totalSamples), new Float32Array(totalSamples)];
    this.instrumental = [new Float32Array(totalSamples), new Float32Array(totalSamples)];
  }

  get segmentStarts(): readonly number[] {
    return this.starts;
  }

  /** Copies the (zero-padded) input segment for index `s`. */
  static slice(channel: Float32Array, start: number): Float32Array {
    const out = new Float32Array(SEGMENT);
    out.set(channel.subarray(start, Math.min(channel.length, start + SEGMENT)));
    return out;
  }

  /**
   * Adds one segment's model outputs. `x` and `xt` are the raw output tensors' data for a
   * batch of one: x [4 stems][4][2048][336], xt [4 stems][2][343980].
   */
  add(segmentIndex: number, x: Float32Array, xt: Float32Array): void {
    const start = this.starts[segmentIndex];
    const count = this.starts.length;
    // Sum the non-vocal stems' spectrograms first: the iSTFT is linear, so this needs two
    // inverse transforms per segment instead of four.
    const stemSpec = 4 * SPEC_SIZE;
    const accompaniment = new Float32Array(stemSpec);
    for (let s = 0; s < 4; s++) {
      if (s === VOCALS) continue;
      const base = s * stemSpec;
      for (let i = 0; i < stemSpec; i++) accompaniment[i] += x[base + i];
    }
    const vocalFreq = segmentIstft(x, VOCALS * stemSpec);
    const accFreq = segmentIstft(accompaniment, 0);
    const n = Math.min(SEGMENT, this.totalSamples - start);
    for (let c = 0; c < 2; c++) {
      const vocal = this.vocals[c];
      const inst = this.instrumental[c];
      const vf = c === 0 ? vocalFreq.left : vocalFreq.right;
      const af = c === 0 ? accFreq.left : accFreq.right;
      const vt = VOCALS * 2 * SEGMENT + c * SEGMENT;
      for (let i = 0; i < n; i++) {
        const w = segmentWeight(i, segmentIndex, count);
        let acc = af[i];
        for (let s = 0; s < 4; s++) if (s !== VOCALS) acc += xt[s * 2 * SEGMENT + c * SEGMENT + i];
        vocal[start + i] += w * (xt[vt + i] + vf[i]);
        inst[start + i] += w * acc;
      }
    }
  }

  /** Divides by the summed overlap weights. Call once after all segments were added. */
  finish(): void {
    const count = this.starts.length;
    const stride = count > 1 ? this.starts[1] : SEGMENT;
    for (let i = 0; i < this.totalSamples; i++) {
      let wsum = 0;
      const sHi = Math.min(count - 1, Math.floor(i / stride));
      for (let s = sHi; s >= 0 && i - this.starts[s] < SEGMENT; s--) wsum += segmentWeight(i - this.starts[s], s, count);
      if (wsum > 0) {
        const inv = 1 / wsum;
        this.vocals[0][i] *= inv;
        this.vocals[1][i] *= inv;
        this.instrumental[0][i] *= inv;
        this.instrumental[1][i] *= inv;
      }
    }
  }
}
