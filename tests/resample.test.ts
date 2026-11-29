import { describe, expect, it } from 'vitest';
import { resample } from '../src/audio/resample';

function sine(freq: number, rate: number, seconds: number): Float32Array {
  const out = new Float32Array(Math.round(rate * seconds));
  for (let i = 0; i < out.length; i++) out[i] = Math.sin((2 * Math.PI * freq * i) / rate);
  return out;
}

function amplitude(x: Float32Array, from: number, to: number): number {
  let sum = 0;
  for (let i = from; i < to; i++) sum += x[i] * x[i];
  return Math.sqrt((2 * sum) / (to - from));
}

describe('resample', () => {
  it('keeps the expected length for 44.1 kHz → 16 kHz', () => {
    const out = resample(new Float32Array(44100), 44100, 16000);
    expect(out.length).toBe(16000);
  });

  it('preserves an in-band sine (phase and amplitude)', () => {
    const out = resample(sine(440, 44100, 1), 44100, 16000);
    const expected = sine(440, 16000, 1);
    let maxErr = 0;
    for (let i = 500; i < out.length - 500; i++) maxErr = Math.max(maxErr, Math.abs(out[i] - expected[i]));
    expect(maxErr).toBeLessThan(0.01);
  });

  it('removes content above the new Nyquist frequency', () => {
    const out = resample(sine(12000, 44100, 1), 44100, 16000);
    expect(amplitude(out, 500, out.length - 500)).toBeLessThan(0.01);
  });

  it('handles integer ratios (48 kHz → 16 kHz) and upsampling', () => {
    const down = resample(sine(300, 48000, 0.5), 48000, 16000);
    expect(amplitude(down, 200, down.length - 200)).toBeCloseTo(1, 1);
    const up = resample(sine(300, 16000, 0.5), 16000, 44100);
    expect(up.length).toBe(22050);
    expect(amplitude(up, 500, up.length - 500)).toBeCloseTo(1, 1);
  });

  it('returns a copy when rates are equal', () => {
    const input = sine(100, 8000, 0.1);
    const out = resample(input, 8000, 8000);
    expect(out).not.toBe(input);
    expect(Array.from(out)).toEqual(Array.from(input));
  });
});
