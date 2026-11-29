import { describe, expect, it } from 'vitest';
import { buildTokens, parseLyrics, romanize, wordTimings } from '../src/align/text';
import { frameCount, logSoftmaxRows, normalizeWaveform, planWindows } from '../src/align/emissions';

const vocab = new Map([...'abcdefghijklmnopqrstuvwxyz\''].map((c, i) => [c, i + 1]));

describe('romanize', () => {
  it('strips Portuguese accents and keeps apostrophes', () => {
    expect(romanize('Coração')).toBe('coracao');
    expect(romanize('São,')).toBe('sao');
    expect(romanize('você!')).toBe('voce');
    expect(romanize('don’t')).toBe("don't");
    expect(romanize('“Olá”')).toBe('ola');
    expect(romanize('1999')).toBe('');
  });
});

describe('parseLyrics / buildTokens', () => {
  it('keeps display text and line numbers', () => {
    const words = parseLyrics('Olá mundo\n\n  Tchau  ');
    expect(words.map((w) => [w.text, w.norm, w.line])).toEqual([
      ['Olá', 'ola', 0],
      ['mundo', 'mundo', 0],
      ['Tchau', 'tchau', 1],
    ]);
  });

  it('places stars at the edges and at line breaks only', () => {
    const words = parseLyrics('ab c\nd');
    const STAR = 99;
    const { tokens, tokenWord } = buildTokens(words, vocab, STAR);
    expect(tokens).toEqual([STAR, 1, 2, 3, STAR, 4, STAR]);
    expect(tokenWord).toEqual([-1, 0, 0, 1, -1, 2, -1]);
  });
});

describe('wordTimings', () => {
  it('uses character spans and interpolates words without characters', () => {
    const words = parseLyrics('ab 42 c');
    const { tokenWord } = buildTokens(words, vocab);
    // tokens: a(0) b(0) c(2)
    const spans = [
      { index: 0, token: 1, start: 10, end: 12, confidence: 0.9 },
      { index: 1, token: 2, start: 14, end: 15, confidence: 0.7 },
      { index: 2, token: 3, start: 30, end: 33, confidence: 0.5 },
    ];
    const timed = wordTimings(words, spans, tokenWord, 0.02);
    expect(timed[0].start).toBeCloseTo(0.2);
    expect(timed[0].end).toBeCloseTo(0.3);
    expect(timed[0].confidence).toBeCloseTo(0.8);
    expect(timed[1].interpolated).toBe(true);
    expect(timed[1].start).toBeCloseTo(0.3);
    expect(timed[1].end).toBeCloseTo(0.6);
    expect(timed[2].start).toBeCloseTo(0.6);
  });
});

describe('emission windows', () => {
  it('covers every frame exactly once, with context', () => {
    const samples = 16000 * 65 + 123;
    const total = frameCount(samples);
    const windows = planWindows(samples, 20, 2);
    expect(windows[0].frameStart).toBe(0);
    expect(windows[windows.length - 1].frameEnd).toBe(total);
    for (let i = 1; i < windows.length; i++) expect(windows[i].frameStart).toBe(windows[i - 1].frameEnd);
    for (const w of windows) {
      const localFrames = frameCount(w.sampleEnd - w.sampleStart);
      expect(w.localOffset + (w.frameEnd - w.frameStart)).toBeLessThanOrEqual(localFrames);
      // Global frame g starts at sample g*320 in every window.
      expect(w.sampleStart + w.localOffset * 320).toBe(w.frameStart * 320);
    }
    expect(windows[1].localOffset).toBe(100); // 2 s of context = 100 frames
  });

  it('normalises and log-softmaxes', () => {
    const x = normalizeWaveform(Float32Array.from([1, 2, 3, 4]));
    expect(x.reduce((a, b) => a + b, 0)).toBeCloseTo(0, 5);
    const logits = Float32Array.from([1, 2, 3, 100]);
    logSoftmaxRows(logits, 1, 4, Uint8Array.from([1, 1, 1, 0]));
    expect(Math.exp(logits[0]) + Math.exp(logits[1]) + Math.exp(logits[2])).toBeCloseTo(1, 5);
    expect(logits[3]).toBe(-Infinity);
  });
});
