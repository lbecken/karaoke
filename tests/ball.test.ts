import { describe, expect, it } from 'vitest';
import { ballAt, buildHops, displayAt, HOP_MAX, lineSchedule } from '../src/player/ball';
import type { TimingDoc } from '../src/lyrics/timing';

/** A document whose lines are given as lists of syllable onsets (each syllable its own word). */
function doc(lines: number[][]): TimingDoc {
  return {
    version: 2,
    language: 'en',
    timing: 'aligned',
    createdAt: 0,
    lines: lines.map((onsets) => ({
      text: onsets.map((_, i) => `w${i}`).join(' '),
      start: onsets[0],
      end: onsets[onsets.length - 1] + 0.4,
      words: onsets.map((t, i) => ({ text: `w${i}`, start: t, end: t + 0.4, confidence: 1, edited: false, syllables: [{ text: `w${i}`, start: t, end: t + 0.4 }] })),
    })),
  };
}

describe('lineSchedule', () => {
  const d = doc([
    [5, 5.5, 6],
    [6.8, 7.2],
    [20, 20.5],
  ]);
  const slots = lineSchedule(d);

  it('counts in after a long gap (and before the first line)', () => {
    expect(slots[0].beats).toEqual([2, 3, 4]);
    expect(slots[0].entry).toBe(2);
    expect(slots[2].beats).toEqual([17, 18, 19]);
  });

  it('brings the next line in early after a short gap, once the last syllable has landed', () => {
    expect(slots[1].beats).toBeUndefined();
    expect(slots[1].entry).toBeCloseTo(6.56); // 6.8 - 0.6 × 0.4 (gap of 0.4 s after the 6.4 end)
    expect(slots[1].entry).toBeGreaterThan(6.15); // after 6 + 0.15
  });

  it('never schedules a line before the previous one when lines overlap', () => {
    const overlap = lineSchedule(doc([[1, 2, 3], [2.5, 3.5]]));
    expect(overlap[1].entry).toBeGreaterThanOrEqual(overlap[0].entry);
    expect(overlap[1].entry).toBeLessThanOrEqual(2.5);
  });
});

describe('displayAt', () => {
  const d = doc([
    [5, 5.5, 6],
    [6.8, 7.2],
    [20, 20.5],
  ]);
  const slots = lineSchedule(d);
  it('rests, counts in, sings and rests again in the gap', () => {
    expect(displayAt(d, slots, 1)).toEqual({ line: -1, mode: 'rest', next: 0 });
    expect(displayAt(d, slots, 2.1)).toEqual({ line: 0, mode: 'countin', next: 1, beat: 3 });
    expect(displayAt(d, slots, 3.5)).toMatchObject({ mode: 'countin', beat: 2 });
    expect(displayAt(d, slots, 4.2)).toMatchObject({ mode: 'countin', beat: 1 });
    expect(displayAt(d, slots, 5.2)).toEqual({ line: 0, mode: 'sing', next: 1 });
    expect(displayAt(d, slots, 6.5)).toEqual({ line: 0, mode: 'sing', next: 1 });
    expect(displayAt(d, slots, 6.6)).toEqual({ line: 1, mode: 'sing', next: 2 });
    expect(displayAt(d, slots, 10)).toEqual({ line: 1, mode: 'rest', next: 2 });
    expect(displayAt(d, slots, 17.5)).toMatchObject({ line: 2, mode: 'countin', beat: 3 });
  });
});

describe('ball path', () => {
  const slot = { line: 0, entry: 0.5 };
  const hops = buildHops(slot, [1, 1.4, 3], [10, 50, 90], 0, { scale: 40 });

  it('lands on each syllable at its onset', () => {
    expect(ballAt(hops, 1)).toEqual({ x: 10, y: 0 });
    expect(ballAt(hops, 1.4)).toEqual({ x: 50, y: 0 });
    expect(ballAt(hops, 3)).toEqual({ x: 90, y: 0 });
    expect(ballAt(hops, 4)).toEqual({ x: 90, y: 0 });
  });

  it('flies a parabola between onsets, highest halfway', () => {
    const mid = ballAt(hops, 1.2);
    expect(mid.x).toBeCloseTo(30);
    const quarter = ballAt(hops, 1.1);
    expect(mid.y).toBeGreaterThan(quarter.y);
    expect(quarter.y).toBeCloseTo(0.75 * mid.y);
  });

  it('waits on a held syllable and takes off shortly before the next one', () => {
    expect(ballAt(hops, 2)).toEqual({ x: 50, y: 0 });
    const takeoff = 3 - HOP_MAX;
    expect(ballAt(hops, takeoff + 0.01).y).toBeGreaterThan(0);
  });

  it('jumps higher over longer gaps, up to a cap', () => {
    const short = buildHops(slot, [1, 1.1], [0, 10], 0, { scale: 40 })[1].h;
    const long = buildHops(slot, [1, 1.5], [0, 10], 0, { scale: 40 })[1].h;
    const veryLong = buildHops(slot, [1, 9], [0, 10], 0, { scale: 40 })[1].h;
    expect(long).toBeGreaterThan(short);
    expect(veryLong).toBeLessThanOrEqual(0.9 * 40);
  });

  it('hops in place on count-in beats, then onto the first syllable', () => {
    const countIn = buildHops({ line: 0, entry: 2, beats: [2, 3, 4] }, [5, 5.5], [100, 140], 20, { scale: 40 });
    expect(ballAt(countIn, 2.5).x).toBe(20);
    expect(ballAt(countIn, 2.5).y).toBeGreaterThan(0);
    expect(ballAt(countIn, 3)).toEqual({ x: 20, y: 0 });
    expect(ballAt(countIn, 5)).toEqual({ x: 100, y: 0 });
  });

  it('does not fly with reduced motion', () => {
    expect(ballAt(hops, 1.2, true)).toEqual({ x: 10, y: 0 });
    expect(ballAt(hops, 1.4, true)).toEqual({ x: 50, y: 0 });
  });
});
