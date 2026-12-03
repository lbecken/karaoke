/**
 * Timing edits for the lyrics editor (Phase 5). Pure functions on timing documents: they return
 * new documents and never change their input. Hand-timed lines are marked `edited`, which keeps
 * them through later re-alignments (mergeEditedLines).
 */

import type { TimedLine, TimedWord, TimingDoc } from './timing';

const GAP = 0.05; // s kept between a line and the next when one is squeezed

function cloneDoc(doc: TimingDoc): TimingDoc {
  return JSON.parse(JSON.stringify(doc)) as TimingDoc;
}

/** Maps the line's times linearly from [line.start, line.end] onto [start, end]. */
function remap(line: TimedLine, start: number, end: number, edited: boolean): void {
  const s0 = line.start;
  const span = Math.max(1e-6, line.end - line.start);
  const scale = Math.max(0, end - start) / span;
  const map = (t: number) => start + (t - s0) * scale;
  for (const w of line.words) {
    w.start = map(w.start);
    w.end = map(w.end);
    if (edited) w.edited = true;
    for (const s of w.syllables ?? []) {
      s.start = map(s.start);
      s.end = map(s.end);
    }
  }
  line.start = start;
  line.end = end;
}

/**
 * Moves line `index` to start at `start`, keeping its internal timing, and marks it edited. A
 * neighbour it would overlap is squeezed: the previous line is shortened to end before it, and
 * the moved line is shortened to end before the next one.
 */
export function moveLine(doc: TimingDoc, index: number, start: number): TimingDoc {
  const out = cloneDoc(doc);
  const line = out.lines[index];
  if (!line) return out;
  start = Math.max(0, start);
  let end = start + (line.end - line.start);
  const next = out.lines[index + 1];
  if (next && end > next.start - GAP) end = Math.max(start + 0.1, next.start - GAP);
  remap(line, start, end, true);
  const prev = out.lines[index - 1];
  if (prev && prev.end > start - GAP) {
    const prevEnd = Math.max(prev.start + 0.1, start - GAP);
    // If the line moved before the previous one started, the previous line keeps a minimum span.
    remap(prev, Math.min(prev.start, prevEnd - 0.1), prevEnd, false);
  }
  return out;
}

export function nudgeLine(doc: TimingDoc, index: number, delta: number): TimingDoc {
  const line = doc.lines[index];
  return line ? moveLine(doc, index, line.start + delta) : doc;
}

export interface Tap {
  line: number;
  /** Lyrics time of the tap (audio time minus the lyrics offset). */
  time: number;
}

/** Applies tap-along taps in order: each tap moves its line to the tapped time. */
export function applyTaps(doc: TimingDoc, taps: Tap[]): TimingDoc {
  return taps.reduce((d, tap) => moveLine(d, tap.line, tap.time), doc);
}

/**
 * Words to point the user at: the least sure tenth of the song's words, and only those under
 * 0.3. The aligner's confidence is a weak signal on its own (docs/PHASE0.md: correctly placed
 * words scored as low as 0.03), so the editor marks a few words rather than many. Keys are "line:word".
 */
export function lowConfidenceWords(doc: TimingDoc, share = 0.1, ceiling = 0.3): Set<string> {
  if (doc.timing !== 'aligned') return new Set();
  const all: Array<{ key: string; c: number }> = [];
  doc.lines.forEach((line, l) => line.words.forEach((w, i) => !w.edited && all.push({ key: `${l}:${i}`, c: w.confidence })));
  if (all.length === 0) return new Set();
  const sorted = [...all].sort((a, b) => a.c - b.c);
  const cut = sorted[Math.max(0, Math.ceil(all.length * share) - 1)].c;
  return new Set(all.filter((x) => x.c <= cut && x.c < ceiling).map((x) => x.key));
}

const norm = (text: string) => text.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/**
 * After re-alignment, lines the user timed by hand keep their hand-set timing when their text
 * is unchanged. Lines are matched by normalised text and by occurrence (the second "chorus line"
 * matches the second one), and must have the same number of words.
 */
export function mergeEditedLines(fresh: TimingDoc, previous: TimingDoc | undefined): TimingDoc {
  if (!previous) return fresh;
  const edited = new Map<string, TimedLine>();
  const seenOld = new Map<string, number>();
  for (const line of previous.lines) {
    const key = norm(line.text);
    const n = (seenOld.get(key) ?? 0) + 1;
    seenOld.set(key, n);
    if (line.words.some((w) => w.edited)) edited.set(`${key}#${n}`, line);
  }
  if (edited.size === 0) return fresh;
  const out = cloneDoc(fresh);
  const seenNew = new Map<string, number>();
  out.lines = out.lines.map((line) => {
    const key = norm(line.text);
    const n = (seenNew.get(key) ?? 0) + 1;
    seenNew.set(key, n);
    const old = edited.get(`${key}#${n}`);
    if (!old || old.words.length !== line.words.length) return line;
    return {
      ...line,
      start: old.start,
      end: old.end,
      words: line.words.map((w, i): TimedWord => ({ ...old.words[i], text: w.text })),
    };
  });
  // Keep lines in time order after restoring hand-set times.
  out.lines.sort((a, b) => a.start - b.start);
  return out;
}
