/**
 * Splits displayed words into syllables (BRIEF §6 step 5) with the rules of the song language's
 * pack (src/languages/<code>/syllables.ts). The pieces always join back to exactly the displayed
 * word, punctuation included, so the player can show them as they are.
 *
 * - Brazilian Portuguese: the normative rules, which are regular. Digraphs (ch, lh, nh, qu, gu)
 *   and inseparable clusters (consonant + l/r) start a syllable; rr, ss, sc, xc split; falling
 *   diphthongs (ai, ei, ou, ão…) stay together; other vowel pairs, accented í/ú and i/u before
 *   nh are hiatus.
 * - English: a heuristic (English spelling has no reliable rules). Vowel groups are nuclei; a
 *   final silent e, silent -ed and -es are not; -le after a consonant and -ing are syllables;
 *   one consonant between vowels starts the next syllable, two are split unless they form a
 *   cluster such as "pr" or a digraph such as "th". A short exception list covers common lyric
 *   words the rules get wrong. Users can correct syllables in the editor (Phase 5).
 */

import { LANGUAGES, type SongLanguage } from '../languages';

const isLetter = (c: string) => /\p{L}/u.test(c);

/** Splits `word` at letter indices (positions in the sequence of its letters). */
function cut(word: string, letterCuts: number[]): string[] {
  if (letterCuts.length === 0) return [word];
  const parts: string[] = [];
  let letter = 0;
  let start = 0;
  let next = 0;
  for (let i = 0; i < word.length; i++) {
    if (!isLetter(word[i])) continue;
    if (next < letterCuts.length && letter === letterCuts[next]) {
      parts.push(word.slice(start, i));
      start = i;
      next++;
    }
    letter++;
  }
  parts.push(word.slice(start));
  return parts.filter((p) => p.length > 0);
}

// ---------- public ----------

/** Syllables of a displayed word. Words without letters, or with digits, stay whole. */
export function syllabify(word: string, language: SongLanguage): string[] {
  const letters = [...word].filter(isLetter).join('').toLowerCase();
  if (letters.length < 2 || /\d/.test(word)) return [word];
  const cuts = LANGUAGES[language].syllableCuts(letters);
  return cut(word, cuts.filter((c) => c > 0 && c < letters.length));
}
