import { describe, expect, it } from 'vitest';
import { lineAgreement, parseLrc } from '../src/lyrics/lrc';

describe('parseLrc', () => {
  it('reads synced lines, metadata and repeated tags', () => {
    const doc = parseLrc(['[ar:Someone]', '[ti:Song]', '[00:12.50]First line', '[00:15.00]', '[00:20.10][01:05.00]Chorus line', '[00:30.00]Second <00:30.50>with <00:31.00>words'].join('\n'));
    expect(doc.timed).toBe(true);
    expect(doc.meta).toEqual({ ar: 'Someone', ti: 'Song' });
    expect(doc.lines).toEqual([
      { text: 'First line', time: 12.5 },
      { text: 'Chorus line', time: 20.1 },
      { text: 'Second with words', time: 30, words: [{ text: 'Second' }, { text: 'with', time: 30.5 }, { text: 'words', time: 31 }] },
      { text: 'Chorus line', time: 65 },
    ]);
  });

  it('leaves plain lyrics alone, including brackets inside text', () => {
    const doc = parseLrc('Hello [softly] world\n\nSecond line');
    expect(doc.timed).toBe(false);
    expect(doc.lines.map((l) => l.text)).toEqual(['Hello [softly] world', 'Second line']);
  });

  it('applies the offset tag and accepts mm:ss:xx', () => {
    const doc = parseLrc('[offset:+500]\n[01:02:50]Line');
    expect(doc.lines[0].time).toBeCloseTo(62.0);
  });
});

describe('lineAgreement', () => {
  it('separates a constant offset from line errors', () => {
    const lrc = [10, 20, 30, 40, 50];
    const aligned = [10.3, 20.3, 30.4, 40.2, 51.3];
    const a = lineAgreement(aligned, lrc)!;
    expect(a.medianOffset).toBeCloseTo(0.3);
    expect(a.medianError).toBeCloseTo(0.1);
    expect(a.within200).toBeCloseTo(0.8);
    expect(a.within500).toBeCloseTo(0.8);
  });
});
