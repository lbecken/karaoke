// Builders for the lyrics-check tests: a TimingDoc and a transcript with evenly spaced words.
import type { SongLanguage } from '../src/languages';
import type { TimingDoc } from '../src/lyrics/timing';
import type { TranscribedWord } from '../src/workers/protocol';

/** Lines as [startSeconds, text]; each word lasts `step` seconds. NaN start = untimed. */
export function doc(lines: Array<[number, string]>, language: SongLanguage = 'en', step = 0.5, confidence = 0.8): TimingDoc {
  return {
    version: 1,
    language,
    timing: 'aligned',
    createdAt: 0,
    lines: lines.map(([start, text]) => {
      const words = text.split(/\s+/).filter(Boolean).map((w, i) => ({ text: w, start: start + i * step, end: start + (i + 1) * step, confidence, edited: false }));
      return { text, start, end: words[words.length - 1].end, words };
    }),
  };
}

/** Heard words from [startSeconds, text] phrases. */
export function heard(phrases: Array<[number, string]>, step = 0.5): TranscribedWord[] {
  return phrases.flatMap(([start, text]) => text.split(/\s+/).filter(Boolean).map((w, i) => ({ text: w, start: start + i * step, end: start + (i + 1) * step })));
}
