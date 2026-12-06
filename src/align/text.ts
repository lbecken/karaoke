/**
 * Lyrics text → aligner tokens, and aligner spans → word timings.
 *
 * Display text keeps its accents; the aligner sees a romanised form (MMS was trained on
 * uroman output). For Latin-script English and Portuguese, uroman reduces to: decompose,
 * drop combining marks (ç→c, ã→a), lowercase, unify apostrophes, keep a–z and '.
 * Numbers are dropped here; spelling them out is per-language work for Phase 2.
 */

import type { TokenSpan } from './ctc';

export interface LyricWord {
  /** Display text, as typed. */
  text: string;
  /** Romanised text the aligner sees (may be empty, e.g. "1999" or "—"). */
  norm: string;
  line: number;
}

export interface TimedWord extends LyricWord {
  start: number;
  end: number;
  confidence: number;
  /** True when the word had no alignable characters and its time was interpolated. */
  interpolated: boolean;
}

export function romanize(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[’‘`´ʼ]/g, "'")
    .replace(/ß/g, 'ss')
    .replace(/æ/g, 'ae')
    .replace(/œ/g, 'oe')
    .replace(/ø/g, 'o')
    .replace(/[^a-z']/g, '')
    .replace(/^'+|'+$/g, '');
}

export function parseLyrics(text: string, toAligner: (word: string) => string = romanize): LyricWord[] {
  const words: LyricWord[] = [];
  let line = 0;
  for (const raw of text.split(/\r?\n/)) {
    const parts = raw.split(/\s+/).filter(Boolean);
    if (parts.length === 0) continue;
    for (const part of parts) words.push({ text: part, norm: toAligner(part), line });
    line++;
  }
  return words;
}

export interface TokenSequence {
  tokens: number[];
  /** Word index per token, or -1 for star tokens. */
  tokenWord: number[];
  /** Index of the token's character within its word's `norm`, or -1 for star tokens. */
  tokenChar: number[];
}

/**
 * Character tokens for every word. With `starId`, a star token is placed at the start, at
 * every line break and at the end, to absorb sung material that is not in the text.
 */
export function buildTokens(words: LyricWord[], vocab: ReadonlyMap<string, number>, starId?: number): TokenSequence {
  const tokens: number[] = [];
  const tokenWord: number[] = [];
  const tokenChar: number[] = [];
  const star = () => {
    if (starId === undefined) return;
    if (tokens.length && tokens[tokens.length - 1] === starId) return;
    tokens.push(starId);
    tokenWord.push(-1);
    tokenChar.push(-1);
  };
  star();
  words.forEach((word, i) => {
    if (i > 0 && word.line !== words[i - 1].line) star();
    [...word.norm].forEach((ch, c) => {
      const id = vocab.get(ch);
      if (id === undefined) return;
      tokens.push(id);
      tokenWord.push(i);
      tokenChar.push(c);
    });
  });
  star();
  return { tokens, tokenWord, tokenChar };
}

/**
 * Word start/end from character spans. Words without spans get times interpolated between
 * their neighbours so the display never has holes.
 */
export function wordTimings(words: LyricWord[], spans: TokenSpan[], tokenWord: number[], frameSeconds: number): TimedWord[] {
  const first = new Array<number>(words.length).fill(-1);
  const last = new Array<number>(words.length).fill(-1);
  const confSum = new Array<number>(words.length).fill(0);
  const confCount = new Array<number>(words.length).fill(0);
  for (const span of spans) {
    const w = tokenWord[span.index];
    if (w < 0) continue;
    if (first[w] < 0) first[w] = span.start;
    last[w] = span.end;
    confSum[w] += span.confidence;
    confCount[w]++;
  }
  const out: TimedWord[] = words.map((word, i) => ({
    ...word,
    start: first[i] >= 0 ? first[i] * frameSeconds : NaN,
    end: last[i] >= 0 ? last[i] * frameSeconds : NaN,
    confidence: confCount[i] ? confSum[i] / confCount[i] : 0,
    interpolated: first[i] < 0,
  }));
  // Interpolate holes.
  for (let i = 0; i < out.length; i++) {
    if (!out[i].interpolated) continue;
    let j = i;
    while (j < out.length && out[j].interpolated) j++;
    const from = i > 0 ? out[i - 1].end : j < out.length ? out[j].start : 0;
    const to = j < out.length ? out[j].start : from;
    const step = (to - from) / (j - i);
    for (let k = i; k < j; k++) {
      out[k].start = from + step * (k - i);
      out[k].end = from + step * (k - i + 1);
    }
    i = j - 1;
  }
  return out;
}
