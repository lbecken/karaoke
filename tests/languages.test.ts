import { describe, expect, it } from 'vitest';
import { detectSongLanguage, LANGUAGES, modelsForLanguages, SONG_LANGUAGES } from '../src/languages';
import { modelById } from '../src/models';
import { syllabify } from '../src/lyrics/syllables';
import { alignerText } from '../src/lyrics/normalize';

describe('language packs', () => {
  for (const code of SONG_LANGUAGES) {
    const pack = LANGUAGES[code];
    it(`${code} is complete`, () => {
      expect(pack.code).toBe(code);
      expect(pack.name.length).toBeGreaterThan(1);
      expect(pack.whisper).toMatch(/^[a-z]{2,3}$/);
      expect(modelById(pack.aligner).task).toBe('alignment');
      if (pack.accuracyPack) expect(modelById(pack.accuracyPack).task).toBe('transcription');
      expect(pack.markers.length).toBeGreaterThanOrEqual(10);
      expect(pack.numbers.cardinal(21).length).toBeGreaterThan(0);
      expect(pack.check.vocables.length).toBeGreaterThan(0);
      // The rules run on any word and never lose letters.
      for (const word of ['a', 'banana', 'strengths', 'ççç', 'aeiou', 'hmm', 'shh', 'Brr!', 'pfft']) expect(syllabify(word, code).join('')).toBe(word);
      expect(alignerText('42', code)).toMatch(/^[a-z' ]+$/);
    });
  }

  it('detects among the chosen languages only', () => {
    const pt = 'Eu sei que vou te amar, por toda a minha vida';
    expect(detectSongLanguage(pt)).toBe('pt-BR');
    expect(detectSongLanguage(pt, 'en', ['en'])).toBe('en');
  });

  it('lists each needed model once', () => {
    expect(modelsForLanguages(['en', 'pt-BR'])).toEqual(['mms-fa-q4']);
    expect(modelsForLanguages([])).toEqual([]);
  });
});
