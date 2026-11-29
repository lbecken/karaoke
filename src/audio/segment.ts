/**
 * Loudness-based segmentation of an isolated vocal stem, for Whisper.
 *
 * Whisper is fed chunks cut at silences (never fixed 30 s windows) and regions with no
 * vocal energy are skipped, because Whisper invents text over music and silence.
 * See BRIEF.md §6 "Preparing audio for Whisper".
 */

export interface SegmentOptions {
  /** Analysis hop in seconds. */
  hop?: number;
  /** Analysis window in seconds. */
  window?: number;
  /** A frame is "voiced" when louder than max(absoluteFloorDb, loudDb - relativeDb). */
  absoluteFloorDb?: number;
  relativeDb?: number;
  /** Percentile (0..1) of frame loudness taken as the "loud" reference. */
  loudPercentile?: number;
  /** Silences shorter than this are bridged (keeps phrases together). */
  minSilence?: number;
  /** Voiced islands shorter than this are dropped (clicks, residue). */
  minVoiced?: number;
  /** Padding added around each voiced region. */
  pad?: number;
  /** Adjacent regions closer than this are merged into one chunk if it stays ≤ maxChunk. */
  maxMergeGap?: number;
  /** Hard maximum chunk length (Whisper's window is 30 s). */
  maxChunk?: number;
}

export interface Segment {
  /** Start and end in samples. */
  start: number;
  end: number;
}

const DEFAULTS: Required<SegmentOptions> = {
  hop: 0.02,
  window: 0.04,
  absoluteFloorDb: -50,
  relativeDb: 28,
  loudPercentile: 0.95,
  minSilence: 0.35,
  minVoiced: 0.15,
  pad: 0.2,
  maxMergeGap: 1.5,
  maxChunk: 28,
};

/** Frame loudness in dBFS (RMS over `window`, every `hop`). */
export function frameLoudnessDb(samples: Float32Array, sampleRate: number, hop = DEFAULTS.hop, window = DEFAULTS.window): Float32Array {
  const hopSamples = Math.max(1, Math.round(hop * sampleRate));
  const winSamples = Math.max(1, Math.round(window * sampleRate));
  const frames = Math.max(0, Math.ceil(samples.length / hopSamples));
  const out = new Float32Array(frames);
  for (let f = 0; f < frames; f++) {
    const center = f * hopSamples + (hopSamples >> 1);
    const start = Math.max(0, center - (winSamples >> 1));
    const end = Math.min(samples.length, start + winSamples);
    let sum = 0;
    for (let i = start; i < end; i++) sum += samples[i] * samples[i];
    const meanSquare = end > start ? sum / (end - start) : 0;
    out[f] = meanSquare > 1e-12 ? 10 * Math.log10(meanSquare) : -120;
  }
  return out;
}

export function segmentByLoudness(samples: Float32Array, sampleRate: number, options: SegmentOptions = {}): Segment[] {
  const o = { ...DEFAULTS, ...options };
  const db = frameLoudnessDb(samples, sampleRate, o.hop, o.window);
  if (db.length === 0) return [];
  const hopSamples = Math.max(1, Math.round(o.hop * sampleRate));

  const sorted = Float32Array.from(db).sort();
  const loud = sorted[Math.min(sorted.length - 1, Math.floor(o.loudPercentile * sorted.length))];
  const threshold = Math.max(o.absoluteFloorDb, loud - o.relativeDb);
  const voiced = new Uint8Array(db.length);
  for (let f = 0; f < db.length; f++) voiced[f] = db[f] > threshold ? 1 : 0;

  // Runs of voiced frames, as [startFrame, endFrame).
  let runs = toRuns(voiced);
  runs = bridgeGaps(runs, Math.round(o.minSilence / o.hop));
  const minVoicedFrames = Math.round(o.minVoiced / o.hop);
  runs = runs.filter(([s, e]) => e - s >= minVoicedFrames);

  // Pad and convert to samples.
  const padSamples = Math.round(o.pad * sampleRate);
  let regions: Segment[] = runs.map(([s, e]) => ({
    start: Math.max(0, s * hopSamples - padSamples),
    end: Math.min(samples.length, e * hopSamples + padSamples),
  }));
  regions = mergeOverlapping(regions);

  // Split regions longer than maxChunk at their quietest frame.
  const maxChunkSamples = Math.round(o.maxChunk * sampleRate);
  const split: Segment[] = [];
  for (const region of regions) splitLong(region, maxChunkSamples, db, hopSamples, split);

  // Greedily merge neighbours across short gaps while staying within maxChunk.
  const maxGapSamples = Math.round(o.maxMergeGap * sampleRate);
  const merged: Segment[] = [];
  for (const seg of split) {
    const last = merged[merged.length - 1];
    if (last && seg.start - last.end <= maxGapSamples && seg.end - last.start <= maxChunkSamples) {
      last.end = seg.end;
    } else {
      merged.push({ ...seg });
    }
  }
  return merged;
}

function toRuns(flags: Uint8Array): Array<[number, number]> {
  const runs: Array<[number, number]> = [];
  let start = -1;
  for (let i = 0; i <= flags.length; i++) {
    const on = i < flags.length && flags[i] === 1;
    if (on && start < 0) start = i;
    if (!on && start >= 0) {
      runs.push([start, i]);
      start = -1;
    }
  }
  return runs;
}

function bridgeGaps(runs: Array<[number, number]>, maxGap: number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (const run of runs) {
    const last = out[out.length - 1];
    if (last && run[0] - last[1] < maxGap) last[1] = run[1];
    else out.push([run[0], run[1]]);
  }
  return out;
}

function mergeOverlapping(segments: Segment[]): Segment[] {
  const out: Segment[] = [];
  for (const seg of segments) {
    const last = out[out.length - 1];
    if (last && seg.start <= last.end) last.end = Math.max(last.end, seg.end);
    else out.push({ ...seg });
  }
  return out;
}

function splitLong(region: Segment, maxLen: number, db: Float32Array, hopSamples: number, out: Segment[]): void {
  let start = region.start;
  while (region.end - start > maxLen) {
    // Look for the quietest frame between 50% and 100% of maxLen from `start`.
    const lo = Math.floor((start + maxLen * 0.5) / hopSamples);
    const hi = Math.min(db.length - 1, Math.floor((start + maxLen) / hopSamples) - 1);
    let best = hi;
    for (let f = lo; f <= hi; f++) if (db[f] < db[best]) best = f;
    const cut = Math.max(start + 1, Math.min(best * hopSamples, start + maxLen));
    out.push({ start, end: cut });
    start = cut;
  }
  out.push({ start, end: region.end });
}
