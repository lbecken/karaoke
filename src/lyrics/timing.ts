/**
 * The lyrics timing document stored with each song (BRIEF §8): lines, each with words, each with
 * start and end times in seconds. Words carry a confidence and an "edited by user" flag.
 * Syllables are added in Phase 3.
 */

import type { SongLanguage } from '../languages';
import type { AlignedWord } from '../workers/protocol';
import type { LrcLine } from './lrc';

export interface TimedWord {
  text: string;
  start: number;
  end: number;
  confidence: number;
  edited: boolean;
}

export interface TimedLine {
  text: string;
  start: number;
  end: number;
  words: TimedWord[];
  /** The line time from synced lyrics (LRCLIB), kept as a hint. */
  lrcTime?: number;
}

export type TimingSource = 'aligned' | 'lrc' | 'none';

export interface TimingDoc {
  version: 1;
  language: SongLanguage;
  timing: TimingSource;
  lines: TimedLine[];
  modelId?: string;
  createdAt: number;
}

/** From aligner output. `words[i].line` indexes `lines`. */
export function timingFromAlignment(lines: LrcLine[], words: AlignedWord[], language: SongLanguage, modelId: string): TimingDoc {
  const out: TimedLine[] = lines.map((line) => ({ text: line.text, start: NaN, end: NaN, words: [], lrcTime: line.time }));
  for (const w of words) {
    const line = out[w.line];
    if (!line) continue;
    line.words.push({ text: w.text, start: w.start, end: w.end, confidence: w.confidence, edited: false });
  }
  for (const line of out) {
    if (line.words.length) {
      line.start = line.words[0].start;
      line.end = line.words[line.words.length - 1].end;
    }
  }
  return { version: 1, language, timing: 'aligned', lines: out.filter((l) => l.words.length), modelId, createdAt: Date.now() };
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
      words: texts.map((text, k) => ({ text, start: start + k * step, end: start + (k + 1) * step, confidence: 0, edited: false })),
    };
  });
  return { version: 1, language, timing: 'lrc', lines: out, createdAt: Date.now() };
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

/** How much of a word has been sung, 0..1. */
export function wordProgress(word: TimedWord, t: number): number {
  if (t <= word.start) return 0;
  if (t >= word.end) return 1;
  return (t - word.start) / Math.max(0.01, word.end - word.start);
}
