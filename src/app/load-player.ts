/** Builds the player for a song: instrumental + guide vocal, or the original in lyrics-only mode. */

import { songFile } from '../core/library';
import type { Song } from '../core/song';
import { decodeStem } from '../core/stem-codec';
import { StemPlayer } from '../player/stem-player';

export async function loadPlayer(song: Song): Promise<StemPlayer> {
  if (song.mode === 'lyrics-only') {
    const original = await songFile(song.id, 'original');
    if (!original) throw new Error('original file missing');
    return new StemPlayer(await StemPlayer.decodeFile(original));
  }
  const [instrumental, vocals] = await Promise.all([songFile(song.id, 'instrumental'), songFile(song.id, 'vocals')]);
  if (!instrumental || !vocals) throw new Error('stems missing');
  const [a, b] = await Promise.all([decodeStem(instrumental), decodeStem(vocals)]);
  return new StemPlayer(a, b);
}
