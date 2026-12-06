import { describe, expect, it } from 'vitest';
import { applyTaps, lowConfidenceWords, mergeEditedLines, moveLine, nudgeLine } from '../src/lyrics/edit';
import { parseLrc, writeLrc } from '../src/lyrics/lrc';
import { timingFromLrcWords, type TimingDoc } from '../src/lyrics/timing';

function doc(lines: Array<{ text: string; words: Array<[number, number, number?]> }>): TimingDoc {
  return {
    version: 2,
    language: 'en',
    timing: 'aligned',
    createdAt: 0,
    lines: lines.map((l) => {
      const texts = l.text.split(' ');
      const words = l.words.map(([s, e, c], i) => ({ text: texts[i], start: s, end: e, confidence: c ?? 0.9, edited: false, syllables: [{ text: texts[i], start: s, end: e }] }));
      return { text: l.text, start: words[0].start, end: words[words.length - 1].end, words };
    }),
  };
}

const base = doc([
  { text: 'one two', words: [[1, 1.5], [1.6, 2.0]] },
  { text: 'three four', words: [[3, 3.4], [3.5, 4.0]] },
  { text: 'five', words: [[8, 9]] },
]);

describe('moving lines', () => {
  it('moves a line keeping its internal timing and marks it edited', () => {
    const d = moveLine(base, 1, 3.5);
    expect(d.lines[1].start).toBeCloseTo(3.5);
    expect(d.lines[1].words.map((w) => +w.start.toFixed(2))).toEqual([3.5, 4.0]);
    expect(d.lines[1].words.every((w) => w.edited)).toBe(true);
    expect(d.lines[1].words[0].syllables![0].start).toBeCloseTo(3.5);
    expect(base.lines[1].start).toBe(3); // input unchanged
  });

  it('shortens the previous line when the moved line would overlap it', () => {
    const d = moveLine(base, 1, 1.8);
    expect(d.lines[0].end).toBeLessThanOrEqual(1.75 + 1e-9);
    expect(d.lines[0].words[0].start).toBe(1);
    expect(d.lines[0].words.every((w) => !w.edited)).toBe(true);
  });

  it('shortens the moved line before the next one', () => {
    const d = moveLine(base, 1, 7.5);
    expect(d.lines[1].end).toBeLessThanOrEqual(7.95 + 1e-9);
  });

  it('nudges and applies taps in order', () => {
    expect(nudgeLine(base, 2, -0.1).lines[2].start).toBeCloseTo(7.9);
    const tapped = applyTaps(base, [
      { line: 1, time: 3.2 },
      { line: 2, time: 8.4 },
    ]);
    expect(tapped.lines.map((l) => +l.start.toFixed(2))).toEqual([1, 3.2, 8.4]);
  });
});

describe('low-confidence words', () => {
  it('marks only the least sure few, below the ceiling', () => {
    const d = doc([{ text: 'a b c d e f g h i j k l', words: [[0, 1, 0.9], [1, 2, 0.05], [2, 3, 0.8], [3, 4, 0.7], [4, 5, 0.9], [5, 6, 0.6], [6, 7, 0.2], [7, 8, 0.9], [8, 9, 0.9], [9, 10, 0.9], [10, 11, 0.9], [11, 12, 0.9]] }]);
    expect([...lowConfidenceWords(d)]).toEqual(['0:1', '0:6']);
    const sure = doc([{ text: 'a b', words: [[0, 1, 0.8], [1, 2, 0.7]] }]);
    expect(lowConfidenceWords(sure).size).toBe(0);
  });
});

describe('keeping hand-timed lines', () => {
  it('restores edited lines with unchanged text, matched by occurrence', () => {
    const chorus = doc([
      { text: 'la la', words: [[1, 1.5], [1.5, 2]] },
      { text: 'verse words', words: [[3, 3.5], [3.5, 4]] },
      { text: 'la la', words: [[6, 6.5], [6.5, 7]] },
    ]);
    const edited = moveLine(chorus, 2, 6.4); // the second "la la" timed by hand
    const realigned = doc([
      { text: 'la la', words: [[1.1, 1.5], [1.5, 2]] },
      { text: 'verse changed', words: [[3, 3.5], [3.5, 4]] },
      { text: 'la la', words: [[5.9, 6.5], [6.5, 7]] },
    ]);
    const merged = mergeEditedLines(realigned, edited);
    expect(merged.lines[2].start).toBeCloseTo(6.4);
    expect(merged.lines[2].words[0].edited).toBe(true);
    expect(merged.lines[0].start).toBeCloseTo(1.1); // not edited: aligner wins
    expect(mergeEditedLines(realigned, undefined)).toBe(realigned);
  });
});

describe('enhanced LRC', () => {
  it('writes line and word tags and reads them back', () => {
    const lrc = writeLrc(base, { title: 'Song', artist: 'Someone', lengthS: 125 });
    expect(lrc).toContain('[ti:Song]');
    expect(lrc).toContain('[length:02:05]');
    expect(lrc).toContain('[00:01.00]<00:01.00>one <00:01.60>two <00:02.00>');
    const back = parseLrc(lrc);
    expect(back.lines[1]).toMatchObject({ text: 'three four', time: 3, end: 4, words: [{ text: 'three', time: 3 }, { text: 'four', time: 3.5 }] });
    const timing = timingFromLrcWords(back.lines, 'en', 10)!;
    expect(timing.timing).toBe('imported');
    expect(timing.lines.map((l) => l.words.map((w) => [w.text, +w.start.toFixed(2), +w.end.toFixed(2)]))).toEqual([
      [['one', 1, 1.6], ['two', 1.6, 2]],
      [['three', 3, 3.5], ['four', 3.5, 4]],
      [['five', 8, 9]],
    ]);
    expect(timing.lines[0].words[0].edited).toBe(true);
  });

  it('spreads untagged words and ignores files without word tags', () => {
    const parsed = parseLrc('[00:10.00]<00:10.00>a b c <00:13.00>d <00:14.00>');
    const t = timingFromLrcWords(parsed.lines, 'en', 30)!;
    expect(t.lines[0].words.map((w) => +w.start.toFixed(2))).toEqual([10, 11, 12, 13]);
    expect(timingFromLrcWords(parseLrc('[00:10.00]plain line').lines, 'en', 30)).toBeUndefined();
  });
});
