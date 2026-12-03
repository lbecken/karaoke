/**
 * Conflicts: the places where the lyrics and the transcript disagree, as shown to the user. A
 * conflict is a maximal run of non-matching alignment steps (diff.ts), cut at lyric line breaks
 * so that each conflict edits a single line, and widened to whole tokens ("1999" is one token
 * but four compared words).
 *
 * Disagreements that do not matter never become conflicts (words.ts: case, accents, punctuation,
 * spoken-form equivalents). Disagreements made only of vocables ("ooh", "yeah") are kept but
 * marked minor: they are usually backing vocals or ad-libs the lyrics leave out.
 */

import type { TranscribedWord } from '../workers/protocol';
import type { Diff, DiffOp } from './diff';
import { charDistance, isVocable } from './words';

export type ConflictKind = 'different' | 'not-heard' | 'not-in-lyrics';

/**
 * Where a conflict sits in the TimingDoc. For lyric words: `line`, first `word`, and `count`
 * words. For `not-in-lyrics`: `count` is 0 and `word` is the index the heard words would be
 * inserted before (equal to the line's word count to append at its end).
 */
export interface LyricsRef {
  line: number;
  word: number;
  count: number;
}

/**
 * Numbers the calibration model (calibrate.ts) learns from. All are plain numbers so the vector is
 * easy to store and standardise.
 */
export interface ConflictFeatures {
  /** One-hot kind. */
  kindDifferent: number;
  kindNotHeard: number;
  kindNotInLyrics: number;
  /** Lyric tokens in the conflict. */
  lyricsWords: number;
  /** Heard words in the conflict. */
  heardWords: number;
  /** 1 − normalised character distance between the joined normalised sides; 0 if a side is empty. */
  similarity: number;
  /** Aligner confidence of the lyric words (of the neighbouring words for not-in-lyrics), 0..1. */
  confidenceMean: number;
  confidenceMin: number;
  /** Share of fully matched lyric words among up to 8 words before and 8 after the conflict. */
  localAgreement: number;
  /** 1 when every differing word on both sides is a vocable. */
  vocablesOnly: number;
  /** 1 when the conflict covers every word of its lyrics line (hint: lyrics of another version). */
  wholeLine: number;
  /** end − start, seconds. */
  duration: number;
}

export interface Conflict {
  /** Stable across recomputation: hash of kind, both sides' normalised words and start second. */
  id: string;
  kind: ConflictKind;
  /** Seconds. */
  start: number;
  end: number;
  ref: LyricsRef;
  /** The lyric tokens as written (empty for not-in-lyrics). */
  lyricsWords: string[];
  /** The heard words as transcribed (empty for not-heard). */
  heardWords: TranscribedWord[];
  /** Only vocables differ: shown collapsed, not worth the user's attention by default. */
  minor: boolean;
  features: ConflictFeatures;
}

const CONTEXT_WORDS = 8;

/** cyrb53: a fast 53-bit string hash, plenty for ids within one song. */
function hash(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

const finite = (x: number | undefined): x is number => x !== undefined && Number.isFinite(x);

export function findConflicts(diff: Diff): Conflict[] {
  const { lyrics, heard, lyricUnits: lu, heardUnits: hu, ops, language } = diff;
  const tokOf = (op: DiffOp) => (op.lyric >= 0 ? lu[op.lyric].source : -1);
  const heardOf = (op: DiffOp) => (op.heard >= 0 ? hu[op.heard].source : -1);

  // A token (or heard word) is bad when any of its units is not matched.
  const tokenBad = new Uint8Array(lyrics.length);
  const tokenUnits = new Uint16Array(lyrics.length);
  const heardBad = new Uint8Array(heard.length);
  for (const u of lu) tokenUnits[u.source]++;
  for (const op of ops) {
    if (op.kind === 'match') continue;
    if (op.lyric >= 0) tokenBad[tokOf(op)] = 1;
    if (op.heard >= 0) heardBad[heardOf(op)] = 1;
  }
  const opBad = ops.map((op) => op.kind !== 'match' || (op.lyric >= 0 && tokenBad[tokOf(op)] === 1) || (op.heard >= 0 && heardBad[heardOf(op)] === 1));

  const lineSize = new Map<number, number>();
  for (const t of lyrics) lineSize.set(t.line, (lineSize.get(t.line) ?? 0) + 1);

  // Runs of bad ops, cut where the lyric line changes. Heard-only ops between two lines go to the
  // line they are closer to in time (the earlier one when times are missing).
  const segments: number[][] = [];
  let seg: number[] = [];
  let segLine = -1;
  const close = () => {
    if (seg.length) segments.push(seg);
    seg = [];
    segLine = -1;
  };
  ops.forEach((op, k) => {
    if (!opBad[k]) return close();
    if (op.lyric < 0) return void seg.push(k);
    const tok = lyrics[tokOf(op)];
    if (segLine >= 0 && tok.line !== segLine) {
      let lastLyric = seg.length - 1;
      while (lastLyric >= 0 && ops[seg[lastLyric]].lyric < 0) lastLyric--;
      const prevEnd = lyrics[tokOf(ops[seg[lastLyric]])].end;
      let cut = lastLyric + 1;
      while (cut < seg.length) {
        const t = heard[heardOf(ops[seg[cut]])].start;
        if (finite(t) && finite(prevEnd) && finite(tok.start) && Math.abs(tok.start - t) < Math.abs(t - prevEnd)) break;
        cut++;
      }
      const moved = seg.splice(cut);
      close();
      seg = moved;
    }
    seg.push(k);
    segLine = tok.line;
  });
  close();

  const neighbourLyric = (from: number, step: 1 | -1): number => {
    for (let k = from; k >= 0 && k < ops.length; k += step) if (ops[k].lyric >= 0) return tokOf(ops[k]);
    return -1;
  };
  const neighbourTime = (from: number, step: 1 | -1): number | undefined => {
    for (let k = from; k >= 0 && k < ops.length; k += step) {
      const t = tokOf(ops[k]);
      const h = heardOf(ops[k]);
      const times = step < 0 ? [t >= 0 ? lyrics[t].end : NaN, h >= 0 ? heard[h].end : NaN] : [t >= 0 ? lyrics[t].start : NaN, h >= 0 ? heard[h].start : NaN];
      const found = times.find(finite);
      if (found !== undefined) return found;
    }
    return undefined;
  };
  const context = (from: number, step: 1 | -1): number[] => {
    const out: number[] = [];
    for (let t = from; t >= 0 && t < lyrics.length && out.length < CONTEXT_WORDS; t += step) if (tokenUnits[t]) out.push(tokenBad[t] ? 0 : 1);
    return out;
  };

  return segments.map((segOps): Conflict => {
    const first = segOps[0];
    const last = segOps[segOps.length - 1];
    const toks = [...new Set(segOps.map((k) => tokOf(ops[k])).filter((t) => t >= 0))].sort((a, b) => a - b);
    const hws = [...new Set(segOps.map((k) => heardOf(ops[k])).filter((h) => h >= 0))].sort((a, b) => a - b);
    const t0 = toks[0];
    const t1 = toks[toks.length - 1];
    const lyricTokens = toks.length ? lyrics.slice(t0, t1 + 1) : [];
    const heardWords = hws.map((h) => heard[h]);
    const kind: ConflictKind = !toks.length ? 'not-in-lyrics' : hws.length ? 'different' : 'not-heard';

    // Where in the lyrics.
    const prevTok = neighbourLyric(first - 1, -1);
    const nextTok = neighbourLyric(last + 1, 1);
    let ref: LyricsRef;
    if (toks.length) ref = { line: lyrics[t0].line, word: lyrics[t0].word, count: t1 - t0 + 1 };
    else {
      const p = prevTok >= 0 ? lyrics[prevTok] : undefined;
      const n = nextTok >= 0 ? lyrics[nextTok] : undefined;
      const hs = heardWords[0]?.start;
      const appendToPrev =
        p && (!n || (p.line !== n.line && !(finite(hs) && finite(p.end) && finite(n.start) && Math.abs(n.start - hs) < Math.abs(hs - p.end))));
      ref = appendToPrev ? { line: p.line, word: p.word + 1, count: 0 } : n ? { line: n.line, word: n.word, count: 0 } : { line: 0, word: 0, count: 0 };
    }

    // When.
    let start = NaN;
    let end = NaN;
    if (lyricTokens.length && finite(lyricTokens[0].start) && finite(lyricTokens[lyricTokens.length - 1].end)) {
      start = lyricTokens[0].start;
      end = lyricTokens[lyricTokens.length - 1].end;
    } else if (heardWords.length && heardWords.every((w) => finite(w.start) && finite(w.end))) {
      start = Math.min(...heardWords.map((w) => w.start));
      end = Math.max(...heardWords.map((w) => w.end));
    } else {
      const before = neighbourTime(first - 1, -1);
      const after = neighbourTime(last + 1, 1);
      start = before ?? after ?? 0;
      end = Math.max(start, after ?? before ?? 0);
    }

    // What differs.
    const lyricKeys = lu.filter((u) => u.source >= t0 && u.source <= t1).map((u) => u.key);
    const heardSet = new Set(hws);
    const heardKeys = hu.filter((u) => heardSet.has(u.source)).map((u) => u.key);
    const differing: string[] = [];
    for (const k of segOps) {
      const op = ops[k];
      if (op.kind === 'match') continue;
      if (op.lyric >= 0) differing.push(lu[op.lyric].key);
      if (op.heard >= 0) differing.push(hu[op.heard].key);
    }
    const vocablesOnly = differing.length > 0 && differing.every((key) => isVocable(key, language));

    const confTokens = toks.length ? lyricTokens : [prevTok, nextTok].filter((t) => t >= 0).map((t) => lyrics[t]);
    const confs = confTokens.map((t) => t.confidence).filter(finite);
    const around = [...context((toks.length ? t0 : prevTok + 1) - 1, -1), ...context(toks.length ? t1 + 1 : nextTok >= 0 ? nextTok : lyrics.length, 1)];
    const joinedL = lyricKeys.join(' ');
    const joinedH = heardKeys.join(' ');

    const features: ConflictFeatures = {
      kindDifferent: kind === 'different' ? 1 : 0,
      kindNotHeard: kind === 'not-heard' ? 1 : 0,
      kindNotInLyrics: kind === 'not-in-lyrics' ? 1 : 0,
      lyricsWords: lyricTokens.length,
      heardWords: heardWords.length,
      similarity: joinedL && joinedH ? 1 - charDistance(joinedL, joinedH) : 0,
      confidenceMean: confs.length ? confs.reduce((a, b) => a + b, 0) / confs.length : 0,
      confidenceMin: confs.length ? Math.min(...confs) : 0,
      localAgreement: around.length ? around.reduce((a, b) => a + b, 0) / around.length : diff.summary.agreement,
      vocablesOnly: vocablesOnly ? 1 : 0,
      wholeLine: toks.length && ref.word === 0 && ref.count === lineSize.get(ref.line) ? 1 : 0,
      duration: Math.max(0, end - start),
    };

    return {
      id: hash([kind, joinedL, joinedH, Math.round(start)].join('|')),
      kind,
      start,
      end,
      ref,
      lyricsWords: lyricTokens.map((t) => t.text),
      heardWords,
      minor: vocablesOnly,
      features,
    };
  });
}

export interface CheckSummary {
  agreement: number;
  lyricsWords: number;
  heardWords: number;
  major: number;
  minor: number;
  /** The lyrics are probably for another version of the song, or another song. */
  likelyWrongLyrics: boolean;
}

/**
 * Prior, to be revised with calibration data: below 40% agreement the lyrics are probably wrong.
 * Whisper mis-hears 20-45% of sung words (the pilot's range from turbo with the loop filter to
 * small), so correct lyrics usually agree on 55-80% of words; lyrics of another version or song
 * fall well below. Fewer than 30 heard words (a failed or near-silent transcript) decide nothing.
 */
export const WRONG_LYRICS_AGREEMENT = 0.4;
export const MIN_HEARD_WORDS = 30;

export function summarizeCheck(diff: Diff, conflicts: readonly Conflict[]): CheckSummary {
  const { agreement, lyricsWords, heardWords } = diff.summary;
  const minor = conflicts.filter((c) => c.minor).length;
  return {
    agreement,
    lyricsWords,
    heardWords,
    major: conflicts.length - minor,
    minor,
    likelyWrongLyrics: heardWords >= MIN_HEARD_WORDS && agreement < WRONG_LYRICS_AGREEMENT,
  };
}
