/**
 * Brazilian Portuguese syllables by the normative rules, which are regular: digraphs (ch, lh, nh,
 * qu, gu) and inseparable clusters (consonant + l/r) start a syllable; rr, ss, sc, xc split;
 * falling diphthongs (ai, ei, ou, ão…) stay together; other vowel pairs, accented í/ú and i/u
 * before nh are hiatus (DECISIONS.md D31).
 */

const PT_VOWELS = 'aeiouáéíóúâêôãõàüy';
const PT_INSEPARABLE = new Set(['pr', 'br', 'tr', 'dr', 'cr', 'gr', 'fr', 'vr', 'pl', 'bl', 'cl', 'gl', 'fl', 'tl']);
const PT_DIGRAPH_ONSET = new Set(['ch', 'lh', 'nh']);

interface Unit {
  text: string;
  vowel: boolean;
  start: number; // letter index
}

function ptUnits(letters: string): Unit[] {
  const units: Unit[] = [];
  for (let i = 0; i < letters.length; ) {
    const two = letters.slice(i, i + 2);
    const after = letters[i + 2] ?? '';
    if (PT_DIGRAPH_ONSET.has(two)) {
      units.push({ text: two, vowel: false, start: i });
      i += 2;
    } else if ((two === 'qu' || two === 'gu') && PT_VOWELS.includes(after)) {
      // The u of qu/gu before a vowel belongs to the onset (quan-do, á-gua, guer-ra).
      units.push({ text: two, vowel: false, start: i });
      i += 2;
    } else if (two === 'gü' || two === 'qü') {
      units.push({ text: two, vowel: false, start: i });
      i += 2;
    } else {
      units.push({ text: letters[i], vowel: PT_VOWELS.includes(letters[i]), start: i });
      i += 1;
    }
  }
  return units;
}

/** Whether vowels a (current nucleus end) and b (next vowel) share a syllable. */
function ptSameNucleus(a: string, b: string, rest: Unit[]): boolean {
  // Nasal diphthongs: mãe, pão, põe, cãibra.
  if ((a === 'ã' || a === 'õ') && (b === 'o' || b === 'e' || b === 'i')) return true;
  if (b !== 'i' && b !== 'u') return false; // everything else is a hiatus: po-e-si-a, di-a
  if (a === 'i' && b === 'i') return false;
  if (a === 'u' && b === 'u') return false;
  // i/u before nh, or closing the syllable with r, l, m, n or z, is a hiatus: ra-i-nha, ju-iz.
  const following = rest[0];
  if (following && !following.vowel) {
    if (following.text === 'nh') return false;
    const afterFollowing = rest[1];
    if ('rlmnz'.includes(following.text) && (!afterFollowing || !afterFollowing.vowel)) return false;
  }
  return true; // falling diphthong: pai, céu, ou-vir, mui-to
}

export function syllableCuts(letters: string): number[] {
  const units = ptUnits(letters);
  // Nuclei as [first unit, last unit] of each vowel group that forms one syllable.
  const nuclei: Array<[number, number]> = [];
  for (let i = 0; i < units.length; i++) {
    if (!units[i].vowel) continue;
    const last = nuclei[nuclei.length - 1];
    if (last && last[1] === i - 1 && ptSameNucleus(units[i - 1].text, units[i].text, units.slice(i + 1)) && last[1] - last[0] < 2) {
      last[1] = i;
    } else {
      nuclei.push([i, i]);
    }
  }
  const cuts: number[] = [];
  for (let n = 1; n < nuclei.length; n++) {
    const from = nuclei[n - 1][1] + 1;
    const to = nuclei[n][0]; // consonant units are from..to-1
    const consonants = units.slice(from, to);
    let first: number; // unit index that starts the next syllable
    if (consonants.length <= 1) first = from;
    else {
      const lastTwo = consonants[consonants.length - 2].text + consonants[consonants.length - 1].text;
      first = PT_INSEPARABLE.has(lastTwo) ? to - 2 : to - 1;
    }
    cuts.push(first < to ? units[first].start : units[to].start);
  }
  return cuts;
}
