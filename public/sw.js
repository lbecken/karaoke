// Canta service worker: cross-origin isolation and offline use.
//
// 1. Isolation. GitHub Pages cannot set response headers, so this worker adds COOP/COEP/CORP to
//    every same-origin response it serves (from the network or from the cache). That makes the
//    page cross-origin isolated: SharedArrayBuffer and multi-threaded WASM work. Cross-origin
//    requests (model downloads from Hugging Face, the lyrics search) are not touched; they are
//    CORS requests, which COEP require-corp allows. Approach adapted from coi-serviceworker (MIT,
//    https://github.com/gzuidhof/coi-serviceworker).
// 2. Offline use (DECISIONS.md D39). The build replaces BUILD below with the list of the app's
//    files and a hash of their contents (vite.config.ts). The files are cached in a cache named
//    after the hash, so a new build is a new cache: on first use when the app asks, and for an
//    update before it takes over. Pages are fetched from the network first and from the cache
//    when offline or slow; other files come from the cache first. Models are cached separately
//    by the app (canta-models-v1, transformers-cache) and are never deleted here.
//
// In development BUILD stays null: the worker only adds the headers and caches nothing.
'use strict';

const BUILD = null;
const APP_CACHE = BUILD ? `canta-app-${BUILD.version}` : undefined;
const NAVIGATION_TIMEOUT_MS = 4000;

self.addEventListener('install', (event) => {
  // First install: take control at once, so the page can reload into isolation without waiting
  // for the app's files; the app asks for them right after (message "app-cache", fill).
  // Update: cache the new version completely, then wait until the app asks to switch ("Reload"
  // banner) or every tab is closed, so a page never runs with another version's cache under it.
  if (!self.registration.active) event.waitUntil(self.skipWaiting());
  else if (BUILD) event.waitUntil(precache());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      if (APP_CACHE) {
        for (const name of await caches.keys()) if (name.startsWith('canta-app-') && name !== APP_CACHE) await caches.delete(name);
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (event) => {
  const message = event.data || {};
  if (message.type === 'skip-waiting') self.skipWaiting();
  else if (message.type === 'app-cache') event.waitUntil(appCacheStatus(!!message.fill).then((status) => event.ports[0]?.postMessage(status)));
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.cache === 'only-if-cached' && request.mode !== 'same-origin') return;
  if (new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(serve(request));
});

async function serve(request) {
  if (!APP_CACHE || request.method !== 'GET') return withIsolationHeaders(await fetch(request));
  if (request.mode === 'navigate') {
    try {
      return withIsolationHeaders(await fetchWithTimeout(request, NAVIGATION_TIMEOUT_MS));
    } catch (error) {
      const cached = await fromCache(request);
      if (cached) return withIsolationHeaders(cached);
      throw error;
    }
  }
  const cached = await fromCache(request);
  if (cached) return withIsolationHeaders(cached);
  return withIsolationHeaders(await fetch(request));
}

/** The cached copy of a request, if any; "…/" means "…/index.html". */
async function fromCache(request) {
  const url = new URL(request.url);
  url.search = '';
  url.hash = '';
  if (url.pathname.endsWith('/')) url.pathname += 'index.html';
  const cache = await caches.open(APP_CACHE);
  return cache.match(url.href);
}

function fetchWithTimeout(request, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms);
    fetch(request).then(
      (response) => {
        clearTimeout(timer);
        resolve(response);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

function withIsolationHeaders(response) {
  if (response.status === 0) return response; // opaque: headers cannot be changed
  const headers = new Headers(response.headers);
  headers.set('Cross-Origin-Opener-Policy', 'same-origin');
  headers.set('Cross-Origin-Embedder-Policy', 'require-corp');
  headers.set('Cross-Origin-Resource-Policy', 'cross-origin');
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

function appUrl(path) {
  return new URL(path, self.registration.scope).href;
}

/**
 * Caches the app's files that are not cached yet. A failed file does not fail the install: the
 * worker must install anyway for isolation, and the app fills the gaps at its next start.
 */
async function precache() {
  const cache = await caches.open(APP_CACHE);
  let failed = 0;
  for (const path of BUILD.files) {
    const url = appUrl(path);
    if (await cache.match(url)) continue;
    try {
      const response = await fetch(url, { cache: 'reload' });
      if (!response.ok) throw new Error(`${response.status} for ${path}`);
      await cache.put(url, response);
    } catch (error) {
      failed++;
      console.warn('Canta: could not cache', path, error);
    }
  }
  return failed;
}

async function appCacheStatus(fill) {
  if (!BUILD) return { version: 'dev', total: 0, missing: 0 };
  if (fill) await precache();
  const cache = await caches.open(APP_CACHE);
  let missing = 0;
  for (const path of BUILD.files) if (!(await cache.match(appUrl(path)))) missing++;
  return { version: BUILD.version, total: BUILD.files.length, missing, bytes: BUILD.bytes };
}
