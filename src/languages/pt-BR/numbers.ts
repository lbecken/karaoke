/** Brazilian Portuguese numbers as sung ("1999" → "mil novecentos e noventa e nove"). */

import type { NumberSpeller } from '../types';

const PT_ONES = ['zero', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez', 'onze', 'doze', 'treze', 'catorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove'];
const PT_TENS = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa'];
const PT_HUNDREDS = ['', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos', 'oitocentos', 'novecentos'];
const PT_ORDINALS_M = ['', 'primeiro', 'segundo', 'terceiro', 'quarto', 'quinto', 'sexto', 'sétimo', 'oitavo', 'nono', 'décimo'];

function ptBelow100(n: number): string {
  if (n < 20) return PT_ONES[n];
  return PT_TENS[Math.floor(n / 10)] + (n % 10 ? ` e ${PT_ONES[n % 10]}` : '');
}

function ptBelow1000(n: number): string {
  if (n === 100) return 'cem';
  const h = Math.floor(n / 100);
  const r = n % 100;
  if (!h) return ptBelow100(r);
  return PT_HUNDREDS[h] + (r ? ` e ${ptBelow100(r)}` : '');
}

function ptCardinal(n: number): string {
  if (n === 0) return 'zero';
  const millions = Math.floor(n / 1_000_000);
  const thousands = Math.floor((n % 1_000_000) / 1000);
  const rest = n % 1000;
  const parts: string[] = [];
  if (millions) parts.push(millions === 1 ? 'um milhão' : `${ptBelow1000(millions)} milhões`);
  if (thousands) parts.push(thousands === 1 ? 'mil' : `${ptBelow1000(thousands)} mil`);
  if (rest) {
    // "e" joins the last group when it is below 100 or a round hundred: mil e um, mil e cem,
    // but mil novecentos e noventa e nove.
    const joinWithE = parts.length > 0 && (rest < 100 || rest % 100 === 0);
    parts.push((joinWithE ? 'e ' : '') + ptBelow1000(rest));
  }
  return parts.join(' ');
}

export const numbers: NumberSpeller = {
  cardinal: ptCardinal,
  ordinal: (n, feminine) => {
    const word = PT_ORDINALS_M[n];
    return word ? (feminine ? word.replace(/o$/, 'a') : word) : undefined;
  },
  and: 'e',
};
