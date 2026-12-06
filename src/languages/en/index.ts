import type { LanguagePack } from '../types';
import { numbers } from './numbers';
import { syllableCuts } from './syllables';

export const en: LanguagePack = {
  code: 'en',
  name: 'English',
  whisper: 'en',
  aligner: 'mms-fa-q4',
  numbers,
  syllableCuts,
  markers: ['the', 'you', 'and', 'i', 'me', 'my', 'to', 'it', 'in', 'is', 'your', 'that', 'of', 'love', "i'm", "don't", 'we', 'be', 'on', 'all'],
  check: {
    equivalents: {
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
    vocables: ['oh', 'ooh', 'oo', 'ah', 'aah', 'aa', 'la', 'na', 'da', 'doo', 'do', 'di', 'ba', 'yeah', 'hey', 'uh', 'uhh', 'huh', 'mm', 'hmm', 'hm', 'whoa', 'woah', 'wo', 'woo', 'whoo', 'yo', 'ay', 'ayy', 'eh', 'ey', 'ha', 'hah', 'ohh', 'ahh', 'sha', 'shoo', 'ooo'],
    droppedG: true,
  },
};
