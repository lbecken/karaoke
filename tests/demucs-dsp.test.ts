import { describe, expect, it } from 'vitest';
import { fft } from '../src/separation/fft';
import {
  BINS, FRAMES, SEGMENT, StemAccumulator, VOCALS, planSegments, reflectPad, segmentIstft, segmentSpectrogram, segmentWeight,
} from '../src/separation/demucs-dsp';

function noise(n: number, seed: number): Float32Array {
  const out = new Float32Array(n);
  let x = seed;
  for (let i = 0; i < n; i++) {
    x = (x * 16807) % 2147483647;
    out[i] = (x / 2147483647) * 2 - 1;
  }
  return out;
}

const SPEC = 4 * BINS * FRAMES;
const EDGE = 3072;

describe('fft', () => {
  it('matches a naive DFT', () => {
    const n = 64;
    const input = noise(n, 3);
    const re = Float64Array.from(input);
    const im = new Float64Array(n);
    fft(re, im);
    for (const k of [0, 1, 5, 31, 32, 63]) {
      let sr = 0;
      let si = 0;
      for (let t = 0; t < n; t++) {
        sr += input[t] * Math.cos((-2 * Math.PI * k * t) / n);
        si += input[t] * Math.sin((-2 * Math.PI * k * t) / n);
      }
      expect(re[k]).toBeCloseTo(sr, 6);
      expect(im[k]).toBeCloseTo(si, 6);
    }
  });

  it('inverts', () => {
    const re = Float64Array.from(noise(256, 5));
    const im = Float64Array.from(noise(256, 7));
    const r0 = re.slice();
    const i0 = im.slice();
    fft(re, im);
    fft(re, im, true);
    for (let i = 0; i < 256; i++) {
      expect(re[i] / 256).toBeCloseTo(r0[i], 9);
      expect(im[i] / 256).toBeCloseTo(i0[i], 9);
    }
  });
});

describe('reflectPad', () => {
  it('reflects without repeating the edge', () => {
    const out = reflectPad(Float32Array.from([1, 2, 3, 4]), 2, 3);
    expect(Array.from(out)).toEqual([3, 2, 1, 2, 3, 4, 3, 2, 1]);
  });
});

describe('Demucs STFT', () => {
  it('round-trips a segment through spectrogram and iSTFT', () => {
    const left = noise(SEGMENT, 11);
    const right = noise(SEGMENT, 13);
    const spec = segmentSpectrogram(left, right);
    expect(spec.length).toBe(SPEC);
    const back = segmentIstft(spec, 0);
    // Demucs drops the first and last two STFT frames by design, so ~1.5k samples at each
    // segment edge are attenuated (the overlap-add fades hide them). The interior must match.
    let maxErr = 0;
    for (let i = EDGE; i < SEGMENT - EDGE; i++) maxErr = Math.max(maxErr, Math.abs(back.left[i] - left[i]), Math.abs(back.right[i] - right[i]));
    expect(maxErr).toBeLessThan(0.02);
  });

  it('keeps left and right separate', () => {
    const left = noise(SEGMENT, 17);
    const silent = new Float32Array(SEGMENT);
    const back = segmentIstft(segmentSpectrogram(left, silent), 0);
    let energy = 0;
    for (let i = 0; i < SEGMENT; i++) energy += back.right[i] ** 2;
    expect(Math.sqrt(energy / SEGMENT)).toBeLessThan(1e-3);
  });
});

describe('segment planning and overlap-add', () => {
  it('covers the track with 25% overlap', () => {
    expect(planSegments(SEGMENT)).toEqual([0]);
    const starts = planSegments(3 * SEGMENT);
    expect(starts[1]).toBe(Math.floor(SEGMENT * 0.75));
    expect(starts[starts.length - 1] + SEGMENT).toBeGreaterThanOrEqual(3 * SEGMENT);
  });

  it('gives full weight at the track edges', () => {
    expect(segmentWeight(0, 0, 3)).toBe(1);
    expect(segmentWeight(SEGMENT - 1, 2, 3)).toBe(1);
    expect(segmentWeight(0, 1, 3)).toBeLessThan(0.01);
  });

  it('reconstructs the input when the "model" returns the mix as vocals', () => {
    const total = Math.round(2.2 * SEGMENT);
    const left = noise(total, 19);
    const right = noise(total, 23);
    const acc = new StemAccumulator(total);
    acc.segmentStarts.forEach((start, s) => {
      const segL = StemAccumulator.slice(left, start);
      const segR = StemAccumulator.slice(right, start);
      const x = new Float32Array(4 * SPEC);
      x.set(segmentSpectrogram(segL, segR), VOCALS * SPEC);
      const xt = new Float32Array(4 * 2 * SEGMENT);
      acc.add(s, x, xt);
    });
    acc.finish();
    let maxV = 0;
    let maxI = 0;
    for (let i = EDGE; i < total - EDGE; i += 7) {
      maxV = Math.max(maxV, Math.abs(acc.vocals[0][i] - left[i]), Math.abs(acc.vocals[1][i] - right[i]));
      maxI = Math.max(maxI, Math.abs(acc.instrumental[0][i]), Math.abs(acc.instrumental[1][i]));
    }
    expect(maxV).toBeLessThan(0.03); // adds a little from the faded segment edges
    expect(maxI).toBe(0);
  });
});
