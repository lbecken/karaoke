/**
 * Song languages (BRIEF §10): one pack per language (src/languages/<code>/). Interface languages
 * are separate (src/app/i18n.ts). To add a language, see docs/LANGUAGES.md.
 */

import { en } from './en';
import { ptBR } from './pt-BR';
import type { LanguagePack } from './types';

export type { LanguagePack, NumberSpeller } from './types';

export const LANGUAGES = {
  en,
  'pt-BR': ptBR,
} satisfies Record<string, LanguagePack>;

export type SongLanguage = keyof typeof LANGUAGES;

export const SONG_LANGUAGES = Object.keys(LANGUAGES) as SongLanguage[];

export function isSongLanguage(code: string): code is SongLanguage {
  return code in LANGUAGES;
}

/**
 * Picks the language whose common words appear most often in `text`, among `candidates` (the
 * user's song languages); `fallback` on a tie or no text.
 */
export function detectSongLanguage(text: string, fallback: SongLanguage = 'en', candidates: readonly SongLanguage[] = SONG_LANGUAGES): SongLanguage {
  const words = text.toLowerCase().match(/[\p{L}']+/gu) ?? [];
  let best = fallback;
  let bestScore = 0;
  for (const code of candidates) {
    const markers = new Set(LANGUAGES[code].markers);
    const score = words.reduce((n, w) => n + (markers.has(w) ? 1 : 0), 0);
    if (score > bestScore || (score === bestScore && score > 0 && code === fallback)) {
      best = code;
      bestScore = score;
    }
  }
  return best;
}

/** Model ids a set of song languages needs (aligners and accuracy packs), without repeats. */
export function modelsForLanguages(languages: readonly SongLanguage[]): string[] {
  const ids = new Set<string>();
  for (const code of languages) {
    ids.add(LANGUAGES[code].aligner);
    const pack: LanguagePack = LANGUAGES[code];
    if (pack.accuracyPack) ids.add(pack.accuracyPack);
  }
  return [...ids];
}
