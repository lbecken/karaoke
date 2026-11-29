/** Pure timing helpers shared by the benchmark's alignment check and, later, the player. */

export interface TimedSpan {
  start: number;
  end: number;
}

/** Index of the last span whose start is ≤ t (spans sorted by start), or -1 before the first. */
export function spanIndexAt(spans: readonly TimedSpan[], t: number): number {
  let lo = 0;
  let hi = spans.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (spans[mid].start <= t) {
      found = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return found;
}

export type WordState = 'future' | 'now' | 'sung';

/** State of word `i` at time t, given the index of the last word that has started. */
export function wordState(spans: readonly TimedSpan[], i: number, current: number, t: number): WordState {
  if (i > current) return 'future';
  if (i < current) return 'sung';
  return t < spans[i].end ? 'now' : 'sung';
}

/** Song position from an AudioContext clock, corrected for output latency and a user offset. */
export function songPosition(contextTime: number, startedAt: number, startOffset: number, outputLatency: number, userOffsetMs: number): number {
  return startOffset + (contextTime - startedAt) - outputLatency - userOffsetMs / 1000;
}
