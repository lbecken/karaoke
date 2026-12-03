import { describe, expect, it } from 'vitest';
import { ensureSyllables, syllableTiming, type TimingDoc } from '../src/lyrics/timing';

const round = (xs: Array<{ text: string; start: number; end: number }>) => xs.map((s) => [s.text, +s.start.toFixed(3), +s.end.toFixed(3)]);

describe('syllableTiming', () => {
  it('takes each onset from the first letter of the syllable', () => {
    const starts = [1.0, 1.04, 1.1, 1.2, 1.3, 1.36, 1.42];
    expect(round(syllableTiming('morning', 'en', 1.0, 1.6, 'morning', starts))).toEqual([
      ['morn', 1.0, 1.3],
      ['ing', 1.3, 1.6],
    ]);
  });

  it('maps accented and punctuated display text onto the aligner letters', () => {
    // "Coração," → aligner "coracao"; syllables "Co" "ra" "ção,".
    const starts = [2.0, 2.05, 2.2, 2.25, 2.5, 2.55, 2.6];
    expect(round(syllableTiming('"Coração,', 'pt-BR', 2.0, 3.0, 'coracao', starts))).toEqual([
      ['"Co', 2.0, 2.2],
      ['ra', 2.2, 2.5],
      ['ção,', 2.5, 3.0],
    ]);
  });

  it('looks further into the syllable when its first letter was not aligned', () => {
    const starts = [0, 0.1, NaN, 0.5, 0.6, 0.7];
    expect(round(syllableTiming('pastor', 'pt-BR', 0, 1, 'pastor', starts)).map((s) => s[1])).toEqual([0, 0.5]);
  });

  it('falls back to proportional onsets for spoken numbers or missing data', () => {
    expect(round(syllableTiming('morning', 'en', 0, 0.7, 'mourning', [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.65]))).toEqual([
      ['morn', 0, 0.4],
      ['ing', 0.4, 0.7],
    ]);
    expect(round(syllableTiming('morning', 'en', 0, 0.7))).toEqual([
      ['morn', 0, 0.4],
      ['ing', 0.4, 0.7],
    ]);
    expect(syllableTiming('16', 'pt-BR', 1, 2, 'dezesseis', [1, 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8])).toEqual([{ text: '16', start: 1, end: 2 }]);
  });

  it('keeps one-syllable words whole', () => {
    expect(syllableTiming("don't", 'en', 3, 3.4, "don't", [3, 3.1, 3.2, 3.25, 3.3])).toEqual([{ text: "don't", start: 3, end: 3.4 }]);
  });

  it('upgrades version 1 documents', () => {
    const doc: TimingDoc = {
      version: 1,
      language: 'en',
      timing: 'aligned',
      createdAt: 0,
      lines: [{ text: 'sailing home', start: 1, end: 2, words: [{ text: 'sailing', start: 1, end: 1.7, confidence: 1, edited: false }, { text: 'home', start: 1.7, end: 2, confidence: 1, edited: false }] }],
    };
    ensureSyllables(doc);
    expect(doc.lines[0].words.map((w) => w.syllables?.map((s) => s.text).join('-'))).toEqual(['sail-ing', 'home']);
  });
});
