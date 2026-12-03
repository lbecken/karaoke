/**
 * Numbers as sung, so the aligner hears what the singer says. The words come from each song
 * language's pack (src/languages/<code>/numbers.ts); this module finds numbers, ordinals and "&"
 * in text and replaces them.
 */

import { LANGUAGES, type SongLanguage } from '../languages';

export type NumberLang = SongLanguage;

export function numberToWords(n: number, lang: SongLanguage): string {
  if (!Number.isInteger(n) || n < 0 || n > 999_999_999) return String(n);
  return LANGUAGES[lang].numbers.cardinal(n);
}

/** Replaces numbers in a word or phrase with their spoken form; other text is kept. */
export function expandNumbers(text: string, lang: SongLanguage): string {
  const speller = LANGUAGES[lang].numbers;
  return text
    .replace(/(\d+)(st|nd|rd|th|º|ª|°)(?!\p{L})/giu, (m, digits: string, suffix: string) => speller.ordinal(Number(digits), suffix === 'ª') ?? m)
    .replace(/\d{1,3}(?:[.,]\d{3})+|\d+/g, (m) => {
      const n = Number(m.replace(/[.,]/g, ''));
      return Number.isFinite(n) ? ` ${numberToWords(n, lang)} ` : m;
    })
    .replace(/&/g, ` ${speller.and} `)
    .replace(/\s+/g, ' ')
    .trim();
}
