/** English numbers as sung, including year style ("1999" → "nineteen ninety-nine"). */

import type { NumberSpeller } from '../types';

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

export const numbers: NumberSpeller = {
  cardinal: (n) => enYear(n) ?? enCardinal(n),
  ordinal: (n) => EN_ORDINALS[n],
  and: 'and',
};
