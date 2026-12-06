/**
 * LRCLIB lookup (https://lrclib.net/docs). Called only when the user asks; it sends only the
 * search words (title and artist). The file's duration is used locally to rank the results and
 * is not sent. Results stay on the device.
 */

declare const __APP_VERSION__: string;

export interface LrclibTrack {
  id: number;
  trackName: string;
  artistName: string;
  albumName: string | null;
  duration: number;
  instrumental: boolean;
  plainLyrics: string | null;
  syncedLyrics: string | null;
  hasWordSync?: boolean;
}

export class LrclibRateLimitError extends Error {
  constructor(readonly retryAfterSeconds: number) {
    super(`LRCLIB is rate limiting requests; try again in ${retryAfterSeconds} s`);
  }
}

const API = 'https://lrclib.net/api';
// LRCLIB asks clients to identify themselves. This names the app, never the user.
const CLIENT = `Canta ${typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'dev'} (https://github.com/lbecken/karaoke)`;

export function lrclibSearchPageUrl(query: string): string {
  const q = query.trim();
  return q ? `https://lrclib.net/search/${encodeURIComponent(q)}` : 'https://lrclib.net/';
}

/** A general web search for the lyrics (opened by the user in a new tab; DuckDuckGo). */
export function webLyricsSearchUrl(query: string, portuguese: boolean): string {
  const q = `${query.trim()} ${portuguese ? 'letra' : 'lyrics'}`.trim();
  return `https://duckduckgo.com/?q=${encodeURIComponent(q)}`;
}

export async function searchLrclib(query: string, signal?: AbortSignal): Promise<LrclibTrack[]> {
  const url = `${API}/search?q=${encodeURIComponent(query.trim())}`;
  const response = await fetch(url, {
    signal,
    mode: 'cors',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    headers: { 'Lrclib-Client': CLIENT },
  });
  if (response.status === 429) throw new LrclibRateLimitError(Number(response.headers.get('retry-after')) || 60);
  if (!response.ok) throw new Error(`LRCLIB search failed (${response.status})`);
  const results = (await response.json()) as LrclibTrack[];
  return Array.isArray(results) ? results : [];
}

/**
 * Orders results for display: entries with lyrics first, then by closeness of duration to the
 * user's file (LRCLIB matches within ±2 s), then synced before plain.
 */
export function rankResults(results: LrclibTrack[], fileDurationS?: number): LrclibTrack[] {
  const score = (t: LrclibTrack) => {
    const hasLyrics = !!(t.syncedLyrics || t.plainLyrics) && !t.instrumental;
    const diff = fileDurationS !== undefined ? Math.abs(t.duration - fileDurationS) : 0;
    return (hasLyrics ? 0 : 1e6) + Math.min(diff, 999) * 10 + (t.syncedLyrics ? 0 : 5);
  };
  return [...results].sort((a, b) => score(a) - score(b));
}

/** The lyrics to use: synced (LRC) when available, since its line times serve as hints. */
export function lyricsOf(track: LrclibTrack): string {
  return track.syncedLyrics ?? track.plainLyrics ?? '';
}
