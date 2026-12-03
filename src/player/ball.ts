/**
 * Bouncing-ball timing (BRIEF §9). Pure functions, so the motion can be tested without a screen:
 *
 * - lineSchedule: when each line takes over the display, and which lines get a count-in.
 * - displayAt: what is on screen at time t (rest, count-in or singing, and the beat number).
 * - buildHops / ballAt: the ball's path. It lands on each syllable at its onset. Between onsets it
 *   rests on the syllable, then takes off at most HOP_MAX before the next onset and flies a
 *   parabola onto it, so long held notes do not make it drift slowly across the screen. Hop
 *   height grows with the hop's duration, up to a cap.
 */

import type { TimingDoc } from '../lyrics/timing';

/** Silence before a line (s) that earns a count-in. */
export const COUNT_IN_GAP = 3.5;
/** Longest count-in (s): three beats. */
export const COUNT_IN_MAX = 3;
/** How early (s) the next line takes over after a short gap. */
export const LEAD_MAX = 0.6;
/** A line counts as finished this long (s) after its end; then the display rests. */
export const REST_AFTER = 1.0;
/** Longest hop (s): the ball waits on a held syllable and takes off this long before the next. */
export const HOP_MAX = 0.55;

export interface LineSlot {
  line: number;
  /** When the line takes over the display. */
  entry: number;
  /** Count-in beat times (three), when the line follows a long gap. */
  beats?: number[];
}

function lastOnset(doc: TimingDoc, i: number): number {
  const line = doc.lines[i];
  const word = line.words[line.words.length - 1];
  const syl = word?.syllables?.[word.syllables.length - 1];
  return syl?.start ?? word?.start ?? line.start;
}

export function lineSchedule(doc: TimingDoc): LineSlot[] {
  const slots: LineSlot[] = [];
  doc.lines.forEach((line, i) => {
    const start = line.start;
    const prevEnd = i > 0 ? doc.lines[i - 1].end : 0;
    const gap = start - prevEnd;
    if (gap >= COUNT_IN_GAP) {
      const duration = Math.min(COUNT_IN_MAX, gap - 0.5);
      slots.push({ line: i, entry: start - duration, beats: [start - duration, start - (2 * duration) / 3, start - duration / 3] });
      return;
    }
    const lead = Math.min(LEAD_MAX, Math.max(0.1, gap * 0.6));
    let entry = start - lead;
    if (i > 0) {
      // Let the previous line's last syllable land first, and never go back in time.
      entry = Math.max(entry, Math.min(start, lastOnset(doc, i - 1) + 0.15), slots[i - 1].entry);
    } else entry = Math.max(0, entry);
    slots.push({ line: i, entry: Math.min(entry, start) });
  });
  return slots;
}

export type DisplayMode = 'rest' | 'countin' | 'sing';

export interface Display {
  /** Line on the main row, -1 for none (before the first line). */
  line: number;
  mode: DisplayMode;
  /** Line previewed below. */
  next: number;
  /** Count-in number being shown (3, 2, 1). */
  beat?: number;
}

export function displayAt(doc: TimingDoc, slots: LineSlot[], t: number): Display {
  let lo = 0;
  let hi = slots.length - 1;
  let i = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (slots[mid].entry <= t) {
      i = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  const next = i + 1 < doc.lines.length ? i + 1 : -1;
  if (i < 0) return { line: -1, mode: 'rest', next: doc.lines.length ? 0 : -1 };
  const slot = slots[i];
  const line = doc.lines[i];
  if (t < line.start && slot.beats) {
    let k = 0;
    while (k + 1 < slot.beats.length && slot.beats[k + 1] <= t) k++;
    return { line: i, mode: 'countin', next, beat: slot.beats.length - k };
  }
  if (t > line.end + REST_AFTER && (next < 0 || slots[next].entry > t)) return { line: i, mode: 'rest', next };
  return { line: i, mode: 'sing', next };
}

export interface Hop {
  t0: number;
  t1: number;
  x0: number;
  x1: number;
  /** Peak height, px. */
  h: number;
}

export interface HopOptions {
  /** Font size of the line in px: heights scale with it. */
  scale: number;
}

function hopHeight(duration: number, scale: number): number {
  return Math.min(0.9 * scale, (0.25 + 1.2 * duration) * scale);
}

/** One hop landing at t1, taking off at most HOP_MAX before it. */
function hop(t0: number, t1: number, x0: number, x1: number, scale: number): Hop {
  const takeoff = Math.max(t0, t1 - HOP_MAX);
  return { t0: takeoff, t1, x0, x1, h: hopHeight(t1 - takeoff, scale) };
}

/**
 * The ball's path for one displayed line. `onsets[k]` and `xs[k]` are the onset time and centre
 * of syllable k; `parkX` is where the ball waits before the first syllable.
 */
export function buildHops(slot: LineSlot, onsets: number[], xs: number[], parkX: number, options: HopOptions): Hop[] {
  const hops: Hop[] = [];
  if (onsets.length === 0) return hops;
  if (slot.beats) {
    const b = slot.beats;
    // Small hops in place on each beat, then onto the first syllable.
    for (let k = 0; k + 1 < b.length; k++) hops.push({ t0: b[k], t1: b[k + 1], x0: parkX, x1: parkX, h: hopHeight(Math.min(HOP_MAX, b[k + 1] - b[k]), options.scale) * 0.7 });
    hops.push(hop(b[b.length - 1], onsets[0], parkX, xs[0], options.scale));
  } else {
    hops.push(hop(Math.min(slot.entry, onsets[0]), onsets[0], parkX, xs[0], options.scale));
  }
  for (let k = 0; k + 1 < onsets.length; k++) {
    if (onsets[k + 1] > onsets[k]) hops.push(hop(onsets[k], onsets[k + 1], xs[k], xs[k + 1], options.scale));
  }
  return hops;
}

export interface BallPosition {
  x: number;
  /** Height above the resting line, px (0 = landed). */
  y: number;
}

/**
 * Where the ball is at time t. With `reduced` (prefers-reduced-motion) it never flies: it sits on
 * the last syllable it reached and moves on at each onset.
 */
export function ballAt(hops: Hop[], t: number, reduced = false): BallPosition {
  if (hops.length === 0) return { x: 0, y: 0 };
  if (t < hops[0].t0) return { x: hops[0].x0, y: 0 };
  for (const h of hops) {
    if (t >= h.t1) continue;
    if (t < h.t0) return { x: h.x0, y: 0 }; // waiting on a held syllable
    if (reduced) return { x: h.x0, y: 0 };
    const u = (t - h.t0) / Math.max(1e-6, h.t1 - h.t0);
    return { x: h.x0 + (h.x1 - h.x0) * u, y: 4 * h.h * u * (1 - u) };
  }
  const last = hops[hops.length - 1];
  return { x: last.x1, y: 0 };
}
