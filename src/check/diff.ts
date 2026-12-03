/**
 * Word-level alignment of the lyrics against what a transcriber heard. The transcript is a
 * checker, not a source (reports/On device sung lyrics transcription.md): this only finds where
 * the two disagree; conflicts.ts decides what to show.
 *
 * Both sides are cut into comparison keys (words.ts), so a lyric token can be several units
 * ("1999", "gonna") or none ("—"). The units are aligned with a global edit-distance alignment
 * (Needleman-Wunsch) under three rules:
 *
 * - Equal keys match for free; different keys substitute at a cost that grows with their
 *   character distance, so a substitution pairs similar-sounding words ("love"/"loved") rather
 *   than whichever word happens to be next.
 * - A lyric unit and a heard unit whose times are both known and further apart than `bandSeconds`
 *   can neither match nor substitute. A chorus word is then never paired with the same word in
 *   another repeat of the chorus.
 * - A small cost per second of time difference breaks ties between equally good alignments in
 *   favour of the one that agrees in time ("la la la" vs "la la": the right "la" is missing).
 */

import type { SongLanguage } from '../languages';
import type { TimingDoc } from '../lyrics/timing';
import type { TranscribedWord } from '../workers/protocol';
import { charDistance, wordKeys } from './words';

/** One lyric token as displayed (a whitespace-separated word of a TimingDoc line). */
export interface LyricToken {
  /** Index into `TimingDoc.lines`. */
  line: number;
  /** Index into that line's `words`. */
  word: number;
  text: string;
  /** Seconds; NaN when the lyrics have no timing. */
  start: number;
  end: number;
  confidence: number;
}

/** A comparison unit: one normalised key, pointing back to its token or heard word. */
export interface Unit {
  key: string;
  /** Index into `Diff.lyrics` or `Diff.heard`. */
  source: number;
}

export type DiffOpKind = 'match' | 'sub' | 'del' | 'ins';

/**
 * One alignment step. `del`: a lyric unit nothing was heard for. `ins`: a heard unit that is not in
 * the lyrics. `lyric` and `heard` index `Diff.lyricUnits` / `Diff.heardUnits`, or are -1.
 */
export interface DiffOp {
  kind: DiffOpKind;
  lyric: number;
  heard: number;
}

export interface DiffSummary {
  /** Lyric units (normalised words) compared. */
  lyricsWords: number;
  matched: number;
  /** matched / lyricsWords, 0..1 (1 for empty lyrics). */
  agreement: number;
  /** Heard units compared. */
  heardWords: number;
  heardUnmatched: number;
}

export interface Diff {
  language: SongLanguage;
  lyrics: LyricToken[];
  heard: TranscribedWord[];
  lyricUnits: Unit[];
  heardUnits: Unit[];
  /** In order: lyric units and heard units each appear exactly once, ascending. */
  ops: DiffOp[];
  summary: DiffSummary;
}

export interface DiffOptions {
  /** Maximum time difference for a match or substitution, seconds. Default 12. */
  bandSeconds?: number;
}

export const DEFAULT_BAND_SECONDS = 12;

const GAP = 1;
const SUB_BASE = 0.5; // + character distance (0..1]: always cheaper than a deletion plus an insertion
const TIME_COST = 0.01; // per second of disagreement, at most TIME_COST_MAX
const TIME_COST_MAX = 0.1;

/** Every word of a TimingDoc as a lyric token. */
export function lyricTokens(doc: TimingDoc): LyricToken[] {
  const out: LyricToken[] = [];
  doc.lines.forEach((line, l) =>
    line.words.forEach((w, i) => out.push({ line: l, word: i, text: w.text, start: w.start, end: w.end, confidence: w.confidence })),
  );
  return out;
}

function units(texts: readonly string[], lang: SongLanguage): Unit[] {
  const out: Unit[] = [];
  texts.forEach((text, source) => {
    for (const key of wordKeys(text, lang)) out.push({ key, source });
  });
  return out;
}

// Back-pointers.
const DIAG = 0;
const UP = 1; // lyric unit deleted
const LEFT = 2; // heard unit inserted

export function diffWords(lyrics: readonly LyricToken[], heard: readonly TranscribedWord[], language: SongLanguage, options: DiffOptions = {}): Diff {
  const band = options.bandSeconds ?? DEFAULT_BAND_SECONDS;
  const lu = units(lyrics.map((t) => t.text), language);
  const hu = units(heard.map((w) => w.text), language);
  const n = lu.length;
  const m = hu.length;

  // Intern keys so character distances are computed once per distinct pair.
  const ids = new Map<string, number>();
  const intern = (k: string) => ids.get(k) ?? (ids.set(k, ids.size), ids.size - 1);
  const lid = Int32Array.from(lu, (u) => intern(u.key));
  const hid = Int32Array.from(hu, (u) => intern(u.key));
  const keys = [...ids.keys()];
  const distCache = new Map<number, number>();
  const dist = (a: number, b: number) => {
    const k = a * ids.size + b;
    let d = distCache.get(k);
    if (d === undefined) distCache.set(k, (d = charDistance(keys[a], keys[b])));
    return d;
  };
  const lt = Float64Array.from(lu, (u) => lyrics[u.source].start);
  const ht = Float64Array.from(hu, (u) => heard[u.source].start);

  // Two score rows and one byte of back-pointer per cell: ~2.3 MB for 1500 x 1500 units.
  const back = new Uint8Array((n + 1) * (m + 1));
  let prev = new Float64Array(m + 1);
  let cur = new Float64Array(m + 1);
  for (let j = 1; j <= m; j++) {
    prev[j] = j * GAP;
    back[j] = LEFT;
  }
  for (let i = 1; i <= n; i++) {
    cur[0] = i * GAP;
    back[i * (m + 1)] = UP;
    for (let j = 1; j <= m; j++) {
      let best = prev[j] + GAP;
      let dir = UP;
      const left = cur[j - 1] + GAP;
      if (left < best) {
        best = left;
        dir = LEFT;
      }
      const a = lt[i - 1];
      const b = ht[j - 1];
      const dt = Number.isFinite(a) && Number.isFinite(b) ? Math.abs(a - b) : 0;
      if (dt <= band) {
        const d = lid[i - 1] === hid[j - 1] ? 0 : SUB_BASE + dist(lid[i - 1], hid[j - 1]);
        const diag = prev[j - 1] + d + Math.min(TIME_COST_MAX, dt * TIME_COST);
        if (diag <= best) {
          best = diag;
          dir = DIAG;
        }
      }
      cur[j] = best;
      back[i * (m + 1) + j] = dir;
    }
    [prev, cur] = [cur, prev];
  }

  const ops: DiffOp[] = [];
  let i = n;
  let j = m;
  while (i > 0 || j > 0) {
    const dir = i === 0 ? LEFT : j === 0 ? UP : back[i * (m + 1) + j];
    if (dir === DIAG) {
      ops.push({ kind: lid[i - 1] === hid[j - 1] ? 'match' : 'sub', lyric: i - 1, heard: j - 1 });
      i--;
      j--;
    } else if (dir === UP) {
      ops.push({ kind: 'del', lyric: i - 1, heard: -1 });
      i--;
    } else {
      ops.push({ kind: 'ins', lyric: -1, heard: j - 1 });
      j--;
    }
  }
  ops.reverse();

  const matched = ops.filter((o) => o.kind === 'match').length;
  return {
    language,
    lyrics: [...lyrics],
    heard: [...heard],
    lyricUnits: lu,
    heardUnits: hu,
    ops,
    summary: { lyricsWords: n, matched, agreement: n ? matched / n : 1, heardWords: m, heardUnmatched: m - matched },
  };
}
