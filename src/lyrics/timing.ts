/**
 * The lyrics timing document stored with each song (BRIEF §8): lines, each with words, each with
 * syllables, all with start and end times in seconds. Words carry a confidence and an "edited by
 * user" flag. Version 2 added syllables; version 1 documents get them on load (ensureSyllables).
 */

import type { SongLanguage } from '../languages';
import type { AlignedWord } from '../workers/protocol';
import type { LrcLine } from './lrc';
import { syllabify } from './syllables';

export interface TimedSyllable {
  /** Display text; the syllables of a word join back to the word's text. */
  text: string;
  start: number;
  end: number;
}

export interface TimedWord {
  text: string;
  start: number;
  end: number;
  confidence: number;
  edited: boolean;
  syllables?: TimedSyllable[];
}

export interface TimedLine {
  text: string;
  start: number;
  end: number;
  words: TimedWord[];
  /** The line time from synced lyrics (LRCLIB), kept as a hint. */
  lrcTime?: number;
}

/** aligned: by the aligner; lrc: LRCLIB line times as a fallback; imported: an LRC file's word
 *  tags chosen by the user; none: text only. */
export type TimingSource = 'aligned' | 'lrc' | 'imported' | 'none';

export interface TimingDoc {
  version: 1 | 2;
  language: SongLanguage;
  timing: TimingSource;
  lines: TimedLine[];
  modelId?: string;
  createdAt: number;
}

// ---------- syllables ----------

/** What romanisation makes of each displayed character (as align/text.ts romanize does). */
function romanizedChars(word: string): string[] {
  return [...word].map((ch) => {
    if (/[’‘`´ʼ']/.test(ch)) return "'";
    const base = ch.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
    const mapped = base === 'ß' ? 'ss' : base === 'æ' ? 'ae' : base === 'œ' ? 'oe' : base === 'ø' ? 'o' : base;
    return mapped.replace(/[^a-z']/g, '');
  });
}

/** Spreads syllable onsets across the word in proportion to their letter counts. */
function proportional(parts: string[], start: number, end: number): TimedSyllable[] {
  const weights = parts.map((p) => Math.max(1, [...p].filter((c) => /\p{L}/u.test(c)).length));
  const total = weights.reduce((a, b) => a + b, 0);
  let t = start;
  return parts.map((text, i) => {
    const d = ((end - start) * weights[i]) / total;
    const syl = { text, start: t, end: t + d };
    t += d;
    return syl;
  });
}

/**
 * Syllables of one word with onsets from the aligner's character times: each syllable starts at
 * its first aligned letter. Falls back to proportional onsets when the aligner text does not map
 * letter by letter onto the displayed word (spoken numbers) or onsets are missing.
 */
export function syllableTiming(text: string, language: SongLanguage, start: number, end: number, norm?: string, charStarts?: number[]): TimedSyllable[] {
  const parts = syllabify(text, language);
  if (parts.length === 1 || !Number.isFinite(start) || !Number.isFinite(end)) return [{ text, start, end }];
  if (!norm || !charStarts) return proportional(parts, start, end);
  const chars = romanizedChars(text);
  let joined = chars.join('');
  // romanize() trims apostrophes at the ends: account for the leading ones.
  const leading = joined.length - joined.replace(/^'+/, '').length;
  joined = joined.replace(/^'+|'+$/g, '');
  if (joined !== norm) return proportional(parts, start, end);
  // Norm index of the first character of each displayed character.
  const normIndexAt: number[] = [];
  let at = -leading;
  for (const c of chars) {
    normIndexAt.push(at);
    at += c.length;
  }
  const onsets: number[] = [];
  let displayPos = 0;
  for (const part of parts) {
    const length = [...part].length;
    let onset = NaN;
    for (let k = displayPos; k < displayPos + length && !Number.isFinite(onset); k++) {
      if (!chars[k]) continue;
      for (let j = 0; j < chars[k].length && !Number.isFinite(onset); j++) {
        const n = normIndexAt[k] + j;
        if (n >= 0 && n < charStarts.length) onset = charStarts[n];
      }
    }
    onsets.push(onset);
    displayPos += length;
  }
  onsets[0] = start;
  // Missing or out-of-order onsets: fall back to proportional for the whole word.
  for (let i = 1; i < onsets.length; i++) {
    if (!Number.isFinite(onsets[i]) || onsets[i] <= onsets[i - 1] || onsets[i] >= end) return proportional(parts, start, end);
  }
  return parts.map((part, i) => ({ text: part, start: onsets[i], end: i + 1 < parts.length ? onsets[i + 1] : end }));
}

/** Adds syllables (proportional) to any word that has none, e.g. documents from before Phase 3. */
export function ensureSyllables(doc: TimingDoc): TimingDoc {
  for (const line of doc.lines) {
    for (const word of line.words) word.syllables ??= syllableTiming(word.text, doc.language, word.start, word.end);
  }
  return doc;
}

/** From aligner output. `words[i].line` indexes `lines`. */
export function timingFromAlignment(lines: LrcLine[], words: AlignedWord[], language: SongLanguage, modelId: string): TimingDoc {
  const out: TimedLine[] = lines.map((line) => ({ text: line.text, start: NaN, end: NaN, words: [], lrcTime: line.time }));
  for (const w of words) {
    const line = out[w.line];
    if (!line) continue;
    line.words.push({
      text: w.text,
      start: w.start,
      end: w.end,
      confidence: w.confidence,
      edited: false,
      syllables: syllableTiming(w.text, language, w.start, w.end, w.norm, w.charStarts),
    });
  }
  for (const line of out) {
    if (line.words.length) {
      line.start = line.words[0].start;
      line.end = line.words[line.words.length - 1].end;
    }
  }
  return { version: 2, language, timing: 'aligned', lines: out.filter((l) => l.words.length), modelId, createdAt: Date.now() };
}

/**
 * From synced lyrics alone, when alignment is not possible: each line runs to the next one
 * (at most 8 s), and its words share that span evenly. Rough, but in time with the lines.
 */
export function timingFromLrc(lines: LrcLine[], language: SongLanguage, durationS: number): TimingDoc {
  const timed = lines.filter((l) => l.time !== undefined);
  const out: TimedLine[] = timed.map((line, i) => {
    const start = line.time!;
    const next = timed[i + 1]?.time ?? durationS;
    const end = Math.max(start + 0.5, Math.min(next - 0.1, start + 8, durationS));
    const texts = line.text.split(/\s+/).filter(Boolean);
    const step = (end - start) / Math.max(1, texts.length);
    return {
      text: line.text,
      start,
      end,
      lrcTime: line.time,
      words: texts.map((text, k) => ({
        text,
        start: start + k * step,
        end: start + (k + 1) * step,
        confidence: 0,
        edited: false,
        syllables: syllableTiming(text, language, start + k * step, start + (k + 1) * step),
      })),
    };
  });
  return { version: 2, language, timing: 'lrc', lines: out, createdAt: Date.now() };
}

/** Lyrics with no timing at all: shown as text. */
export function untimed(lines: LrcLine[], language: SongLanguage): TimingDoc {
  return {
    version: 1,
    language,
    timing: 'none',
    lines: lines.map((l) => ({ text: l.text, start: NaN, end: NaN, words: l.text.split(/\s+/).filter(Boolean).map((text) => ({ text, start: NaN, end: NaN, confidence: 0, edited: false })) })),
    createdAt: Date.now(),
  };
}

export interface LyricsPosition {
  /** Line being sung (or just sung), -1 before the first line. */
  current: number;
  /** Line to show below it. */
  next: number;
  /** In an instrumental gap: the current line is over and the next is a while away. */
  resting: boolean;
}

const REST_AFTER = 1.0; // s after a line ends before it counts as finished
const REST_GAP = 4.0; // s until the next line for the gap to count as a rest

export function positionAt(doc: TimingDoc, t: number): LyricsPosition {
  const lines = doc.lines;
  let lo = 0;
  let hi = lines.length - 1;
  let current = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid].start <= t) {
      current = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  const next = current + 1 < lines.length ? current + 1 : -1;
  if (current < 0) return { current: -1, next: lines.length ? 0 : -1, resting: true };
  const line = lines[current];
  const gap = next >= 0 ? lines[next].start - t : Infinity;
  const resting = t > line.end + REST_AFTER && gap > REST_GAP;
  return { current, next, resting };
}

/** How much of a word or syllable has been sung, 0..1. */
export function wordProgress(word: { start: number; end: number }, t: number): number {
  if (t <= word.start) return 0;
  if (t >= word.end) return 1;
  return (t - word.start) / Math.max(0.01, word.end - word.start);
}

/**
 * From an LRC file's enhanced word tags, used as they are (the user chose the file's timing).
 * Untagged words share the time between their tagged neighbours. The words are marked edited, so
 * the user's timing survives later re-alignments of other lines. Undefined if the file has no
 * word tags.
 */
export function timingFromLrcWords(lines: LrcLine[], language: SongLanguage, durationS: number): TimingDoc | undefined {
  const timed = lines.filter((l) => l.time !== undefined && /[\p{L}\p{N}]/u.test(l.text));
  if (!timed.some((l) => l.words?.some((w) => w.time !== undefined))) return undefined;
  const out: TimedLine[] = timed.map((line, i) => {
    const start = line.time!;
    const nextStart = timed[i + 1]?.time ?? durationS;
    const end = Math.max(start + 0.2, Math.min(line.end ?? nextStart - 0.1, nextStart, durationS || Infinity));
    const words = line.words ?? line.text.split(/\s+/).filter(Boolean).map((text) => ({ text, time: undefined }));
    const starts = words.map((w) => w.time);
    if (starts[0] === undefined) starts[0] = start;
    // Fill untagged words between tagged neighbours.
    for (let k = 0; k < starts.length; k++) {
      if (starts[k] !== undefined) continue;
      let j = k;
      while (j < starts.length && starts[j] === undefined) j++;
      const from = starts[k - 1]!;
      const to = j < starts.length ? starts[j]! : end;
      for (let m = k; m < j; m++) starts[m] = from + ((to - from) * (m - k + 1)) / (j - k + 1);
      k = j - 1;
    }
    const timedWords: TimedWord[] = words.map((w, k) => {
      const ws = starts[k]!;
      const we = k + 1 < words.length ? starts[k + 1]! : end;
      return { text: w.text, start: ws, end: Math.max(ws + 0.01, we), confidence: 1, edited: true, syllables: syllableTiming(w.text, language, ws, Math.max(ws + 0.01, we)) };
    });
    return { text: line.text, start: timedWords[0].start, end, words: timedWords, lrcTime: line.time };
  });
  return { version: 2, language, timing: 'imported', lines: out, createdAt: Date.now() };
}
