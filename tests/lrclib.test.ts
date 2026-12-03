import { describe, expect, it } from 'vitest';
import { lrclibSearchPageUrl, lyricsOf, rankResults, webLyricsSearchUrl, type LrclibTrack } from '../src/lyrics/lrclib';

const track = (id: number, duration: number, synced: boolean, plain = true, instrumental = false): LrclibTrack => ({
  id,
  trackName: 't',
  artistName: 'a',
  albumName: null,
  duration,
  instrumental,
  plainLyrics: plain ? 'plain' : null,
  syncedLyrics: synced ? '[00:01.00]synced' : null,
});

describe('LRCLIB helpers', () => {
  it('ranks by lyrics present, duration match, then synced', () => {
    const ranked = rankResults([track(1, 200, true), track(2, 255, false), track(3, 255, true), track(4, 255, false, false, true)], 255.4);
    expect(ranked.map((t) => t.id)).toEqual([3, 2, 1, 4]);
  });

  it('prefers synced lyrics', () => {
    expect(lyricsOf(track(1, 1, true))).toContain('[00:01.00]');
    expect(lyricsOf(track(1, 1, false))).toBe('plain');
  });

  it('builds the website search link', () => {
    expect(lrclibSearchPageUrl(' Sailing Christopher Cross ')).toBe('https://lrclib.net/search/Sailing%20Christopher%20Cross');
    expect(lrclibSearchPageUrl('')).toBe('https://lrclib.net/');
    expect(webLyricsSearchUrl('Passarim Tom Jobim', true)).toBe('https://duckduckgo.com/?q=Passarim%20Tom%20Jobim%20letra');
    expect(webLyricsSearchUrl('Sailing', false)).toBe('https://duckduckgo.com/?q=Sailing%20lyrics');
  });
});
