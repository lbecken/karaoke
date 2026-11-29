/** Actions shared by several screens. */

import { getSong, saveSong } from '../core/library';
import { processor } from '../core/processor';
import { toLyricsOnly } from '../core/song';
import type { TierChoice } from '../core/tiers';

/** Starts processing without waiting; the outcome is saved on the song record. */
export function startProcessing(songId: string, tier: TierChoice): void {
  void processor.process(songId, tier, (text) => console.info(text)).catch((error) => console.warn('Processing stopped:', error));
}

export async function switchToLyricsOnly(songId: string): Promise<void> {
  const song = await getSong(songId);
  if (song) await saveSong(toLyricsOnly(song));
}
