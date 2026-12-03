/** What the aligner hears for a displayed word: numbers spoken in the song's language, then the
 *  uroman-like romanisation of D8 (accents dropped, lowercase, a–z and '). Display text keeps
 *  its accents. */

import { romanize } from '../align/text';
import type { SongLanguage } from '../languages';
import { expandNumbers } from './numbers';

export function alignerText(word: string, language: SongLanguage): string {
  return romanize(expandNumbers(word, language));
}
