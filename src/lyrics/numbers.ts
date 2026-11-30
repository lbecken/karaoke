/**
 * Numbers as sung, so the aligner hears what the singer says: "1999" is "nineteen ninety-nine"
 * in English and "mil novecentos e noventa e nove" in Brazilian Portuguese. Covers cardinals up
 * to 999 999 999, English year style, and common ordinals ("1st", "2º").
 */

export type NumberLang = 'en' | 'pt-BR';

// ---------- English ----------

const EN_ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const EN_TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const EN_ORDINALS: Record<number, string> = {
  1: 'first', 2: 'second', 3: 'third', 4: 'fourth', 5: 'fifth', 6: 'sixth', 7: 'seventh', 8: 'eighth', 9: 'ninth', 10: 'tenth',
  11: 'eleventh', 12: 'twelfth', 13: 'thirteenth', 14: 'fourteenth', 15: 'fifteenth', 16: 'sixteenth', 17: 'seventeenth', 18: 'eighteenth', 19: 'nineteenth', 20: 'twentieth',
  30: 'thirtieth', 31: 'thirty-first',
};

function enBelow100(n: number): string {
  if (n < 20) return EN_ONES[n];
  return EN_TENS[Math.floor(n / 10)] + (n % 10 ? `-${EN_ONES[n % 10]}` : '');
}

function enBelow1000(n: number): string {
  const h = Math.floor(n / 100);
  const r = n % 100;
  if (!h) return enBelow100(r);
  return `${EN_ONES[h]} hundred${r ? ` ${enBelow100(r)}` : ''}`;
}

function enCardinal(n: number): string {
  if (n === 0) return 'zero';
  const parts: string[] = [];
  for (const [size, name] of [
    [1_000_000, 'million'],
    [1_000, 'thousand'],
  ] as const) {
    if (n >= size) {
      parts.push(`${enBelow1000(Math.floor(n / size))} ${name}`);
      n %= size;
    }
  }
  if (n) parts.push(enBelow1000(n));
  return parts.join(' ');
}

function enYear(n: number): string | undefined {
  if (n >= 2000 && n <= 2009) return `two thousand${n % 10 ? ` ${EN_ONES[n % 10]}` : ''}`;
  if ((n >= 1100 && n <= 1999) || (n >= 2010 && n <= 2099)) {
    const hi = Math.floor(n / 100);
    const lo = n % 100;
    if (lo === 0) return `${enBelow100(hi)} hundred`;
    return `${enBelow100(hi)} ${lo < 10 ? `oh ${EN_ONES[lo]}` : enBelow100(lo)}`;
  }
  return undefined;
}

// ---------- Brazilian Portuguese ----------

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

// ---------- public ----------

export function numberToWords(n: number, lang: NumberLang): string {
  if (!Number.isInteger(n) || n < 0 || n > 999_999_999) return String(n);
  if (lang === 'pt-BR') return ptCardinal(n);
  return enYear(n) ?? enCardinal(n);
}

function ordinal(n: number, lang: NumberLang, feminine: boolean): string | undefined {
  if (lang === 'pt-BR') {
    const word = PT_ORDINALS_M[n];
    return word ? (feminine ? word.replace(/o$/, 'a') : word) : undefined;
  }
  return EN_ORDINALS[n];
}

/** Replaces numbers in a word or phrase with their spoken form; other text is kept. */
export function expandNumbers(text: string, lang: NumberLang): string {
  return text
    .replace(/(\d+)(st|nd|rd|th|º|ª|°)(?!\p{L})/giu, (m, digits: string, suffix: string) => ordinal(Number(digits), lang, suffix === 'ª') ?? m)
    .replace(/\d{1,3}(?:[.,]\d{3})+|\d+/g, (m) => {
      const n = Number(m.replace(/[.,]/g, ''));
      return Number.isFinite(n) ? ` ${numberToWords(n, lang)} ` : m;
    })
    .replace(/&/g, lang === 'pt-BR' ? ' e ' : ' and ')
    .replace(/\s+/g, ' ')
    .trim();
}
