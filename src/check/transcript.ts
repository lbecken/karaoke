/**
 * The stored transcript of a song (the `transcript` file next to `timing`) and the pure steps of a
 * lyrics check built on it. The transcript depends only on the audio, so new lyrics or a new
 * alignment never invalidate it: conflicts are recomputed from it and the current timing.
 *
 * Order (see the headers of the other files in this folder): derep → diffWords → findConflicts →
 * pendingConflicts → rank + summarizeCheck.
 */

import { LANGUAGES, type SongLanguage } from '../languages';
import type { TimingDoc } from '../lyrics/timing';
import type { Backend } from '../models';
import type { TranscribeResult, TranscribedWord } from '../workers/protocol';
import { rank, PRIOR, type CalibrationModel, type Scored } from './calibrate';
import { findConflicts, summarizeCheck, type CheckSummary, type Conflict } from './conflicts';
import { derep } from './derep';
import { diffWords, lyricTokens } from './diff';
import { pendingConflicts, type SettledRef } from './resolutions';

/** Whisper language code, from the song language's pack ('pt-BR' → 'pt'). */
export type WhisperLanguage = string;

export interface Transcript {
  version: 1;
  /** models.json id. */
  modelId: string;
  backend: Backend;
  /** The song language the transcriber was told, and the Whisper code it was given. */
  language: SongLanguage;
  whisperLanguage: WhisperLanguage;
  /** Which audio was transcribed: the vocal stem (karaoke songs) or the original (lyrics-only). */
  audio: 'vocals' | 'original';
  /** Heard words with times in seconds, after the repetition-loop filter. */
  words: TranscribedWord[];
  /** Words before the loop filter. */
  rawWords: number;
  /** The voiced chunks the transcriber was given, seconds. */
  chunks: Array<{ start: number; end: number }>;
  /** ms since epoch. */
  createdAt: number;
}

/** Song language → Whisper's language code ('pt-BR' → 'pt'). */
export function whisperLanguage(language: SongLanguage): WhisperLanguage {
  return LANGUAGES[language].whisper;
}

/** The record stored for a finished transcription: loop-filtered words plus where they came from. */
export function makeTranscript(
  result: Pick<TranscribeResult, 'words' | 'chunks'>,
  info: { modelId: string; backend: Backend; language: SongLanguage; audio: Transcript['audio']; createdAt: number },
): Transcript {
  return {
    version: 1,
    modelId: info.modelId,
    backend: info.backend,
    language: info.language,
    whisperLanguage: whisperLanguage(info.language),
    audio: info.audio,
    words: derep(result.words),
    rawWords: result.words.length,
    chunks: result.chunks.map((c) => ({ start: c.start, end: c.end })),
    createdAt: info.createdAt,
  };
}

/**
 * A lyrics draft from a transcript: one line per transcribed chunk, words in order, empty chunks
 * left out. Words are assigned to the chunk their start falls in.
 */
export function draftLyrics(transcript: Pick<Transcript, 'words' | 'chunks'>): string {
  const lines: string[][] = transcript.chunks.map(() => []);
  const extra: string[] = [];
  for (const w of transcript.words) {
    const text = w.text.trim();
    if (!text) continue;
    let k = transcript.chunks.findIndex((c) => w.start >= c.start - 0.05 && w.start < c.end + 0.05);
    if (k < 0) k = transcript.chunks.length ? nearestChunk(transcript.chunks, w.start) : -1;
    (k >= 0 ? lines[k] : extra).push(text);
  }
  if (extra.length) lines.push(extra);
  return lines
    .filter((l) => l.length)
    .map((l) => l.join(' '))
    .join('\n');
}

function nearestChunk(chunks: ReadonlyArray<{ start: number; end: number }>, t: number): number {
  let best = 0;
  let bestDist = Infinity;
  chunks.forEach((c, i) => {
    const d = t < c.start ? c.start - t : t > c.end ? t - c.end : 0;
    if (d < bestDist) {
      bestDist = d;
      best = i;
    }
  });
  return best;
}

export interface CheckResult {
  summary: CheckSummary;
  /** Pending conflicts worth a look, in time order. */
  review: Scored<Conflict>[];
  /** Pending minor conflicts (vocables, or probably mis-heard), in time order. */
  minor: Scored<Conflict>[];
  /** Conflicts hidden because the user already decided on them. */
  settled: number;
}

/** Runs the whole comparison for one song: timing (aligned lyrics) against the stored transcript. */
export function checkLyrics(doc: TimingDoc, transcript: Pick<Transcript, 'words'>, resolutions: readonly SettledRef[], model: CalibrationModel = PRIOR): CheckResult {
  const diff = diffWords(lyricTokens(doc), transcript.words, doc.language);
  const conflicts = findConflicts(diff);
  const pending = pendingConflicts(conflicts, resolutions, { language: doc.language });
  const ranked = rank(pending, model);
  return { summary: summarizeCheck(diff, conflicts), review: ranked.review, minor: ranked.minor, settled: conflicts.length - pending.length };
}
