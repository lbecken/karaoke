/**
 * A song language (BRIEF §10). Everything Canta needs to handle lyrics in one language lives in
 * its pack: adding a language means adding a folder with these pieces and one line in
 * src/languages/index.ts (see docs/LANGUAGES.md).
 */

export interface NumberSpeller {
  /** 0 … 999 999 999 as sung ("1999" → "nineteen ninety-nine" / "mil novecentos…"). */
  cardinal(n: number): string;
  /** Ordinals such as "1st" or "1º"; undefined when unknown. */
  ordinal(n: number, feminine: boolean): string | undefined;
  /** How "&" is sung. */
  and: string;
}

export interface LanguagePack {
  /** BCP 47 code, also the `lang` attribute of displayed lyrics. */
  code: string;
  /** The language's own name, as shown in menus. */
  name: string;
  /** Whisper's language code for the optional lyrics check. */
  whisper: string;
  /** models.json id of the forced aligner for this language. */
  aligner: string;
  /** Optional models.json id of a Whisper fine-tuned for this language ("accuracy pack"). */
  accuracyPack?: string;
  numbers: NumberSpeller;
  /** Syllable boundaries of a lowercase word, as indices into its letters. */
  syllableCuts(letters: string): number[];
  /** Common short words, to recognise the language of pasted lyrics. */
  markers: string[];
  /** Lyrics-check comparison data (docs/LYRICS-CHECK.md, src/check/words.ts). */
  check: {
    /** Spoken-form equivalents, keyed by normalised spelling. */
    equivalents: Record<string, string[]>;
    /** Sung sounds that are not words. */
    vocables: string[];
    /** Sung "-in'" for "-ing" compares equal (English). */
    droppedG?: boolean;
  };
}
