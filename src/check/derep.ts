/**
 * Repetition-loop filter for transcripts. Whisper sometimes gets stuck and repeats a word or a
 * short phrase dozens or hundreds of times ("bum bum bum …"). Port of the pilot's `derep_simple`
 * (research_notes/On device sung lyrics transcription/pilot/postproc.py): any 1- to 4-word
 * sequence repeated back to back more than MAX_REPEATS times is cut to MAX_REPEATS repeats. In the
 * pilot this cut WER by about 8 points on Whisper small and turbo and never made a song worse.
 *
 * Thresholds kept from the pilot: n-grams of n = 1..4, at most 4 consecutive repeats. Passes run
 * for n = 1, then 2, 3, 4, each on the previous pass's output, as in the Python.
 *
 * Words are compared by the pilot's `plain_norm` (lowercase, punctuation dropped). Surviving words
 * keep their own text and timestamps: the first MAX_REPEATS repeats of a loop are kept, the rest
 * dropped. Words with nothing left after normalisation (bare punctuation) are dropped, as the
 * pilot's normalised text did.
 */

import type { TranscribedWord } from '../workers/protocol';

export const MAX_REPEATS = 4;
export const MAX_NGRAM = 4;

/** The pilot's `plain_norm` for one word: lowercase, ’ → ', hyphens and punctuation to spaces. */
export function plainNorm(text: string): string {
  return text
    .toLowerCase()
    .replace(/’/g, "'")
    .replace(/-/g, ' ')
    .replace(/[^\p{L}\p{N}_\s']/gu, ' ')
    .replace(/(?<![\p{L}\p{N}_])'|'(?![\p{L}\p{N}_])/gu, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .join(' ');
}

export function derep(words: readonly TranscribedWord[], maxRepeats = MAX_REPEATS): TranscribedWord[] {
  let w = words.map((word) => ({ word, key: plainNorm(word.text) })).filter((x) => x.key);
  const same = (a: number, b: number, n: number) => {
    for (let k = 0; k < n; k++) if (w[a + k].key !== w[b + k].key) return false;
    return true;
  };
  for (let n = 1; n <= MAX_NGRAM; n++) {
    const out: typeof w = [];
    let i = 0;
    while (i < w.length) {
      let k = 1;
      if (i + n <= w.length) while (i + (k + 1) * n <= w.length && same(i, i + k * n, n)) k++;
      if (k > maxRepeats) {
        out.push(...w.slice(i, i + n * maxRepeats));
        i += k * n;
      } else {
        out.push(w[i]);
        i++;
      }
    }
    w = out;
  }
  return w.map((x) => x.word);
}
