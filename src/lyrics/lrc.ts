/**
 * Minimal LRC reading: enough to accept pasted synced lyrics (e.g. from LRCLIB).
 *
 * - `[mm:ss.xx]` line tags, several per line for repeated lines ("[00:12.00][01:30.00]Chorus").
 * - Metadata tags (`[ar:…]`, `[ti:…]`, `[length:…]`, `[offset:+/-ms]`) are read or skipped.
 * - Enhanced word tags `<mm:ss.xx>` are removed from the text and kept as per-word times
 *   (`[00:12.00]<00:12.00>Hello <00:12.50>world <00:13.10>`, the last tag ending the line).
 *
 * LRC times belong to whichever release the author timed, so Canta aligns against the user's own
 * audio unless the user chooses a file's word timing (sharing corrections of the same recording).
 * writeLrc exports a timing document in the same enhanced form.
 */

import type { TimingDoc } from './timing';

export interface LrcWord {
  text: string;
  /** From the word tag before it; undefined for words between tags. */
  time?: number;
}

export interface LrcLine {
  text: string;
  /** Line start in seconds, or undefined for plain (untimed) lines. */
  time?: number;
  /** Words with their enhanced-LRC tags, when the line has any. */
  words?: LrcWord[];
  /** Line end from a trailing word tag, if any. */
  end?: number;
}

export interface LrcDocument {
  lines: LrcLine[];
  timed: boolean;
  meta: Record<string, string>;
}

const LEADING_TIME_TAG = /^\[(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)\]/;
const META_TAG = /^\[([a-z]+):(.*)\]$/i;
const WORD_TAG = /<\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?>/g;
const WORD_TAG_PARTS = /<(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)>/g;

/** Words of a line with their tags; `end` from a trailing tag with no word after it. */
function wordsOf(content: string): { words: LrcWord[]; end?: number } | undefined {
  if (!WORD_TAG.test(content)) return undefined;
  WORD_TAG.lastIndex = 0;
  const words: LrcWord[] = [];
  let end: number | undefined;
  let pending: number | undefined;
  let last = 0;
  const take = (text: string) => {
    const parts = text.split(/\s+/).filter(Boolean);
    parts.forEach((p, i) => words.push({ text: p, time: i === 0 ? pending : undefined }));
    if (parts.length) pending = undefined;
  };
  for (const m of content.matchAll(WORD_TAG_PARTS)) {
    take(content.slice(last, m.index));
    pending = toSeconds(m[1], m[2]);
    last = (m.index ?? 0) + m[0].length;
  }
  take(content.slice(last));
  if (pending !== undefined) end = pending;
  return { words, end };
}

function toSeconds(min: string, sec: string): number {
  return Number(min) * 60 + Number(sec.replace(':', '.'));
}

export function parseLrc(text: string): LrcDocument {
  const meta: Record<string, string> = {};
  const lines: LrcLine[] = [];
  let timed = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const times: number[] = [];
    let rest = line;
    let match: RegExpExecArray | null;
    while ((match = LEADING_TIME_TAG.exec(rest))) {
      times.push(toSeconds(match[1], match[2]));
      rest = rest.slice(match[0].length);
    }
    if (times.length === 0) {
      const m = META_TAG.exec(line);
      if (m && !/\s/.test(m[1])) {
        meta[m[1].toLowerCase()] = m[2].trim();
        continue;
      }
    }
    const content = rest.replace(WORD_TAG, '').replace(/\s+/g, ' ').trim();
    const tagged = wordsOf(rest);
    if (times.length) {
      timed = true;
      if (!content) continue; // timed empty line = instrumental break marker
      for (const time of times) lines.push({ text: content, time, ...(tagged && times.length === 1 ? { words: tagged.words, end: tagged.end } : {}) });
    } else if (content) {
      lines.push({ text: content });
    }
  }
  if (timed) {
    const offset = Number(meta.offset ?? 0) / 1000; // LRC offset: positive = lyrics earlier
    const shift = (t: number) => Math.max(0, t - offset);
    for (const l of lines) {
      if (l.time !== undefined) l.time = shift(l.time);
      if (l.end !== undefined) l.end = shift(l.end);
      for (const w of l.words ?? []) if (w.time !== undefined) w.time = shift(w.time);
    }
    lines.sort((a, b) => (a.time ?? Infinity) - (b.time ?? Infinity));
  }
  return { lines, timed, meta };
}

export interface LineAgreement {
  lines: number;
  /** Median of (aligned − LRC) line start, seconds: a constant release/offset difference. */
  medianOffset: number;
  /** Median |difference| after removing that offset, seconds. */
  medianError: number;
  /** Share of lines within 0.2 s / 0.5 s after removing the offset. */
  within200: number;
  within500: number;
}

/** Compares aligned line starts with LRC line times (both in seconds, same order). */
export function lineAgreement(aligned: Array<number | undefined>, lrc: Array<number | undefined>): LineAgreement | undefined {
  const diffs: number[] = [];
  for (let i = 0; i < Math.min(aligned.length, lrc.length); i++) {
    const a = aligned[i];
    const b = lrc[i];
    if (a !== undefined && b !== undefined && Number.isFinite(a)) diffs.push(a - b);
  }
  if (diffs.length === 0) return undefined;
  const median = (xs: number[]) => {
    const s = [...xs].sort((x, y) => x - y);
    const m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  };
  const offset = median(diffs);
  const errors = diffs.map((d) => Math.abs(d - offset));
  return {
    lines: diffs.length,
    medianOffset: offset,
    medianError: median(errors),
    within200: errors.filter((e) => e <= 0.2).length / errors.length,
    within500: errors.filter((e) => e <= 0.5).length / errors.length,
  };
}

// ---------- writing ----------

function stamp(t: number): string {
  const cs = Math.max(0, Math.round(t * 100));
  const m = Math.floor(cs / 6000);
  const sec = (cs % 6000) / 100;
  return `${String(m).padStart(2, '0')}:${sec.toFixed(2).padStart(5, '0')}`;
}

export interface LrcMeta {
  title?: string;
  artist?: string;
  album?: string;
  lengthS?: number;
}

/**
 * A timing document as enhanced LRC: each line starts with its time tag, each word with its own
 * tag, and a final tag closes the line. Players that ignore word tags still show the lines.
 */
export function writeLrc(doc: TimingDoc, meta: LrcMeta, enhanced = true): string {
  const out: string[] = [];
  const clean = (s: string) => s.replace(/[[\]\r\n]/g, ' ').trim();
  if (meta.title) out.push(`[ti:${clean(meta.title)}]`);
  if (meta.artist) out.push(`[ar:${clean(meta.artist)}]`);
  if (meta.album) out.push(`[al:${clean(meta.album)}]`);
  if (meta.lengthS) out.push(`[length:${stamp(meta.lengthS).replace(/\.\d+$/, '')}]`);
  out.push('[re:Canta]');
  for (const line of doc.lines) {
    if (!Number.isFinite(line.start)) {
      out.push(line.text);
      continue;
    }
    if (!enhanced || line.words.length === 0) {
      out.push(`[${stamp(line.start)}]${line.text}`);
      continue;
    }
    const words = line.words.map((w) => `<${stamp(w.start)}>${w.text}`).join(' ');
    out.push(`[${stamp(line.start)}]${words} <${stamp(line.end)}>`);
  }
  return out.join('\n') + '\n';
}
