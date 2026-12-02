/**
 * Word normalisation for checking lyrics against a transcript. Both sides go through the same
 * steps, so case, punctuation, accents and spelling variants never count as disagreement:
 *
 * 1. Numbers and "&" are spoken per language (`expandNumbers`, as the aligner hears them, D24).
 * 2. Hyphens, dashes and slashes split words ("ninety-nine", "self-control").
 * 3. Each part is romanised like the aligner's input (`romanize`: accents dropped, lowercase).
 * 4. Apostrophes are removed: "don't"/"dont" and "'cause"/"cause" sound the same when sung.
 * 5. Letters held for three or more ("sooo", "ooooh") collapse to two.
 * 6. Spoken-form equivalents map to one canonical spelling (table below).
 *
 * A token can therefore become several comparison keys ("1999", "gonna") or none ("—").
 */

import { romanize } from '../align/text';
import type { SongLanguage } from '../languages';
import { expandNumbers } from '../lyrics/numbers';

/**
 * Spoken-form equivalents, keyed by the normalised spelling (steps 1-5). Kept short and
 * conservative: an entry here hides a disagreement forever, so only forms that are sung
 * interchangeably belong in it. The mapping is applied to both sides, so a word that also has
 * another meaning ("cause" the noun, "till" the verb) only ever equals its own variants.
 */
const EQUIVALENTS: Record<SongLanguage, Record<string, string[]>> = {
  en: {
    gonna: ['going', 'to'],
    wanna: ['want', 'to'],
    gotta: ['got', 'to'],
    cause: ['because'],
    cuz: ['because'],
    coz: ['because'],
    cos: ['because'],
    til: ['until'],
    till: ['until'],
    yea: ['yeah'],
    yeh: ['yeah'],
    ya: ['yeah'], // also "you" in "see ya"; the brief asked for it, revisit with data
    ok: ['okay'],
    em: ['them'],
  },
  'pt-BR': {
    pra: ['para'],
    pras: ['para', 'as'],
    pro: ['para', 'o'],
    pros: ['para', 'os'],
    ta: ['esta'], // tá
    tava: ['estava'],
    to: ['estou'], // tô
    ne: ['nao', 'e'], // né
    ce: ['voce'], // cê
    ces: ['voces'],
    vamo: ['vamos'],
  },
};

/**
 * Sung "-in'" for "-ing" (English): "runnin'" and "running" compare equal. Applied to every word
 * of five letters or more ending in "in" on both sides, so "begin" becomes "beging" on both and
 * still only equals itself. Short words are left alone ("thin" must not equal "thing").
 */
function droppedG(word: string, lang: SongLanguage): string {
  return lang === 'en' && word.length >= 5 && word.endsWith('in') ? `${word}g` : word;
}

/** Comparison keys for one lyric token or one transcribed word. */
export function wordKeys(text: string, lang: SongLanguage): string[] {
  const keys: string[] = [];
  for (const part of expandNumbers(text, lang).split(/[\s\-‐‑‒–—―/]+/)) {
    const base = romanize(part).replace(/'/g, '').replace(/(.)\1\1+/g, '$1$1');
    if (!base) continue;
    const equivalent = EQUIVALENTS[lang][base];
    if (equivalent) keys.push(...equivalent);
    else keys.push(droppedG(base, lang));
  }
  return keys;
}

/**
 * Vocables: sung sounds that are not words. Backing vocals and ad-libs made of these are the main
 * source of harmless disagreement, so conflicts made only of them are minor. Matched after
 * normalisation (so "Ooooh!" is "ooh"). Portuguese leaves out sounds that are also common words
 * after accents are dropped ("na", "la"/"lá", "ai"/"aí", "o"/"ô", "e"/"é").
 */
const VOCABLES: Record<SongLanguage, Set<string>> = {
  en: new Set(['oh', 'ooh', 'oo', 'ah', 'aah', 'aa', 'la', 'na', 'da', 'doo', 'do', 'di', 'ba', 'yeah', 'hey', 'uh', 'uhh', 'huh', 'mm', 'hmm', 'hm', 'whoa', 'woah', 'wo', 'woo', 'whoo', 'yo', 'ay', 'ayy', 'eh', 'ey', 'ha', 'hah', 'ohh', 'ahh', 'sha', 'shoo', 'ooo']),
  'pt-BR': new Set(['oh', 'ohh', 'ooh', 'oo', 'ah', 'ahh', 'aah', 'uh', 'uhh', 'uhu', 'uou', 'uau', 'ie', 'iee', 'ieie', 'hey', 'ei', 'mm', 'hm', 'hmm', 'hum', 'oba', 'ui', 'eh', 'lalala', 'nanana']),
};

export function isVocable(key: string, lang: SongLanguage): boolean {
  return VOCABLES[lang].has(key);
}

/** Levenshtein distance divided by the longer length: 0 = same, 1 = nothing in common. */
export function charDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length || !b.length) return 1;
  let prev = new Uint16Array(b.length + 1);
  let cur = new Uint16Array(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    cur[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const sub = prev[j - 1] + (a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1);
      cur[j] = Math.min(sub, prev[j] + 1, cur[j - 1] + 1);
    }
    [prev, cur] = [cur, prev];
  }
  return prev[b.length] / Math.max(a.length, b.length);
}
