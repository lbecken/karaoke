import type { LanguagePack } from '../types';
import { numbers } from './numbers';
import { syllableCuts } from './syllables';

export const ptBR: LanguagePack = {
  code: 'pt-BR',
  name: 'Português (Brasil)',
  whisper: 'pt',
  aligner: 'mms-fa-q4',
  numbers,
  syllableCuts,
  markers: ['que', 'não', 'nao', 'você', 'voce', 'eu', 'de', 'e', 'o', 'meu', 'minha', 'com', 'pra', 'para', 'um', 'uma', 'é', 'do', 'da', 'no', 'na', 'te', 'se', 'amor', 'coração', 'mais'],
  check: {
    equivalents: {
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
    vocables: ['oh', 'ohh', 'ooh', 'oo', 'ah', 'ahh', 'aah', 'uh', 'uhh', 'uhu', 'uou', 'uau', 'ie', 'iee', 'ieie', 'hey', 'ei', 'mm', 'hm', 'hmm', 'hum', 'oba', 'ui', 'eh', 'lalala', 'nanana'],
  },
};
