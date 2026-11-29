import { describe, expect, it } from 'vitest';
import { segmentByLoudness } from '../src/audio/segment';

const RATE = 16000;

/** Builds a signal from [startSec, endSec] voiced regions (220 Hz tone) over faint noise. */
function signal(seconds: number, voiced: Array<[number, number]>): Float32Array {
  const out = new Float32Array(seconds * RATE);
  let seed = 1;
  for (let i = 0; i < out.length; i++) {
    seed = (seed * 16807) % 2147483647;
    out[i] = ((seed / 2147483647) * 2 - 1) * 0.0005; // ≈ -70 dBFS residue
  }
  for (const [a, b] of voiced) {
    for (let i = Math.round(a * RATE); i < Math.round(b * RATE); i++) out[i] += 0.3 * Math.sin((2 * Math.PI * 220 * i) / RATE);
  }
  return out;
}

const sec = (samples: number) => samples / RATE;

describe('segmentByLoudness', () => {
  it('returns nothing for silence', () => {
    expect(segmentByLoudness(new Float32Array(RATE * 5), RATE)).toEqual([]);
  });

  it('skips instrumental gaps and pads voiced regions', () => {
    const segs = segmentByLoudness(signal(60, [[5, 10], [40, 45]]), RATE);
    expect(segs).toHaveLength(2);
    expect(sec(segs[0].start)).toBeCloseTo(4.8, 1);
    expect(sec(segs[0].end)).toBeCloseTo(10.2, 1);
    expect(sec(segs[1].start)).toBeCloseTo(39.8, 1);
  });

  it('merges phrases separated by short gaps', () => {
    const segs = segmentByLoudness(signal(30, [[2, 4], [4.2, 6], [6.8, 9]]), RATE);
    expect(segs).toHaveLength(1);
    expect(sec(segs[0].start)).toBeCloseTo(1.8, 1);
    expect(sec(segs[0].end)).toBeCloseTo(9.2, 1);
  });

  it('never produces chunks longer than maxChunk', () => {
    const segs = segmentByLoudness(signal(120, [[1, 100]]), RATE, { maxChunk: 28 });
    expect(segs.length).toBeGreaterThanOrEqual(4);
    for (const s of segs) expect(sec(s.end - s.start)).toBeLessThanOrEqual(28 + 1e-6);
    // Contiguous cover of the region.
    for (let i = 1; i < segs.length; i++) expect(segs[i].start).toBe(segs[i - 1].end);
  });

  it('does not merge across gaps longer than maxMergeGap', () => {
    const segs = segmentByLoudness(signal(30, [[2, 4], [7, 9]]), RATE, { maxMergeGap: 1.5 });
    expect(segs).toHaveLength(2);
  });

  it('drops very short clicks', () => {
    const segs = segmentByLoudness(signal(20, [[5, 5.05], [10, 12]]), RATE);
    expect(segs).toHaveLength(1);
    expect(sec(segs[0].start)).toBeCloseTo(9.8, 1);
  });
});
