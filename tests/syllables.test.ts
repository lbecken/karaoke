import { describe, expect, it } from 'vitest';
import { syllabify } from '../src/lyrics/syllables';

const pt = (w: string) => syllabify(w, 'pt-BR').join('-');
const en = (w: string) => syllabify(w, 'en').join('-');

describe('Brazilian Portuguese syllables', () => {
  const cases: Record<string, string> = {
    casa: 'ca-sa', carro: 'car-ro', passarim: 'pas-sa-rim', coração: 'co-ra-ção', saudade: 'sau-da-de', chuva: 'chu-va',
    filho: 'fi-lho', ninho: 'ni-nho', quando: 'quan-do', água: 'á-gua', guerra: 'guer-ra', pássaro: 'pás-sa-ro',
    poesia: 'po-e-si-a', dia: 'di-a', rainha: 'ra-i-nha', saúde: 'sa-ú-de', país: 'pa-ís', mãe: 'mãe', pão: 'pão',
    corações: 'co-ra-ções', prato: 'pra-to', abraço: 'a-bra-ço', atleta: 'a-tle-ta', transporte: 'trans-por-te',
    abstrato: 'abs-tra-to', nascer: 'nas-cer', exceção: 'ex-ce-ção', ritmo: 'rit-mo', amor: 'a-mor', você: 'vo-cê',
    meu: 'meu', céu: 'céu', ideia: 'i-dei-a', história: 'his-tó-ri-a', ouvir: 'ou-vir', queijo: 'quei-jo',
    Brasil: 'Bra-sil', sol: 'sol', noite: 'noi-te', muito: 'mui-to', cantar: 'can-tar', tristeza: 'tris-te-za',
    obrigado: 'o-bri-ga-do', felicidade: 'fe-li-ci-da-de', juiz: 'ju-iz', 'pra': 'pra', 'é': 'é',
  };
  for (const [word, expected] of Object.entries(cases)) {
    it(word, () => expect(pt(word)).toBe(expected));
  }
});

describe('English syllables', () => {
  const cases: Record<string, string> = {
    the: 'the', home: 'home', love: 'love', morning: 'morn-ing', coming: 'com-ing', together: 'to-geth-er',
    night: 'night', sailing: 'sail-ing', paradise: 'par-a-dise', table: 'ta-ble', little: 'lit-tle', loved: 'loved',
    wanted: 'want-ed', makes: 'makes', kisses: 'kis-ses', places: 'pla-ces', baby: 'ba-by', april: 'a-pril',
    hundred: 'hun-dred', sister: 'sis-ter', monster: 'mon-ster', father: 'fa-ther', going: 'go-ing',
    flying: 'fly-ing', something: 'some-thing', everything: 'ev-ery-thing', nothing: 'noth-ing',
    believe: 'be-lieve', away: 'a-way', wind: 'wind', miracles: 'mir-a-cles', tranquility: 'tran-quil-i-ty',
    yesterday: 'yes-ter-day', you: 'you', played: 'played', smile: 'smile', heart: 'heart', dream: 'dream',
    music: 'mu-sic', forever: 'for-ev-er', nation: 'na-tion', picking: 'pick-ing',
  };
  for (const [word, expected] of Object.entries(cases)) {
    it(word, () => expect(en(word)).toBe(expected));
  }
});

describe('syllabify keeps the displayed word', () => {
  it('joins back to the exact text, punctuation and case included', () => {
    for (const [w, lang] of [
      ['"Coração,', 'pt-BR'],
      ["don't", 'en'],
      ['Sailing!', 'en'],
      ['(oh', 'en'],
      ['1999', 'en'],
      ['—', 'en'],
    ] as const) {
      expect(syllabify(w, lang).join('')).toBe(w);
    }
    expect(syllabify('"Coração,', 'pt-BR')).toEqual(['"Co', 'ra', 'ção,']);
    expect(syllabify('1999', 'en')).toEqual(['1999']);
  });
});
