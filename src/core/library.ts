/** High-level access to the on-device song library. */

import { allRecords, deleteSongData, getFile, getRecord, putFile, putRecord } from './db';
import { recoverInterrupted, songStatus, type Song } from './song';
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
