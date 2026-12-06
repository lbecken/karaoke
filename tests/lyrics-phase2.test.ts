import { describe, expect, it } from 'vitest';
import { detectSongLanguage } from '../src/languages';
import { alignerText } from '../src/lyrics/normalize';
import { cleanLyrics } from '../src/lyrics/clean';
import { expandNumbers, numberToWords } from '../src/lyrics/numbers';
import { positionAt, timingFromAlignment, timingFromLrc, wordProgress } from '../src/lyrics/timing';

describe('numberToWords', () => {
  it('speaks English cardinals and years', () => {
    expect(numberToWords(0, 'en')).toBe('zero');
    expect(numberToWords(21, 'en')).toBe('twenty-one');
    expect(numberToWords(101, 'en')).toBe('one hundred one');
    expect(numberToWords(1999, 'en')).toBe('nineteen ninety-nine');
    expect(numberToWords(1905, 'en')).toBe('nineteen oh five');
    expect(numberToWords(2000, 'en')).toBe('two thousand');
    expect(numberToWords(2024, 'en')).toBe('twenty twenty-four');
    expect(numberToWords(3500, 'en')).toBe('three thousand five hundred');
    expect(numberToWords(1_000_000, 'en')).toBe('one million');
  });

  it('speaks Brazilian Portuguese cardinals', () => {
    expect(numberToWords(16, 'pt-BR')).toBe('dezesseis');
    expect(numberToWords(21, 'pt-BR')).toBe('vinte e um');
    expect(numberToWords(100, 'pt-BR')).toBe('cem');
    expect(numberToWords(101, 'pt-BR')).toBe('cento e um');
    expect(numberToWords(1001, 'pt-BR')).toBe('mil e um');
    expect(numberToWords(1100, 'pt-BR')).toBe('mil e cem');
    expect(numberToWords(1999, 'pt-BR')).toBe('mil novecentos e noventa e nove');
    expect(numberToWords(2000, 'pt-BR')).toBe('dois mil');
    expect(numberToWords(2_500_000, 'pt-BR')).toBe('dois milhões quinhentos mil');
  });

  it('expands numbers, ordinals and & inside text', () => {
    expect(expandNumbers('99 problems', 'en')).toBe('ninety-nine problems');
    expect(expandNumbers('1st time & 2nd', 'en')).toBe('first time and second');
    expect(expandNumbers('1º amor', 'pt-BR')).toBe('primeiro amor');
    expect(expandNumbers('a 1ª vez', 'pt-BR')).toBe('a primeira vez');
    expect(alignerText('16', 'pt-BR')).toBe('dezesseis');
    expect(alignerText("Rock'n'roll!", 'en')).toBe("rock'n'roll");
  });
});

describe('detectSongLanguage', () => {
  it('tells English from Portuguese', () => {
    expect(detectSongLanguage("Well, it's not far down to paradise\nAt least it's not for me")).toBe('en');
    expect(detectSongLanguage('Eu sei que vou te amar\nPor toda a minha vida eu vou te amar')).toBe('pt-BR');
    expect(detectSongLanguage('', 'pt-BR')).toBe('pt-BR');
  });
});

describe('cleanLyrics', () => {
  it('drops section labels and repeat markers, keeps sung parentheses', () => {
    const { lines, synced } = cleanLyrics('[Verse 1]\nHello there\n(oh oh)\nSing it again x2\n\n[Chorus: Someone]\n♪\nLast line (2x)');
    expect(synced).toBe(false);
    expect(lines.map((l) => l.text)).toEqual(['Hello there', '(oh oh)', 'Sing it again', 'Last line']);
  });

  it('keeps LRC times', () => {
    const { lines, synced } = cleanLyrics('[00:10.00]First\n[00:12.50]Second');
    expect(synced).toBe(true);
    expect(lines).toEqual([
      { text: 'First', time: 10 },
      { text: 'Second', time: 12.5 },
    ]);
  });
});

describe('timing document', () => {
  const lines = [{ text: 'one two' }, { text: 'three' }, { text: 'four five' }];
  const words = [
    { text: 'one', line: 0, start: 1, end: 1.4, confidence: 0.9 },
    { text: 'two', line: 0, start: 1.5, end: 2, confidence: 0.8 },
    { text: 'three', line: 1, start: 3, end: 3.5, confidence: 0.7 },
    { text: 'four', line: 2, start: 12, end: 12.4, confidence: 0.6 },
    { text: 'five', line: 2, start: 12.5, end: 13, confidence: 0.5 },
  ];
  const doc = timingFromAlignment(lines, words, 'en', 'mms-fa-q4');

  it('builds lines from aligned words', () => {
    expect(doc.lines.map((l) => [l.text, l.start, l.end, l.words.length])).toEqual([
      ['one two', 1, 2, 2],
      ['three', 3, 3.5, 1],
      ['four five', 12, 13, 2],
    ]);
    expect(doc.lines[0].words[0]).toMatchObject({ edited: false, confidence: 0.9 });
  });

  it('finds the current line, the next one and rests', () => {
    expect(positionAt(doc, 0.5)).toEqual({ current: -1, next: 0, resting: true });
    expect(positionAt(doc, 1.6)).toEqual({ current: 0, next: 1, resting: false });
    expect(positionAt(doc, 3.2)).toEqual({ current: 1, next: 2, resting: false });
    expect(positionAt(doc, 6)).toEqual({ current: 1, next: 2, resting: true }); // long gap before line 3
    expect(positionAt(doc, 9)).toEqual({ current: 1, next: 2, resting: false }); // under 4 s to go
    expect(positionAt(doc, 20)).toEqual({ current: 2, next: -1, resting: true });
  });

  it('fills words smoothly', () => {
    const w = doc.lines[0].words[0];
    expect(wordProgress(w, 0.9)).toBe(0);
    expect(wordProgress(w, 1.2)).toBeCloseTo(0.5);
    expect(wordProgress(w, 2)).toBe(1);
  });

  it('falls back to LRC line times', () => {
    const lrc = timingFromLrc([{ text: 'a b', time: 10 }, { text: 'c', time: 30 }, { text: 'untimed' }], 'en', 40);
    expect(lrc.timing).toBe('lrc');
    expect(lrc.lines.map((l) => [l.start, l.end])).toEqual([
      [10, 18],
      [30, 38],
    ]);
    expect(lrc.lines[0].words.map((w) => w.start)).toEqual([10, 14]);
  });
});
