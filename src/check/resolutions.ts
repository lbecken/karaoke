/**
 * The user's decisions on conflicts, and applying them to the stored lyrics text.
 *
 * Each decision is kept as a `Resolution`: plain, versioned JSON with everything needed to train
 * the calibration model (calibrate.ts) and, later, to export training data. With the song's audio
 * and `start`/`end`, a record pairs an audio span with verified text without storing audio.
 *
 * Applying a decision edits `SongLyrics.text` as given (plain text or LRC). The text is never
 * re-serialised: each TimingDoc line is traced back to the raw line it came from (through the
 * same steps as lrc.ts and clean.ts) and only the characters of the affected words change.
 */

import type { SongLanguage } from '../languages';
import { cleanLyrics } from '../lyrics/clean';
import { parseLrc } from '../lyrics/lrc';
import type { TranscribedWord } from '../workers/protocol';
import type { Conflict, ConflictFeatures, ConflictKind, LyricsRef } from './conflicts';
import { wordKeys } from './words';

export type Choice = 'lyrics' | 'heard' | 'edited' | 'ignored';

export interface Resolution {
  version: 1;
  id: string;
  conflictId: string;
  songId: string;
  /** ms since epoch. */
  createdAt: number;
  language: SongLanguage;
  /** Model ids from models.json. */
  transcriberModelId: string;
  alignerModelId: string;
  lyricsSource: 'lrclib' | 'manual';
  kind: ConflictKind;
  /** Audio span of the conflict, seconds. */
  start: number;
  end: number;
  /** Where the span is in the TimingDoc the conflict was found in. */
  ref: LyricsRef;
  /** Lyric tokens as written before the decision. */
  lyricsWords: string[];
  /** Heard words with their times. */
  heardWords: TranscribedWord[];
  /**
   * 'lyrics': the lyrics were right. 'heard': the transcript was right. 'edited': both were
   * wrong, the user typed `finalText`. 'ignored': dismissed without deciding (not a label).
   */
  choice: Choice;
  /** What this span of the lyrics reads after the decision ('' = nothing is sung here). */
  finalText: string;
  features: ConflictFeatures;
  /** The calibration model's P(lyrics wrong) when the conflict was shown, or null. */
  score: number | null;
}

export interface ResolutionContext {
  id: string;
  songId: string;
  createdAt: number;
  language: SongLanguage;
  transcriberModelId: string;
  alignerModelId: string;
  lyricsSource: 'lrclib' | 'manual';
}

/** Builds the record for a decision. `edited` is the typed text, used only for choice 'edited'. */
export function makeResolution(conflict: Conflict, choice: Choice, ctx: ResolutionContext, options: { edited?: string; score?: number | null } = {}): Resolution {
  const lyricsText = conflict.lyricsWords.join(' ');
  const finalText =
    choice === 'heard' ? conflict.heardWords.map((w) => w.text.trim()).filter(Boolean).join(' ') : choice === 'edited' ? (options.edited ?? '').trim().replace(/\s+/g, ' ') : lyricsText;
  return {
    version: 1,
    ...ctx,
    conflictId: conflict.id,
    kind: conflict.kind,
    start: conflict.start,
    end: conflict.end,
    ref: { ...conflict.ref },
    lyricsWords: [...conflict.lyricsWords],
    heardWords: conflict.heardWords.map((w) => ({ text: w.text, start: w.start, end: w.end })),
    choice,
    finalText,
    features: { ...conflict.features },
    score: options.score ?? null,
  };
}

/**
 * Seconds a recomputed conflict may move and still count as the one the user settled. Conflict
 * ids hash the start rounded to 1 s, so re-alignment moving a start from 10.4 s to 10.6 s changes
 * the id. A few seconds is far below the distance between two repeats of a chorus line.
 */
export const SETTLED_TOLERANCE_SECONDS = 3;

/** What pendingConflicts reads from a stored decision; only `conflictId` is required. */
export type SettledRef = Pick<Resolution, 'conflictId'> & Partial<Pick<Resolution, 'kind' | 'start' | 'lyricsWords' | 'heardWords' | 'finalText' | 'language'>>;

type Comparable = Pick<Conflict, 'id'> & Partial<Pick<Conflict, 'kind' | 'start' | 'lyricsWords' | 'heardWords'>>;

const keysOf = (texts: readonly string[], lang: SongLanguage) => texts.flatMap((t) => wordKeys(t, lang)).join(' ');

/** Same conflict as a decision: same id, or same kind and words with a start within the tolerance. */
function settles(r: SettledRef, c: Comparable, lang: SongLanguage, tolerance: number): boolean {
  if (r.conflictId === c.id) return true;
  if (!r.kind || r.kind !== c.kind || !r.lyricsWords || !r.heardWords || !c.lyricsWords || !c.heardWords) return false;
  const rs = r.start ?? NaN;
  const cs = c.start ?? NaN;
  if (Number.isFinite(rs) !== Number.isFinite(cs) || (Number.isFinite(rs) && Math.abs(rs - cs) > tolerance)) return false;
  const language = r.language ?? lang;
  if (keysOf(r.heardWords.map((w) => w.text), language) !== keysOf(c.heardWords.map((w) => w.text), language)) return false;
  // The lyrics side may read as before the decision, or as its result (an edit the transcript still disagrees with).
  const lyrics = keysOf(c.lyricsWords, language);
  return lyrics === keysOf(r.lyricsWords, language) || (r.finalText !== undefined && lyrics === keysOf([r.finalText], language));
}

/**
 * Conflicts the user has not decided on yet (any recorded choice, 'ignored' included, settles one).
 * A decision settles the conflict with its id, and also a recomputed conflict of the same kind
 * with the same normalised words whose start moved by at most `toleranceSeconds`.
 */
export function pendingConflicts<C extends Comparable>(
  conflicts: readonly C[],
  resolutions: readonly SettledRef[],
  options: { language?: SongLanguage; toleranceSeconds?: number } = {},
): C[] {
  const lang = options.language ?? 'en';
  const tolerance = options.toleranceSeconds ?? SETTLED_TOLERANCE_SECONDS;
  return conflicts.filter((c) => !resolutions.some((r) => settles(r, c, lang, tolerance)));
}

// ---------- mapping TimingDoc lines back to the raw text ----------

/** A sung line as cleanLyrics produces it, with the raw-text position of each of its tokens. */
interface MappedLine {
  text: string;
  /** Index of the raw line (several sung lines share one when it has several time tags). */
  rawLine: number;
  /** null when the raw line could not be traced token by token. */
  tokens: Array<{ text: string; start: number; end: number }> | null;
}

const LINE_BREAK = /\r?\n/g;
// Same patterns as lrc.ts (not exported there).
const LEADING_TIME_TAG = /^\[(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)\]/;
const WORD_TAG = /<\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?>/g;

/**
 * Re-runs parseLrc + cleanLyrics one raw line at a time, recording where each token is in the
 * raw text. Returns undefined when the result differs from cleanLyrics on the whole text: the
 * text cannot then be edited safely.
 */
function mapText(text: string): MappedLine[] | undefined {
  const doc = parseLrc(text);
  const offset = Number(doc.meta.offset ?? 0) / 1000;
  const entries: Array<MappedLine & { time?: number }> = [];
  let rawLine = 0;
  let lineStart = 0;
  const breaks = [...text.matchAll(LINE_BREAK)];
  for (let r = 0; r <= breaks.length; r++, rawLine++) {
    const lineEnd = r < breaks.length ? breaks[r].index : text.length;
    const raw = text.slice(lineStart, lineEnd);
    const base = lineStart;
    lineStart = r < breaks.length ? breaks[r].index + breaks[r][0].length : text.length;

    const cleaned = cleanLyrics(raw).lines;
    if (!cleaned.length) continue;

    // Content after leading whitespace and time tags, without word tags, with raw positions.
    let pos = raw.length - raw.trimStart().length;
    let match: RegExpExecArray | null;
    while ((match = LEADING_TIME_TAG.exec(raw.slice(pos)))) pos += match[0].length;
    const chars: Array<{ ch: string; at: number }> = [];
    const rest = raw.slice(pos);
    const tags = [...rest.matchAll(WORD_TAG)];
    for (let i = 0, t = 0; i < rest.length; ) {
      if (t < tags.length && tags[t].index === i) {
        i += tags[t][0].length;
        t++;
        continue;
      }
      chars.push({ ch: rest[i], at: base + pos + i });
      i++;
    }
    const rawTokens: Array<{ text: string; start: number; end: number }> = [];
    for (let i = 0; i < chars.length; ) {
      if (/\s/.test(chars[i].ch)) {
        i++;
        continue;
      }
      let j = i;
      while (j < chars.length && !/\s/.test(chars[j].ch)) j++;
      rawTokens.push({ text: chars.slice(i, j).map((c) => c.ch).join(''), start: chars[i].at, end: chars[j - 1].at + 1 });
      i = j;
    }

    // cleanLyrics may cut a repeat marker ("x2") off the end; its tokens are a prefix.
    const cleanTokens = cleaned[0].text.split(/\s+/).filter(Boolean);
    let tokens: MappedLine['tokens'] = [];
    for (const [i, tok] of cleanTokens.entries()) {
      const rawTok = rawTokens[i];
      const last = i === cleanTokens.length - 1;
      if (!rawTok || !(last ? rawTok.text.startsWith(tok) : rawTok.text === tok)) {
        tokens = null;
        break;
      }
      // A word tag inside a token makes its raw span longer than its text: not editable.
      if (rawTok.end - rawTok.start < tok.length || text.slice(rawTok.start, rawTok.start + tok.length) !== tok) {
        tokens = null;
        break;
      }
      tokens.push({ text: tok, start: rawTok.start, end: rawTok.start + tok.length });
    }
    for (const line of cleaned) entries.push({ text: line.text, rawLine, tokens, time: line.time === undefined ? undefined : Math.max(0, line.time - offset) });
  }
  if (doc.timed) entries.sort((a, b) => (a.time ?? Infinity) - (b.time ?? Infinity));

  const expected = cleanLyrics(text).lines;
  if (expected.length !== entries.length || expected.some((l, i) => l.text !== entries[i].text)) return undefined;
  return entries;
}

/** Matches TimingDoc lines to sung lines by text, in order (TimingDocs may drop lines). */
function matchLines(docLines: ReadonlyArray<{ text: string }>, mapped: MappedLine[]): number[] | undefined {
  const out: number[] = [];
  let j = 0;
  for (const line of docLines) {
    while (j < mapped.length && mapped[j].text !== line.text) j++;
    if (j === mapped.length) return undefined;
    out.push(j++);
  }
  return out;
}

// ---------- applying ----------

/** The parts of a Resolution that applying needs. */
export type Decision = Pick<Resolution, 'id' | 'choice' | 'ref' | 'lyricsWords' | 'finalText'>;

export interface SkippedDecision {
  decision: Decision;
  reason: 'unmapped-text' | 'unmapped-line' | 'repeated-line' | 'stale' | 'overlap';
}

export interface AppliedResult {
  text: string;
  /** Ids of decisions that changed the text. */
  applied: string[];
  /** Decisions that could not be applied safely; the text is unchanged for them. */
  skipped: SkippedDecision[];
}

interface Edit {
  decision: Decision;
  start: number;
  end: number;
  insert: string;
}

/**
 * Applies 'heard' and 'edited' decisions to the lyrics text ('lyrics' and 'ignored' change
 * nothing). `lines` are the lines the conflicts were found in: `TimingDoc.lines`, or the
 * `cleanLyrics(text).lines` it was built from.
 *
 * Only the affected words' characters change. Replacing words keeps the whitespace and LRC tags
 * around them; deleting words also removes the whitespace that separated them from their
 * neighbour; inserting adds one space. A decision is skipped (and reported) when its line cannot
 * be traced to exactly one raw line, when its words no longer match the text, or when it overlaps
 * another decision.
 */
export function applyResolutions(lyricsText: string, lines: ReadonlyArray<{ text: string }>, decisions: readonly Decision[]): AppliedResult {
  const active = decisions.filter((d) => d.choice === 'heard' || d.choice === 'edited');
  const skipped: SkippedDecision[] = [];
  const mapped = mapText(lyricsText);
  const lineMap = mapped && matchLines(lines, mapped);
  if (!mapped || !lineMap) return { text: lyricsText, applied: [], skipped: active.map((decision) => ({ decision, reason: 'unmapped-text' })) };

  const rawUse = new Map<number, number>();
  for (const m of mapped) rawUse.set(m.rawLine, (rawUse.get(m.rawLine) ?? 0) + 1);

  const edits: Edit[] = [];
  for (const decision of active) {
    const { line, word, count } = decision.ref;
    const m = lineMap[line] !== undefined ? mapped[lineMap[line]] : undefined;
    if (!m || !m.tokens) {
      skipped.push({ decision, reason: 'unmapped-line' });
      continue;
    }
    if (rawUse.get(m.rawLine)! > 1) {
      skipped.push({ decision, reason: 'repeated-line' });
      continue;
    }
    const toks = m.tokens;
    const words = toks.slice(word, word + count).map((t) => t.text);
    if (word < 0 || word + count > toks.length || words.join(' ') !== decision.lyricsWords.join(' ') || (count === 0 && decision.lyricsWords.length)) {
      skipped.push({ decision, reason: 'stale' });
      continue;
    }
    const text = decision.finalText.trim().replace(/\s+/g, ' ');
    if (count === 0) {
      if (!text) continue;
      if (word < toks.length) edits.push({ decision, start: toks[word].start, end: toks[word].start, insert: `${text} ` });
      else if (toks.length) edits.push({ decision, start: toks[toks.length - 1].end, end: toks[toks.length - 1].end, insert: ` ${text}` });
      else skipped.push({ decision, reason: 'unmapped-line' });
      continue;
    }
    let start = toks[word].start;
    let end = toks[word + count - 1].end;
    if (!text) {
      // Deleting: also take the whitespace towards the next word, else towards the previous one.
      if (word + count < toks.length) while (end < lyricsText.length && /[ \t]/.test(lyricsText[end])) end++;
      else if (word > 0) while (start > 0 && /[ \t]/.test(lyricsText[start - 1])) start--;
    }
    edits.push({ decision, start, end, insert: text });
  }

  // Overlaps: an insertion may share its position with an edit's start, nothing else may touch.
  // Sorted by position, an insertion before a replacement at the same place; applied back to front.
  edits.sort((a, b) => a.start - b.start || a.end - b.end);
  const kept: Edit[] = [];
  let reach = -1;
  for (const e of edits) {
    const prev = kept[kept.length - 1];
    const overlaps = prev && (e.start < reach || (e.start === prev.start && e.end === e.start && prev.end === prev.start));
    if (overlaps) skipped.push({ decision: e.decision, reason: 'overlap' });
    else {
      kept.push(e);
      reach = Math.max(reach, e.end);
    }
  }

  let out = lyricsText;
  for (let i = kept.length - 1; i >= 0; i--) {
    const e = kept[i];
    out = out.slice(0, e.start) + e.insert + out.slice(e.end);
  }
  return { text: out, applied: kept.map((e) => e.decision.id), skipped };
}
