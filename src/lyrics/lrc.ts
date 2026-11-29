/**
 * Minimal LRC reading: enough to accept pasted synced lyrics (e.g. from LRCLIB).
 *
 * - `[mm:ss.xx]` line tags, several per line for repeated lines ("[00:12.00][01:30.00]Chorus").
 * - Metadata tags (`[ar:…]`, `[ti:…]`, `[length:…]`, `[offset:+/-ms]`) are read or skipped.
 * - Enhanced word tags `<mm:ss.xx>` are removed from the text (their times are kept per line).
 *
 * LRC times belong to whichever release the author timed. They are hints only: Canta always
 * aligns against the user's own audio (BRIEF.md §5). Full import/export is Phase 5.
 */

export interface LrcLine {
  text: string;
  /** Line start in seconds, or undefined for plain (untimed) lines. */
  time?: number;
}

export interface LrcDocument {
  lines: LrcLine[];
  timed: boolean;
  meta: Record<string, string>;
}

const LEADING_TIME_TAG = /^\[(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)\]/;
const META_TAG = /^\[([a-z]+):(.*)\]$/i;
const WORD_TAG = /<\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?>/g;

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
    if (times.length) {
      timed = true;
      if (!content) continue; // timed empty line = instrumental break marker
      for (const time of times) lines.push({ text: content, time });
    } else if (content) {
      lines.push({ text: content });
    }
  }
  if (timed) {
    const offset = Number(meta.offset ?? 0) / 1000; // LRC offset: positive = lyrics earlier
    for (const l of lines) if (l.time !== undefined) l.time = Math.max(0, l.time - offset);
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
