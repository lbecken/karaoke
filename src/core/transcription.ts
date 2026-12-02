/**
 * The optional lyrics-check transcription job (docs/LYRICS-CHECK.md). Started only by the user,
 * never by the processing pipeline (`pendingStages` does not know it), and its outcome is kept in
 * `Song.transcription`, which does not affect whether a song is ready, playable or failed.
 *
 * It reuses the processor's machinery: the same job state and progress phases, `runStage` (one
 * fresh worker, terminated afterwards, D5) and cancellation through an AbortSignal. A run cut off
 * by a page kill is marked interrupted at the next start (recoverInterrupted) and never retried
 * automatically (D22).
 *
 * One transcription at a time across the app: two Whisper models at once would not fit a phone.
 */

import { makeTranscript, whisperLanguage, type Transcript } from '../check/transcript';
import type { SongLanguage } from '../languages';
import { deleteFile, putFile } from './db';
import { mutateSong, songFile } from './library';
import { processor, type JobState } from './processor';
import type { Song } from './song';
import type { TranscriberChoice } from './transcriber';
import { CancelledError, runStage } from './workers';
import type { TranscribeResult } from '../workers/protocol';

export type TranscriptionJob = Omit<JobState, 'stage'> & { stage: 'transcribe' };

/** Why a song cannot be transcribed now, or undefined when it can. */
export type TranscribeBlock = 'needs-vocals' | 'busy' | 'running';

export function transcribeBlock(song: Song): TranscribeBlock | undefined {
  if (transcriptions.isBusy()) return 'running';
  if (processor.getSnapshot().size > 0) return 'busy';
  if (song.mode === 'karaoke' && song.stages.separate?.status !== 'done') return 'needs-vocals';
  return undefined;
}

class Transcriptions {
  private jobs = new Map<string, { state: TranscriptionJob; abort: AbortController }>();
  private listeners = new Set<() => void>();
  private snapshot: ReadonlyMap<string, TranscriptionJob> = new Map();

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): ReadonlyMap<string, TranscriptionJob> => this.snapshot;

  isBusy(): boolean {
    return this.jobs.size > 0;
  }

  cancel(songId: string): void {
    this.jobs.get(songId)?.abort.abort();
  }

  private emit(): void {
    this.snapshot = new Map([...this.jobs].map(([id, job]) => [id, job.state]));
    for (const l of this.listeners) l();
  }

  private update(songId: string, patch: Partial<TranscriptionJob>): void {
    const job = this.jobs.get(songId);
    if (!job) return;
    job.state = { ...job.state, ...patch };
    this.emit();
  }

  /**
   * Transcribes what the aligner hears and stores the loop-filtered transcript as the song's
   * `transcript` file. `language` is the song language (the lyrics', or the one chosen for a draft).
   */
  async run(songId: string, choice: Pick<TranscriberChoice, 'modelId' | 'backend'>, language: SongLanguage, onLog?: (text: string) => void): Promise<Transcript> {
    if (this.jobs.size) throw new Error('A transcription is already running');
    const abort = new AbortController();
    const signal = abort.signal;
    this.jobs.set(songId, { abort, state: { songId, stage: 'transcribe', phase: 'prepare', fraction: 0, startedAt: performance.now() } });
    this.emit();
    const t0 = performance.now();
    try {
      const song = await mutateSong(songId, (s) => ({
        ...s,
        transcription: { status: 'running', startedAt: Date.now(), attempts: (s.transcription?.attempts ?? 0) + 1, modelId: choice.modelId, backend: choice.backend },
      }));
      try {
        const audio = await processor.alignerAudio(song);
        if (signal.aborted) throw new CancelledError();
        const { result } = await runStage<TranscribeResult>(
          { type: 'transcribe', modelId: choice.modelId, backend: choice.backend, threads: 0, optLevel: 'auto', language: whisperLanguage(language), audio },
          // Transferred: the page does not keep the decoded song while the worker runs.
          [audio.buffer],
          {
            onProgress: (phase, done, total, detail) => {
              const state = this.jobs.get(songId)?.state;
              const patch: Partial<TranscriptionJob> = { phase, fraction: total > 0 ? done / total : 0, detail };
              if (phase === 'download') Object.assign(patch, { bytesDone: done, bytesTotal: total });
              if (phase === 'run' && state?.runStartedAt === undefined) Object.assign(patch, { runStartedAt: performance.now(), runStartFraction: patch.fraction });
              this.update(songId, patch);
            },
            onLog: (level, text) => onLog?.(`[transcribe:${level}] ${text}`),
          },
          signal,
        );
        this.update(songId, { phase: 'save', fraction: 0, detail: undefined });
        const transcript = makeTranscript(result, { modelId: choice.modelId, backend: choice.backend, language, audio: song.mode === 'karaoke' ? 'vocals' : 'original', createdAt: Date.now() });
        const blob = new Blob([JSON.stringify(transcript)], { type: 'application/json' });
        await putFile(songId, 'transcript', blob);
        const ms = performance.now() - t0;
        await mutateSong(songId, (s) => ({
          ...s,
          files: { ...s.files, transcript: { name: 'transcript', bytes: blob.size } },
          transcription: { ...s.transcription!, status: 'done', finishedAt: Date.now(), ms, attempts: 0, error: undefined },
        }));
        return transcript;
      } catch (error) {
        const cancelled = error instanceof CancelledError;
        await mutateSong(songId, (s) => ({
          ...s,
          transcription: { ...(s.transcription ?? { attempts: 0 }), status: cancelled ? 'cancelled' : 'failed', finishedAt: Date.now(), error: cancelled ? 'cancelled' : (error as Error).message },
        })).catch(() => undefined);
        throw error;
      }
    } finally {
      this.jobs.delete(songId);
      this.emit();
    }
  }
}

export const transcriptions = new Transcriptions();

export async function readTranscript(songId: string): Promise<Transcript | undefined> {
  const blob = await songFile(songId, 'transcript');
  if (!blob) return undefined;
  try {
    const t = JSON.parse(await blob.text()) as Transcript;
    return t.version === 1 && Array.isArray(t.words) ? t : undefined;
  } catch {
    return undefined;
  }
}

/** Deletes the stored transcript (and the record of the last run). */
export async function deleteTranscript(songId: string): Promise<void> {
  await deleteFile(songId, 'transcript');
  await mutateSong(songId, (s) => {
    const files = { ...s.files };
    delete files.transcript;
    const next: Song = { ...s, files };
    delete next.transcription;
    return next;
  });
}
