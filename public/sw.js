// Canta service worker.
//
// Phase 0 job: make the page cross-origin isolated on hosts that cannot set response
// headers (GitHub Pages), so SharedArrayBuffer and multi-threaded WASM work. It adds
// COOP/COEP/CORP headers to same-origin responses. Cross-origin requests (model
// downloads from Hugging Face, lyrics lookup) are not touched; they are CORS requests,
// which COEP require-corp allows when the server sends Access-Control-Allow-Origin.
//
// Approach adapted from coi-serviceworker (MIT, https://github.com/gzuidhof/coi-serviceworker).
// This is the app's only service worker: offline caching (Phase 6) will be added here,
// because a scope can have only one service worker.
'use strict';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.cache === 'only-if-cached' && request.mode !== 'same-origin') return;
  if (new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(withIsolationHeaders(request));
});

async function withIsolationHeaders(request) {
  const response = await fetch(request);
  if (response.status === 0) return response; // opaque: headers cannot be changed
  const headers = new Headers(response.headers);
  headers.set('Cross-Origin-Opener-Policy', 'same-origin');
  headers.set('Cross-Origin-Embedder-Policy', 'require-corp');
  headers.set('Cross-Origin-Resource-Policy', 'cross-origin');
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
