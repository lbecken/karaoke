/** Actions shared by several screens. */

import { putFile } from '../core/db';
import { getSong, mutateSong, setSongLyrics } from '../core/library';
import { processor } from '../core/processor';
import { isPlayable, stageFinished, toLyricsOnly, type SongLyrics } from '../core/song';
import type { TierChoice } from '../core/tiers';
import { cleanLyrics } from '../lyrics/clean';
import { timingFromLrc } from '../lyrics/timing';

/** Starts processing without waiting; the outcome is saved on the song record. */
export function startProcessing(songId: string, tier: TierChoice): void {
  void processor.process(songId, tier, (text) => console.info(text)).catch((error) => console.warn('Processing stopped:', error));
}

export async function switchToLyricsOnly(songId: string): Promise<void> {
  await mutateSong(songId, toLyricsOnly);
}

/**
 * Saves lyrics and (re)starts alignment. If the song is still being separated, the running job
 * aligns the lyrics when separation ends.
 */
export async function saveLyrics(songId: string, lyrics: SongLyrics | undefined, tier: TierChoice): Promise<void> {
  const song = await setSongLyrics(songId, lyrics);
  if (lyrics && (isPlayable(song) || processor.isRunning(songId))) startProcessing(songId, tier);
}

/** Uses the line times of synced (LRC) lyrics instead of alignment. */
export async function useLrcTiming(songId: string): Promise<void> {
  const song = await getSong(songId);
  if (!song?.lyrics) return;
  const { lines } = cleanLyrics(song.lyrics.text);
  const doc = timingFromLrc(lines, song.lyrics.language, song.durationS);
  const blob = new Blob([JSON.stringify(doc)], { type: 'application/json' });
  await putFile(songId, 'timing', blob);
  await mutateSong(songId, (s) =>
    stageFinished({ ...s, files: { ...s.files, timing: { name: 'timing', bytes: blob.size } }, stages: { ...s.stages, align: { status: 'running', attempts: 0, modelId: 'lrc' } } }, 'align', 0),
  );
}
