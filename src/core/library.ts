/** High-level access to the on-device song library. */

import { allRecords, deleteFile, deleteSongData, getFile, getRecord, putFile, putRecord, updateRecord } from './db';
import type { TimingDoc } from '../lyrics/timing';
import { recoverInterrupted, songStatus, stageFinished, withLyrics, type Song, type SongLyrics } from './song';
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
  // Keep the old timing aside: re-alignment restores the lines the user timed by hand from it.
  const previous = await getFile(id, 'timing');
  if (previous) await putFile(id, 'timing-previous', previous);
  const song = await mutateSong(id, (s) => withLyrics(s, lyrics));
  await deleteFile(id, 'timing');
  if (!lyrics) await deleteFile(id, 'timing-previous');
  return song;
}

/** Saves an edited timing document (editor) and lets the player reload it. */
export async function saveTiming(id: string, doc: TimingDoc): Promise<Song> {
  const blob = new Blob([JSON.stringify(doc)], { type: 'application/json' });
  await putFile(id, 'timing', blob);
  return mutateSong(id, (s) => ({ ...s, updatedAt: Date.now(), files: { ...s.files, timing: { name: 'timing', bytes: blob.size } } }));
}

/**
 * New lyrics together with their own timing (an LRC file's word tags chosen by the user): no
 * alignment runs. One record update, so a running job never sees the lyrics without timing.
 */
export async function setSongLyricsWithTiming(id: string, lyrics: SongLyrics, doc: TimingDoc, modelId: string): Promise<Song> {
  const blob = new Blob([JSON.stringify(doc)], { type: 'application/json' });
  await putFile(id, 'timing', blob);
  await deleteFile(id, 'timing-previous');
  return mutateSong(id, (s) => {
    const next = withLyrics(s, lyrics);
    return stageFinished({ ...next, files: { ...next.files, timing: { name: 'timing', bytes: blob.size } }, stages: { ...next.stages, align: { status: 'running', attempts: 0, modelId } } }, 'align', 0);
  });
}

export async function loadTiming(id: string): Promise<TimingDoc | undefined> {
  const blob = await getFile(id, 'timing');
  return blob ? (JSON.parse(await blob.text()) as TimingDoc) : undefined;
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
