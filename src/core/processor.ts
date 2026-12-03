/**
 * Runs the processing pipeline for songs, one stage after another, outside of any React
 * component so it keeps going while the user moves around the app. Components subscribe to
 * job state.
 *
 * - Every change to a song record is an atomic read-modify-write (mutateSong), so lyrics saved
 *   while separation runs are never overwritten.
 * - After each stage the song is read again: lyrics added meanwhile get aligned in the same run.
 * - A stage cut off by a reload is reported as interrupted at the next start and only restarted
 *   when the user asks (DECISIONS.md D22).
 */

import { decodeFile } from '../audio/decode';
import { downmixToMono } from '../audio/pcm';
import { resample } from '../audio/resample';
import { cleanLyrics } from '../lyrics/clean';
import { mergeEditedLines } from '../lyrics/edit';
import { timingFromAlignment, type TimingDoc } from '../lyrics/timing';
import { isSongLanguage, LANGUAGES } from '../languages';
import { modelById } from '../models';
import { missingBytes } from './downloads';
import { decodeStem, encodeStem } from './stem-codec';
import { getSong, mutateSong, putSongFile, songFile } from './processor-io';
import { pendingStages, songStatus, stageFailed, stageFinished, stageStarted, type Song, type StageName } from './song';
import type { TierChoice } from './tiers';
import { CancelledError, runStage, type StageCallbacks } from './workers';
import type { AlignResult, SeparateResult } from '../workers/protocol';

/**
 * Stage error when the device is offline and the stage's model is not on it yet: saved as the
 * stage's error, and shown translated (the stage never starts working).
 */
export const OFFLINE_DOWNLOAD_NEEDED = 'offline-download-needed';

async function ensureModelReachable(modelId: string): Promise<void> {
  if (typeof navigator === 'undefined' || navigator.onLine) return;
  if ((await missingBytes([modelById(modelId)])) > 0) throw new Error(OFFLINE_DOWNLOAD_NEEDED);
}

/** The aligner for lyrics in this language (its pack), or the tier's default. */
export function alignerFor(language: string, tier: TierChoice): string {
  return isSongLanguage(language) ? LANGUAGES[language].aligner : tier.aligner;
}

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

  /**
   * Runs the song's pending stages until none is left. Resolves with the final record. If it is
   * already running, the running job picks up new work by itself (it re-reads the song).
   */
  async process(songId: string, tier: TierChoice, onLog?: (text: string) => void): Promise<Song | undefined> {
    if (this.jobs.has(songId)) return undefined;
    const abort = new AbortController();
    this.jobs.set(songId, { abort, state: { songId, stage: 'separate', phase: 'prepare', fraction: 0, startedAt: performance.now() } });
    this.emit();
    try {
      for (let guard = 0; guard < 8; guard++) {
        const song = await getSong(songId);
        if (!song) throw new Error('Song not found');
        const stage = pendingStages(song)[0];
        if (!stage) return song;
        this.jobs.get(songId)!.state = { songId, stage, phase: 'prepare', fraction: 0, startedAt: performance.now() };
        this.emit();
        if (stage === 'separate') await this.separate(song, tier, abort.signal, onLog);
        else await this.align(song, tier, abort.signal, onLog);
      }
      return await getSong(songId);
    } finally {
      this.jobs.delete(songId);
      this.emit();
    }
  }

  private callbacks(songId: string, stage: StageName, onLog?: (text: string) => void): StageCallbacks {
    return {
      onProgress: (phase, done, total, detail) => {
        const state = this.jobs.get(songId)?.state;
        const fraction = total > 0 ? done / total : 0;
        const patch: Partial<JobState> = { phase, fraction, detail };
        if (phase === 'download') Object.assign(patch, { bytesDone: done, bytesTotal: total });
        if (phase === 'run' && state?.runStartedAt === undefined) Object.assign(patch, { runStartedAt: performance.now(), runStartFraction: fraction });
        this.update(songId, patch);
      },
      onLog: (level, text) => onLog?.(`[${stage}:${level}] ${text}`),
    };
  }

  /** Runs one stage with the bookkeeping every stage needs: running → done, failed or cancelled. */
  private async stage(song: Song, stage: StageName, info: { modelId?: string; backend?: string }, work: () => Promise<(latest: Song) => Song>): Promise<void> {
    await mutateSong(song.id, (s) => stageStarted(s, stage, info));
    try {
      const apply = await work();
      await mutateSong(song.id, (latest) => apply(latest));
    } catch (error) {
      const cancelled = error instanceof CancelledError;
      await mutateSong(song.id, (s) => stageFailed(s, stage, cancelled ? 'cancelled' : (error as Error).message, cancelled)).catch(() => undefined);
      throw error;
    }
  }

  private separate(song: Song, tier: TierChoice, signal: AbortSignal, onLog?: (text: string) => void): Promise<void> {
    const modelId = tier.separation;
    if (!modelId) return Promise.reject(new Error('This device tier has no separation model'));
    const t0 = performance.now();
    return this.stage(song, 'separate', { modelId, backend: tier.backend }, async () => {
      await ensureModelReachable(modelId);
      const original = await songFile(song.id, 'original');
      if (!original) throw new Error('The original file is missing from storage');
      const pcm = await decodeFile(original, 44100);
      if (signal.aborted) throw new CancelledError();
      const { result } = await runStage<SeparateResult>(
        { type: 'separate', modelId, backend: tier.backend, threads: 0, optLevel: 'auto', left: pcm.left, right: pcm.right },
        [pcm.left.buffer, pcm.right.buffer],
        this.callbacks(song.id, 'separate', onLog),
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
      const ms = performance.now() - t0;
      return (latest) =>
        stageFinished(
          {
            ...latest,
            files: {
              ...latest.files,
              instrumental: { name: 'instrumental', bytes: instrumental.blob.size, codec: instrumental.codec },
              vocals: { name: 'vocals', bytes: vocals.blob.size, codec: vocals.codec },
            },
          },
          'separate',
          ms,
        );
    });
  }

  /** Mono 16 kHz audio for the aligner: the vocal stem, or the original in lyrics-only mode. Also what the lyrics check transcribes. */
  async alignerAudio(song: Song): Promise<Float32Array> {
    if (song.mode === 'karaoke') {
      const vocals = await songFile(song.id, 'vocals');
      if (!vocals) throw new Error('The vocal stem is missing from storage');
      const stem = await decodeStem(vocals);
      return resample(downmixToMono(stem.channels[0], stem.channels[1] ?? stem.channels[0]), stem.sampleRate, 16000);
    }
    const original = await songFile(song.id, 'original');
    if (!original) throw new Error('The original file is missing from storage');
    const pcm = await decodeFile(original, 44100);
    return resample(downmixToMono(pcm.left, pcm.right), pcm.sampleRate, 16000);
  }

  private align(song: Song, tier: TierChoice, signal: AbortSignal, onLog?: (text: string) => void): Promise<void> {
    const lyrics = song.lyrics!;
    const t0 = performance.now();
    const modelId = alignerFor(lyrics.language, tier);
    return this.stage(song, 'align', { modelId, backend: tier.backend }, async () => {
      await ensureModelReachable(modelId);
      const { lines } = cleanLyrics(lyrics.text);
      if (lines.length === 0) throw new Error('The lyrics have no lines to sing');
      const audio = await this.alignerAudio(song);
      if (signal.aborted) throw new CancelledError();
      const { result } = await runStage<AlignResult>(
        {
          type: 'align',
          modelId,
          backend: tier.backend,
          threads: 0,
          optLevel: 'auto',
          audio,
          lyrics: lines.map((l) => l.text).join('\n'),
          language: lyrics.language,
          // Attention memory grows with the square of the window: keep phones at 15 s.
          windowSeconds: tier.mobile ? 15 : 20,
        },
        [audio.buffer],
        this.callbacks(song.id, 'align', onLog),
        signal,
      );
      this.update(song.id, { phase: 'save', fraction: 0 });
      // Lines the user timed by hand keep their timing if their text did not change.
      const previousBlob = await songFile(song.id, 'timing-previous');
      const previous = previousBlob ? (JSON.parse(await previousBlob.text()) as TimingDoc) : undefined;
      const doc = mergeEditedLines(timingFromAlignment(lines, result.words, lyrics.language, modelId), previous);
      const blob = new Blob([JSON.stringify(doc)], { type: 'application/json' });
      await putSongFile(song.id, 'timing', blob);
      const ms = performance.now() - t0;
      return (latest) => {
        // Lyrics changed while aligning: drop this result; the loop aligns the new lyrics.
        if (latest.lyrics?.updatedAt !== lyrics.updatedAt) {
          const stages = { ...latest.stages };
          delete stages.align;
          const next = { ...latest, stages };
          return { ...next, status: songStatus(next) };
        }
        return stageFinished({ ...latest, files: { ...latest.files, timing: { name: 'timing', bytes: blob.size } } }, 'align', ms);
      };
    });
  }
}

export const processor = new Processor();

/** Seconds left, from the rate of 'run' progress (model loading is excluded). */
export function secondsLeft(state: Pick<JobState, 'phase' | 'fraction' | 'runStartedAt' | 'runStartFraction'>, now = performance.now()): number | undefined {
  if (state.phase !== 'run' || state.runStartedAt === undefined || state.runStartFraction === undefined) return undefined;
  const progressed = state.fraction - state.runStartFraction;
  if (progressed <= 0 || state.fraction >= 1) return undefined;
  const rate = progressed / ((now - state.runStartedAt) / 1000);
  return (1 - state.fraction) / rate;
}
