import { describe, expect, it } from 'vitest';
import { ctcForcedAlign } from '../src/align/ctc';

const BLANK = 0;

/** Emissions where frame ranges strongly prefer given tokens and blank elsewhere. */
function emissions(frames: number, vocab: number, segments: Array<[number, number, number]>): Float32Array {
  const lp = new Float32Array(frames * vocab);
  const low = Math.log(0.01 / (vocab - 1));
  for (let t = 0; t < frames; t++) {
    let tok = BLANK;
    for (const [token, a, b] of segments) if (t >= a && t < b) tok = token;
    for (let v = 0; v < vocab; v++) lp[t * vocab + v] = v === tok ? Math.log(0.99) : low;
  }
  return lp;
}

describe('ctcForcedAlign', () => {
  it('recovers token positions', () => {
    const lp = emissions(30, 5, [[1, 3, 6], [2, 10, 12], [3, 20, 25]]);
    const { spans } = ctcForcedAlign({ logProbs: lp, frames: 30, vocabSize: 5, tokens: [1, 2, 3], blankId: BLANK });
    expect(spans.map((s) => [s.token, s.start, s.end])).toEqual([[1, 3, 6], [2, 10, 12], [3, 20, 25]]);
    for (const s of spans) expect(s.confidence).toBeGreaterThan(0.9);
  });

  it('separates repeated tokens with a blank', () => {
    const lp = emissions(20, 4, [[1, 2, 5], [1, 8, 11]]);
    const { spans } = ctcForcedAlign({ logProbs: lp, frames: 20, vocabSize: 4, tokens: [1, 1], blankId: BLANK });
    expect(spans).toHaveLength(2);
    expect(spans[0].end).toBeLessThanOrEqual(spans[1].start);
    expect(spans[0].start).toBe(2);
    expect(spans[1].start).toBe(8);
  });

  it('works when the audio is exactly as long as required', () => {
    const lp = emissions(3, 4, []);
    const { spans } = ctcForcedAlign({ logProbs: lp, frames: 3, vocabSize: 4, tokens: [1, 1], blankId: BLANK });
    expect(spans.map((s) => [s.start, s.end])).toEqual([[0, 1], [2, 3]]);
  });

  it('throws when audio is too short', () => {
    const lp = emissions(2, 4, []);
    expect(() => ctcForcedAlign({ logProbs: lp, frames: 2, vocabSize: 4, tokens: [1, 1], blankId: BLANK })).toThrow(/too short/);
  });

  it('lets a virtual star token absorb untranscribed audio', () => {
    // Audio contains token 3 at frames 8..12 that is not in the text; star sits between 1 and 2.
    const lp = emissions(30, 4, [[1, 2, 5], [3, 8, 13], [2, 20, 23]]);
    const STAR = 4; // beyond vocab: virtual, log-prob 0
    const { spans } = ctcForcedAlign({ logProbs: lp, frames: 30, vocabSize: 4, tokens: [1, STAR, 2], blankId: BLANK, starId: STAR });
    const byToken = Object.fromEntries(spans.map((s) => [s.token, s]));
    expect(byToken[1].start).toBe(2);
    expect(byToken[2].start).toBe(20);
    expect(byToken[STAR].start).toBeGreaterThanOrEqual(5);
    expect(byToken[STAR].end).toBeLessThanOrEqual(20);
  });

  it('documents why the star is not free: log-prob 0 delays the next onset', () => {
    const lp = emissions(30, 4, [[1, 2, 5], [3, 8, 13], [2, 20, 23]]);
    const STAR = 4;
    const { spans } = ctcForcedAlign({ logProbs: lp, frames: 30, vocabSize: 4, tokens: [1, STAR, 2], blankId: BLANK, starId: STAR, starLogProb: 0 });
    const token2 = spans.find((s) => s.token === 2)!;
    expect(token2.start).toBe(22);
  });
});
