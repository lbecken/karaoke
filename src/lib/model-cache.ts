/**
 * Downloads model files with progress, verifies them, and caches them persistently with
 * the Cache API (available in windows and workers). URLs carry a pinned revision, so a
 * cached entry never goes stale; a new revision is a new URL.
 */

export interface ModelFileRef {
  url: string;
  bytes?: number;
  sha256?: string;
}

export interface FetchedFile {
  data: Uint8Array;
  fromCache: boolean;
  downloadMs: number;
  verifyMs: number;
}

const CACHE_NAME = 'canta-models-v1';

export type ProgressFn = (loaded: number, total: number) => void;

async function openCache(name = CACHE_NAME): Promise<Cache | undefined> {
  try {
    return await caches.open(name);
  } catch {
    return undefined; // e.g. private browsing; download every time
  }
}

export async function isCached(url: string): Promise<boolean> {
  const cache = await openCache();
  return !!(await cache?.match(url));
}

export async function fetchModelFile(file: ModelFileRef, onProgress?: ProgressFn, signal?: AbortSignal): Promise<FetchedFile> {
  const started = performance.now();
  const cache = await openCache();
  const cached = await cache?.match(file.url);
  if (cached) {
    const data = new Uint8Array(await cached.arrayBuffer());
    onProgress?.(data.byteLength, data.byteLength);
    return { data, fromCache: true, downloadMs: performance.now() - started, verifyMs: 0 };
  }
  const { data, verifyMs } = await download(file, cache, onProgress, signal);
  return { data, fromCache: false, downloadMs: performance.now() - started - verifyMs, verifyMs };
}

/**
 * Downloads a file into a cache ahead of time (offline use) unless it is there already. Models
 * loaded by transformers.js go to its own cache ('transformers-cache'), under the same URL.
 */
export async function prefetchModelFile(file: ModelFileRef, cacheName = CACHE_NAME, onProgress?: ProgressFn, signal?: AbortSignal): Promise<void> {
  const cache = await openCache(cacheName);
  if (!cache) throw new Error('This browser does not allow storing files (private browsing?)');
  if (await cache.match(file.url)) return;
  await download(file, cache, onProgress, signal);
  if (!(await cache.match(file.url))) throw new Error('Not enough storage space for the models');
}

async function download(file: ModelFileRef, cache: Cache | undefined, onProgress?: ProgressFn, signal?: AbortSignal): Promise<{ data: Uint8Array; verifyMs: number }> {
  const response = await fetch(file.url, { signal, mode: 'cors', credentials: 'omit' });
  if (!response.ok || !response.body) throw new Error(`Download failed (${response.status}) for ${file.url}`);
  const total = Number(response.headers.get('content-length')) || file.bytes || 0;
  const data = await readAll(response.body, total, onProgress);

  let verifyMs = 0;
  if (file.bytes && data.byteLength !== file.bytes) {
    throw new Error(`Size mismatch for ${file.url}: got ${data.byteLength}, expected ${file.bytes}`);
  }
  if (file.sha256) {
    const t0 = performance.now();
    const digest = toHex(await crypto.subtle.digest('SHA-256', data as Uint8Array<ArrayBuffer>));
    verifyMs = performance.now() - t0;
    if (digest !== file.sha256) throw new Error(`Checksum mismatch for ${file.url}`);
  }
  try {
    await cache?.put(
      file.url,
      new Response(data as Uint8Array<ArrayBuffer>, { headers: { 'content-type': 'application/octet-stream', 'content-length': String(data.byteLength) } }),
    );
  } catch (error) {
    console.warn('Could not cache model file (quota?)', file.url, error);
  }
  return { data, verifyMs };
}

async function readAll(body: ReadableStream<Uint8Array>, total: number, onProgress?: ProgressFn): Promise<Uint8Array> {
  const reader = body.getReader();
  let buffer = new Uint8Array(total > 0 ? total : 1 << 20);
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (loaded + value.byteLength > buffer.byteLength) {
      const grown = new Uint8Array(Math.max(buffer.byteLength * 2, loaded + value.byteLength));
      grown.set(buffer.subarray(0, loaded));
      buffer = grown;
    }
    buffer.set(value, loaded);
    loaded += value.byteLength;
    onProgress?.(loaded, Math.max(total, loaded));
  }
  return loaded === buffer.byteLength ? buffer : buffer.slice(0, loaded);
}

function toHex(buffer: ArrayBuffer): string {
  return [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function clearModelCache(): Promise<boolean> {
  try {
    return await caches.delete(CACHE_NAME);
  } catch {
    return false;
  }
}
