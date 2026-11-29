/**
 * Runs the processing pipeline for songs, one stage after another, outside of any React
 * component so it keeps going while the user moves around the app. Components subscribe to
 * job state. Each finished stage is saved, so a reload resumes instead of repeating it; a stage
 * cut off by a reload is reported as interrupted and only restarted when the user asks.
 */

import { decodeFile } from '../audio/decode';
import { encodeStem } from './stem-codec';
import { getSong, putSongFile, saveSong, songFile } from './processor-io';
import { pendingStages, stageFailed, stageFinished, stageStarted, type Song, type StageName } from './song';
import type { TierChoice } from './tiers';
import { CancelledError, runStage } from './workers';
import type { SeparateResult } from '../workers/protocol';

export type JobPhase = 'prepare' | 'download' | 'load' | 'run' | 'encode' | 'save';

export interface JobState {
  songId: string;
  stage: StageName;
  phase: JobPhase;
  /** 0..1 within the phase. */
  fraction: number;
  detail?: string;
  startedAt: number;
  /** Set at the first 'run' progress, to estimate the time left from the run rate. */
  runStartedAt?: number;
  runStartFraction?: number;
  bytesDone?: number;
  bytesTotal?: number;
}

type Listener = () => void;

class Processor {
  private jobs = new Map<string, { state: JobState; abort: AbortController }>();
  private listeners = new Set<Listener>();
  private snapshot: ReadonlyMap<string, JobState> = new Map();

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** Stable snapshot for useSyncExternalStore. */
  getSnapshot = (): ReadonlyMap<string, JobState> => this.snapshot;

  isRunning(songId: string): boolean {
    return this.jobs.has(songId);
  }

  cancel(songId: string): void {
    this.jobs.get(songId)?.abort.abort();
  }

  private emit(): void {
    this.snapshot = new Map([...this.jobs].map(([id, job]) => [id, job.state]));
    for (const l of this.listeners) l();
  }

  private update(songId: string, patch: Partial<JobState>): void {
    const job = this.jobs.get(songId);
    if (!job) return;
    job.state = { ...job.state, ...patch };
    this.emit();
  }

  /** Runs every pending stage of a song. Resolves with the final song record. */
  async process(songId: string, tier: TierChoice, onLog?: (text: string) => void): Promise<Song> {
    if (this.jobs.has(songId)) throw new Error('This song is already being processed');
    let song = await getSong(songId);
    if (!song) throw new Error('Song not found');
    const abort = new AbortController();
    try {
      for (const stage of pendingStages(song)) {
        this.jobs.set(songId, { abort, state: { songId, stage, phase: 'prepare', fraction: 0, startedAt: performance.now() } });
        this.emit();
        if (stage === 'separate') song = await this.separate(song, tier, abort.signal, onLog);
      }
      return song;
    } finally {
      this.jobs.delete(songId);
      this.emit();
    }
  }

  private async separate(song: Song, tier: TierChoice, signal: AbortSignal, onLog?: (text: string) => void): Promise<Song> {
    const modelId = tier.separation;
    if (!modelId) throw new Error('This device tier has no separation model');
    const t0 = performance.now();
    song = stageStarted(song, 'separate', { modelId, backend: tier.backend });
    await saveSong(song); // if the page dies from here on, the next start reports "interrupted"
    try {
      const original = await songFile(song.id, 'original');
      if (!original) throw new Error('The original file is missing from storage');
      const pcm = await decodeFile(original, 44100);
      if (signal.aborted) throw new CancelledError();
      const { result } = await runStage<SeparateResult>(
        { type: 'separate', modelId, backend: tier.backend, threads: 0, optLevel: 'auto', left: pcm.left, right: pcm.right },
        [pcm.left.buffer, pcm.right.buffer],
        {
          onProgress: (phase, done, total, detail) => {
            const state = this.jobs.get(song.id)?.state;
            const fraction = total > 0 ? done / total : 0;
            const patch: Partial<JobState> = { phase, fraction, detail };
            if (phase === 'download') Object.assign(patch, { bytesDone: done, bytesTotal: total });
            if (phase === 'run' && state?.runStartedAt === undefined) Object.assign(patch, { runStartedAt: performance.now(), runStartFraction: fraction });
            this.update(song.id, patch);
          },
          onLog: (level, text) => onLog?.(`[separate:${level}] ${text}`),
        },
        signal,
      );
      this.update(song.id, { phase: 'encode', fraction: 0, detail: undefined });
      const instrumental = await encodeStem(result.instrumental, pcm.sampleRate);
      if (signal.aborted) throw new CancelledError();
      this.update(song.id, { phase: 'encode', fraction: 0.5 });
      const vocals = await encodeStem(result.vocals, pcm.sampleRate);
      if (signal.aborted) throw new CancelledError();
      this.update(song.id, { phase: 'save', fraction: 0 });
      await putSongFile(song.id, 'instrumental', instrumental.blob);
      await putSongFile(song.id, 'vocals', vocals.blob);
      song = {
        ...song,
        files: {
          ...song.files,
          instrumental: { name: 'instrumental', bytes: instrumental.blob.size, codec: instrumental.codec },
          vocals: { name: 'vocals', bytes: vocals.blob.size, codec: vocals.codec },
        },
      };
      song = stageFinished(song, 'separate', performance.now() - t0);
      await saveSong(song);
      return song;
    } catch (error) {
      const cancelled = error instanceof CancelledError;
      song = stageFailed(song, 'separate', cancelled ? 'cancelled' : (error as Error).message, cancelled);
      await saveSong(song);
      throw error;
    }
  }
}

export const processor = new Processor();

/** Seconds left, from the rate of 'run' progress (model loading is excluded). */
export function secondsLeft(state: JobState, now = performance.now()): number | undefined {
  if (state.phase !== 'run' || state.runStartedAt === undefined || state.runStartFraction === undefined) return undefined;
  const progressed = state.fraction - state.runStartFraction;
  if (progressed <= 0 || state.fraction >= 1) return undefined;
  const rate = progressed / ((now - state.runStartedAt) / 1000);
  return (1 - state.fraction) / rate;
}
