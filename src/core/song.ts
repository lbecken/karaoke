/** The song record kept in the library, and the pure state transitions of its processing. */

import type { SongLanguage } from '../languages';
import type { Mode, TierId } from './tiers';
import type { StemCodec } from './stem-codec';

export type StageName = 'separate' | 'align';

export interface SongLyrics {
  /** As given: plain text or LRC. */
  text: string;
  source: 'lrclib' | 'manual';
  lrclibId?: number;
  language: SongLanguage;
  synced: boolean;
  updatedAt: number;
}
export type StageStatus = 'pending' | 'running' | 'done' | 'failed' | 'cancelled' | 'interrupted';

export interface StageState {
  status: StageStatus;
  startedAt?: number;
  finishedAt?: number;
  modelId?: string;
  backend?: string;
  ms?: number;
  error?: string;
  /** Times this stage started without finishing (crash, reload). Never retried automatically. */
  attempts: number;
}

export interface StoredFile {
  name: string;
  bytes: number;
  codec?: StemCodec | 'original';
  type?: string;
}

export type SongStatus = 'processing' | 'ready' | 'failed' | 'interrupted' | 'cancelled';

export interface Song {
  id: string;
  title: string;
  artist: string;
  album?: string;
  durationS: number;
  fileName: string;
  createdAt: number;
  updatedAt: number;
  mode: Mode;
  tier: TierId;
  status: SongStatus;
  stages: Partial<Record<StageName, StageState>>;
  files: { original?: StoredFile; instrumental?: StoredFile; vocals?: StoredFile; timing?: StoredFile; transcript?: StoredFile };
  lyrics?: SongLyrics;
  /**
   * The optional lyrics-check transcription (docs/LYRICS-CHECK.md). Kept out of `stages`: it is
   * started only by the user and never affects whether a song is ready, playable or failed.
   */
  transcription?: StageState;
}

/**
 * Stages a song still needs, in order. Karaoke songs are separated first; songs with lyrics are
 * then aligned (against the vocal stem, or the original in lyrics-only mode).
 */
export function pendingStages(song: Song): StageName[] {
  const needed: StageName[] = song.mode === 'karaoke' ? ['separate'] : [];
  if (song.lyrics) needed.push('align');
  return needed.filter((s) => song.stages[s]?.status !== 'done');
}

/** Can be played: lyrics-only songs always, karaoke songs once their stems exist. */
export function isPlayable(song: Song): boolean {
  return song.mode === 'lyrics-only' || song.stages.separate?.status === 'done';
}

export function songStatus(song: Song): SongStatus {
  const states = Object.values(song.stages);
  if (states.some((s) => s?.status === 'running')) return 'processing';
  if (states.some((s) => s?.status === 'interrupted')) return 'interrupted';
  if (states.some((s) => s?.status === 'failed')) return 'failed';
  if (states.some((s) => s?.status === 'cancelled')) return 'cancelled';
  return pendingStages(song).length === 0 ? 'ready' : 'processing';
}

function withStage(song: Song, stage: StageName, patch: Partial<StageState>, now: number): Song {
  const previous = song.stages[stage] ?? { status: 'pending', attempts: 0 };
  const next: Song = { ...song, updatedAt: now, stages: { ...song.stages, [stage]: { ...previous, ...patch } } };
  next.status = songStatus(next);
  return next;
}

export function stageStarted(song: Song, stage: StageName, info: { modelId?: string; backend?: string }, now = Date.now()): Song {
  const attempts = (song.stages[stage]?.attempts ?? 0) + 1;
  return withStage(song, stage, { status: 'running', startedAt: now, finishedAt: undefined, error: undefined, attempts, ...info }, now);
}

export function stageFinished(song: Song, stage: StageName, ms: number, now = Date.now()): Song {
  return withStage(song, stage, { status: 'done', finishedAt: now, ms, attempts: 0 }, now);
}

export function stageFailed(song: Song, stage: StageName, error: string, cancelled = false, now = Date.now()): Song {
  return withStage(song, stage, { status: cancelled ? 'cancelled' : 'failed', finishedAt: now, error }, now);
}

/**
 * On app start nothing is running, so any stage still marked "running" was cut off: the page
 * was closed, reloaded or killed (often out of memory on phones).
 */
export function recoverInterrupted(song: Song, now = Date.now()): Song {
  let next = song;
  for (const [stage, state] of Object.entries(song.stages) as Array<[StageName, StageState]>) {
    if (state.status === 'running') next = withStage(next, stage, { status: 'interrupted', finishedAt: now }, now);
  }
  if (next.transcription?.status === 'running') next = { ...next, transcription: { ...next.transcription, status: 'interrupted', finishedAt: now } };
  return next;
}

/** Switches a song to lyrics-only mode: keeps the original and the lyrics, re-aligns later. */
export function toLyricsOnly(song: Song, now = Date.now()): Song {
  const next: Song = { ...song, mode: 'lyrics-only', tier: 'lyrics-only', updatedAt: now, stages: {} };
  delete next.files.timing;
  next.status = songStatus(next);
  return next;
}

/** New lyrics: alignment has to run again (separation is kept). */
export function withLyrics(song: Song, lyrics: SongLyrics | undefined, now = Date.now()): Song {
  const stages = { ...song.stages };
  delete stages.align;
  const files = { ...song.files };
  delete files.timing;
  const next: Song = { ...song, lyrics, stages, files, updatedAt: now };
  next.status = songStatus(next);
  return next;
}
