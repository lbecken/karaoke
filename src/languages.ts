/**
 * Song languages (BRIEF §10). Each entry names its aligner and how to turn display text into what
 * the aligner should hear. Adding a language = adding an entry here (and syllable rules in
 * Phase 3). Interface languages are separate (src/app/i18n.ts).
 */

import { romanize } from './align/text';
import { expandNumbers } from './lyrics/numbers';

export type SongLanguage = 'en' | 'pt-BR';

export interface LanguageEntry {
  code: SongLanguage;
  name: string;
  /** Model id from models.json. */
  aligner: string;
  /** Display word → romanised letters for the aligner (accents removed, numbers spoken). */
  alignerText: (word: string) => string;
  /** Common short words, used to detect the language of pasted lyrics. */
  markers: string[];
}

export const LANGUAGES: Record<SongLanguage, LanguageEntry> = {
  en: {
    code: 'en',
    name: 'English',
    aligner: 'mms-fa-q4',
    alignerText: (word) => romanize(expandNumbers(word, 'en')),
    markers: ['the', 'you', 'and', 'i', 'me', 'my', 'to', 'it', 'in', 'is', 'your', 'that', 'of', 'love', 'i\'m', 'don\'t', 'we', 'be', 'on', 'all'],
  },
  'pt-BR': {
    code: 'pt-BR',
    name: 'Português (Brasil)',
    aligner: 'mms-fa-q4',
    alignerText: (word) => romanize(expandNumbers(word, 'pt-BR')),
    markers: ['que', 'não', 'nao', 'você', 'voce', 'eu', 'de', 'e', 'o', 'meu', 'minha', 'com', 'pra', 'para', 'um', 'uma', 'é', 'do', 'da', 'no', 'na', 'te', 'se', 'amor', 'coração', 'mais'],
  },
};

export const SONG_LANGUAGES = Object.keys(LANGUAGES) as SongLanguage[];

/** Picks the language whose common words appear most often; `fallback` on a tie or no text. */
export function detectSongLanguage(text: string, fallback: SongLanguage = 'en'): SongLanguage {
  const words = text.toLowerCase().match(/[\p{L}']+/gu) ?? [];
  let best = fallback;
  let bestScore = 0;
  for (const entry of Object.values(LANGUAGES)) {
    const markers = new Set(entry.markers);
    const score = words.reduce((n, w) => n + (markers.has(w) ? 1 : 0), 0);
    if (score > bestScore) {
      best = entry.code;
      bestScore = score;
    } else if (score === bestScore && score > 0 && entry.code === fallback) {
      best = fallback;
    }
  }
  return best;
}
