/**
 * The song library in IndexedDB: one store of song records and one of files (Blobs), keyed
 * "<songId>/<name>". IndexedDB with Blobs works in every target browser, including Safari; OPFS
 * write support differs between them (DECISIONS.md D18).
 */

const DB_NAME = 'canta';
const DB_VERSION = 1;

let opening: Promise<IDBDatabase> | undefined;

function open(): Promise<IDBDatabase> {
  opening ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('songs')) db.createObjectStore('songs', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('files')) {
        const files = db.createObjectStore('files', { keyPath: 'key' });
        files.createIndex('songId', 'songId');
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Could not open the song library'));
    request.onblocked = () => reject(new Error('The song library is open in another tab with an older version'));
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

export async function getRecord<T>(store: 'songs', key: string): Promise<T | undefined> {
  const db = await open();
  return done(db.transaction(store).objectStore(store).get(key)) as Promise<T | undefined>;
}

export async function allRecords<T>(store: 'songs'): Promise<T[]> {
  const db = await open();
  return done(db.transaction(store).objectStore(store).getAll()) as Promise<T[]>;
}

export async function putRecord<T>(store: 'songs', value: T): Promise<void> {
  const db = await open();
  const tx = db.transaction(store, 'readwrite');
  tx.objectStore(store).put(value);
  await finished(tx);
}

/**
 * Read-modify-write in one transaction, so concurrent updates (processing in the background while
 * the user edits lyrics) never overwrite each other. `fn` must be synchronous.
 */
export async function updateRecord<T>(store: 'songs', key: string, fn: (value: T | undefined) => T | undefined): Promise<T | undefined> {
  const db = await open();
  const tx = db.transaction(store, 'readwrite');
  const os = tx.objectStore(store);
  const current = (await done(os.get(key))) as T | undefined;
  const next = fn(current);
  if (next !== undefined) os.put(next);
  await finished(tx);
  return next;
}

interface FileRow {
  key: string;
  songId: string;
  name: string;
  blob: Blob;
}

export async function putFile(songId: string, name: string, blob: Blob): Promise<void> {
  const db = await open();
  const tx = db.transaction('files', 'readwrite');
  tx.objectStore('files').put({ key: `${songId}/${name}`, songId, name, blob } satisfies FileRow);
  await finished(tx);
}

export async function getFile(songId: string, name: string): Promise<Blob | undefined> {
  const db = await open();
  const row = (await done(db.transaction('files').objectStore('files').get(`${songId}/${name}`))) as FileRow | undefined;
  return row?.blob;
}

export async function deleteFile(songId: string, name: string): Promise<void> {
  const db = await open();
  const tx = db.transaction('files', 'readwrite');
  tx.objectStore('files').delete(`${songId}/${name}`);
  await finished(tx);
}

/** Deletes a song record and all its files in one transaction. */
export async function deleteSongData(songId: string): Promise<void> {
  const db = await open();
  const tx = db.transaction(['songs', 'files'], 'readwrite');
  tx.objectStore('songs').delete(songId);
  const index = tx.objectStore('files').index('songId');
  const keys = await done(index.getAllKeys(IDBKeyRange.only(songId)));
  for (const key of keys) tx.objectStore('files').delete(key);
  await finished(tx);
}
