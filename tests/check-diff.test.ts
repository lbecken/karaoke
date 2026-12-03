import { describe, expect, it } from 'vitest';
import { diffWords, lyricTokens } from '../src/check/diff';
import { charDistance, wordKeys } from '../src/check/words';
import { doc, heard } from './check-helpers';

describe('wordKeys', () => {
  it('ignores case, punctuation, accents and apostrophes', () => {
    expect(wordKeys('Coração,', 'pt-BR')).toEqual(['coracao']);
    expect(wordKeys('“Don’t”', 'en')).toEqual(['dont']);
    expect(wordKeys('—', 'en')).toEqual([]);
  });

  it('expands numbers and splits hyphens', () => {
    expect(wordKeys('1999', 'en')).toEqual(['nineteen', 'ninety', 'nine']);
    expect(wordKeys('99', 'pt-BR')).toEqual(['noventa', 'e', 'nove']);
    expect(wordKeys('self-control', 'en')).toEqual(['self', 'control']);
  });

  it('collapses held letters', () => {
    expect(wordKeys('Ooooh', 'en')).toEqual(['ooh']);
  });
});

describe('charDistance', () => {
  it('is 0 for equal words and 1 for nothing in common', () => {
    expect(charDistance('love', 'love')).toBe(0);
    expect(charDistance('abc', 'xyz')).toBe(1);
    expect(charDistance('love', 'loved')).toBeCloseTo(0.2);
  });
});

describe('diffWords', () => {
  it('matches identical text completely', () => {
    const d = doc([[1, 'Hello darkness my old friend'], [4, "I've come to talk with you again"]]);
    const diff = diffWords(lyricTokens(d), heard([[1, 'hello darkness my old friend'], [4, 'Ive come to talk with you again']]), 'en');
    expect(diff.summary).toEqual({ lyricsWords: 12, matched: 12, agreement: 1, heardWords: 12, heardUnmatched: 0 });
  });

  it('pairs a substitution with the similar word', () => {
    const d = doc([[0, 'I loved her so']]);
    const diff = diffWords(lyricTokens(d), heard([[0, 'I love her so']]), 'en');
    const sub = diff.ops.find((o) => o.kind === 'sub')!;
    expect(diff.lyricUnits[sub.lyric].key).toBe('loved');
    expect(diff.heardUnits[sub.heard].key).toBe('love');
    expect(diff.summary.agreement).toBeCloseTo(3 / 4);
  });

  it('never pairs words further apart than the time band', () => {
    const d = doc([[0, 'one two three']]);
    const diff = diffWords(lyricTokens(d), heard([[30, 'one two three']]), 'en');
    expect(diff.summary.matched).toBe(0);
    const unbanded = diffWords(lyricTokens(d), heard([[30, 'one two three']]), 'en', { bandSeconds: Infinity });
    expect(unbanded.summary.matched).toBe(3);
  });

  it('ignores the band when the lyrics are untimed', () => {
    const d = doc([[NaN, 'one two three']]);
    expect(diffWords(lyricTokens(d), heard([[300, 'one two three']]), 'en').summary.matched).toBe(3);
  });

  it('handles empty inputs', () => {
    expect(diffWords([], [], 'en').summary.agreement).toBe(1);
    expect(diffWords(lyricTokens(doc([[0, 'a b']])), [], 'en').summary).toMatchObject({ matched: 0, agreement: 0 });
  });

  it('stays fast at song size', () => {
    const letter = (k: number) => String.fromCharCode(97 + (k % 26));
    const words = Array.from({ length: 1500 }, (_, i) => `${letter(i)}${letter(Math.floor(i / 26) % 5)}o`);
    const lines: Array<[number, string]> = [];
    for (let i = 0; i < words.length; i += 6) lines.push([i * 0.5, words.slice(i, i + 6).join(' ')]);
    const t0 = performance.now();
    const diff = diffWords(lyricTokens(doc(lines)), heard([[0, words.join(' ')]]), 'en');
    expect(diff.summary.agreement).toBe(1);
    expect(performance.now() - t0).toBeLessThan(3000);
  });
});
