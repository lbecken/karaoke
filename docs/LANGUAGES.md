# Adding a song language

Canta has two kinds of language:

- **Song languages**: the language of the lyrics. Each one is a *pack* in
  `src/languages/<code>/`. This page is about them.
- **Interface languages**: the language of the app's buttons and messages, in
  `src/app/i18n.ts`. They are independent: an English interface can sing Portuguese songs.

## What a pack holds

A pack is a `LanguagePack` (`src/languages/types.ts`):

| Field | Used for |
|---|---|
| `code`, `name` | BCP 47 code (also the `lang` attribute of displayed lyrics) and the language's own name in menus |
| `aligner` | models.json id of the forced aligner. The MMS aligner (`mms-fa-q4`) covers 1,130 languages written in, or romanised to, Latin letters |
| `whisper`, `accuracyPack` | Whisper's language code and an optional fine-tuned Whisper, for the optional lyrics check (docs/LYRICS-CHECK.md) |
| `numbers` | Numbers, ordinals and "&" as sung, so the aligner hears "nineteen ninety-nine" for "1999" |
| `syllableCuts` | Where a word splits into syllables, for the bouncing ball |
| `markers` | Common short words, to recognise the language of pasted lyrics |
| `check` | Lyrics-check data: spoken-form equivalents ("gonna" = "going to") and vocables ("ooh") |

Shared code never checks for a language itself: it asks the pack.

## Steps

Example: Spanish, `es`.

1. **Make the folder** `src/languages/es/` with three files. Copy `src/languages/pt-BR/` as a
   start.
   - `numbers.ts` exports a `NumberSpeller`: `cardinal(n)` for 0 … 999 999 999, `ordinal(n,
     feminine)` (return `undefined` when unsure) and `and` ("y").
   - `syllables.ts` exports `syllableCuts(letters)`: given a lowercase word (letters only, accents
     kept), return the indices where a new syllable starts. `"canta"` → `[3]` (can-ta). The
     shared `syllabify` handles punctuation and capitals around it. Languages with regular
     spelling (Spanish, Italian, Portuguese) need a few rules; English needs heuristics and
     exceptions.
   - `index.ts` exports the pack:
     ```ts
     import type { LanguagePack } from '../types';
     import { numbers } from './numbers';
     import { syllableCuts } from './syllables';

     export const es: LanguagePack = {
       code: 'es',
       name: 'Español',
       whisper: 'es',
       aligner: 'mms-fa-q4',
       numbers,
       syllableCuts,
       markers: ['que', 'de', 'el', 'la', 'y', 'en', 'mi', 'tu', 'no', 'me', 'te', 'amor', 'corazón'],
       check: { equivalents: { pa: ['para'] }, vocables: ['oh', 'ay', 'eh', 'la'] },
     };
     ```
2. **Register it**: one line in the `LANGUAGES` object of `src/languages/index.ts`
   (`es,` with its import). The Settings screen, the lyrics language menu, detection and the
   offline download pick it up from there.
3. **Models**: if the language needs a model that is not in `models.json` yet (another aligner,
   or an accuracy pack), add it there with its pinned revision, sizes and SHA-256, and to
   MODELS.md with its licence. The MMS aligner needs no change for Latin-script languages.
   Languages in other scripts need a romaniser (`romanize` in `src/align/text.ts` only strips accents
   today).
4. **Tests**: `tests/languages.test.ts` checks every registered pack automatically (fields
   present, Whisper code, aligner in models.json, numbers, syllables that join back to the word,
   detection). Add a test file for the language's own rules, with real examples: numbers
   (`21`, `100`, `1999`), and syllables of tricky words (diphthongs, hiatus, consonant
   clusters). See `tests/lyrics-phase2.test.ts` and `tests/syllables.test.ts`.
5. **Try it**: `npm run dev`, paste lyrics in the language, check that the language is detected,
   that alignment lights up the right words, and that the ball bounces once per syllable.
6. **Interface translation** (optional, separate): add the language to `LANGS` and its
   strings to `src/app/i18n.ts`. A test checks that every key is translated.
