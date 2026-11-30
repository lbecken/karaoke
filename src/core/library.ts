/** High-level access to the on-device song library. */

import { allRecords, deleteFile, deleteSongData, getFile, getRecord, putFile, putRecord, updateRecord } from './db';
import { recoverInterrupted, songStatus, withLyrics, type Song, type SongLyrics } from './song';
import type { TierChoice } from './tiers';

export async function addSong(file: File, meta: { title: string; artist: string; album?: string; durationS: number }, tier: TierChoice): Promise<Song> {
  const id = crypto.randomUUID();
  // The original is kept: processing can resume after a reload, and lyrics-only mode plays it.
  await putFile(id, 'original', file);
  const now = Date.now();
  const song: Song = {
    id,
    title: meta.title,
    artist: meta.artist,
    album: meta.album,
    durationS: meta.durationS,
    fileName: file.name,
    createdAt: now,
    updatedAt: now,
    mode: tier.mode,
    tier: tier.tier,
    status: 'processing',
    stages: {},
    files: { original: { name: 'original', bytes: file.size, codec: 'original', type: file.type } },
  };
  song.status = songStatus(song);
  await putRecord('songs', song);
  return song;
}

export const getSong = (id: string) => getRecord<Song>('songs', id);

/** Atomic update of a song record (see updateRecord). Throws if the song was deleted. */
export async function mutateSong(id: string, fn: (song: Song) => Song): Promise<Song> {
  const next = await updateRecord<Song>('songs', id, (song) => (song ? fn(song) : undefined));
  if (!next) throw new Error('The song was deleted');
  return next;
}

/** Sets (or clears) a song's lyrics; alignment will run again, separation is kept. */
export async function setSongLyrics(id: string, lyrics: SongLyrics | undefined): Promise<Song> {
  const song = await mutateSong(id, (s) => withLyrics(s, lyrics));
  await deleteFile(id, 'timing');
  return song;
}
export const saveSong = (song: Song) => putRecord('songs', song);
export const songFile = (id: string, name: string) => getFile(id, name);
export const deleteSong = (id: string) => deleteSongData(id);

export async function listSongs(): Promise<Song[]> {
  const songs = await allRecords<Song>('songs');
  return songs.sort((a, b) => b.createdAt - a.createdAt);
}

/**
 * Call once at start-up, before any processing starts in this tab: stages still marked running
 * were cut off by a reload or a crash.
 */
export async function recoverAfterStartup(): Promise<number> {
  let count = 0;
  for (const song of await allRecords<Song>('songs')) {
    const recovered = recoverInterrupted(song);
    if (recovered !== song) {
      await putRecord('songs', recovered);
      count++;
    }
  }
  return count;
}

export function songBytes(song: Song): number {
  return Object.values(song.files).reduce((sum, f) => sum + (f?.bytes ?? 0), 0);
}

export async function storageUse(): Promise<{ usage?: number; quota?: number; persisted?: boolean }> {
  try {
    const [estimate, persisted] = await Promise.all([navigator.storage?.estimate?.(), navigator.storage?.persisted?.()]);
    return { usage: estimate?.usage, quota: estimate?.quota, persisted };
  } catch {
    return {};
  }
}
