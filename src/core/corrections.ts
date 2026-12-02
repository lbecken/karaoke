/**
 * The user's lyrics-check decisions (Resolution records, src/check/resolutions.ts), in their own
 * IndexedDB database so the song library's schema (`canta`, db.ts) never has to change for them.
 * One store keyed by id, with a songId index. Records hold words, times and numbers, no audio,
 * and are kept when a song is deleted: they train the conflict classifier and can be exported.
 */

import type { Resolution } from '../check/resolutions';

const DB_NAME = 'canta-corrections';
const DB_VERSION = 1;
const STORE = 'resolutions';

let opening: Promise<IDBDatabase> | undefined;

function open(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' }).createIndex('songId', 'songId');
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Could not open the corrections database'));
    request.onblocked = () => reject(new Error('The corrections database is open in another tab with an older version'));
  }).catch((error: unknown) => {
    opening = undefined;
    throw error;
  });
  return opening;
}

function done<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function finished(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('Storage transaction aborted (is the device full?)'));
  });
}

/** Stores several records in one transaction. */
export async function putResolutions(records: readonly Resolution[]): Promise<void> {
  if (!records.length) return;
  const db = await open();
  const tx = db.transaction(STORE, 'readwrite');
  for (const r of records) tx.objectStore(STORE).put(r);
  await finished(tx);
}

export async function allResolutions(): Promise<Resolution[]> {
  const db = await open();
  const all = (await done(db.transaction(STORE).objectStore(STORE).getAll())) as Resolution[];
  return all.sort((a, b) => a.createdAt - b.createdAt);
}

export async function songResolutions(songId: string): Promise<Resolution[]> {
  const db = await open();
  const rows = (await done(db.transaction(STORE).objectStore(STORE).index('songId').getAll(IDBKeyRange.only(songId)))) as Resolution[];
  return rows.sort((a, b) => a.createdAt - b.createdAt);
}

export async function countResolutions(): Promise<number> {
  const db = await open();
  return done(db.transaction(STORE).objectStore(STORE).count());
}

export async function clearResolutions(): Promise<void> {
  const db = await open();
  const tx = db.transaction(STORE, 'readwrite');
  tx.objectStore(STORE).clear();
  await finished(tx);
}
