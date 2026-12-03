/**
 * English syllables: a heuristic, because English spelling has no reliable rules. Vowel groups
 * are nuclei; a final silent e, silent -ed and -es are not; -le after a consonant and -ing are
 * syllables; one consonant between vowels starts the next syllable, two are split unless they
 * form a cluster such as "pr" or a digraph such as "th". A short exception list covers common
 * lyric words the rules get wrong (DECISIONS.md D31).
 */

const EN_VOWELS = 'aeiouy';
const EN_ONSET_CLUSTERS = new Set(['bl', 'br', 'cl', 'cr', 'dr', 'fl', 'fr', 'gl', 'gr', 'pl', 'pr', 'tr', 'wr', 'thr', 'shr', 'chr', 'phr', 'str', 'spr', 'scr', 'spl']);
const EN_DIGRAPHS = ['tch', 'ch', 'sh', 'th', 'ph', 'wh', 'gh', 'ck', 'qu'];
const EN_COMPOUND_HEADS = ['some', 'every', 'any', 'no', 'when', 'what', 'where'];
const EN_COMPOUND_TAILS = ['thing', 'one', 'body', 'where', 'time', 'times', 'how', 'way', 'ever', 'day', 'more'];

/** Common lyric words the rules get wrong (letters only, lowercase). */
const EN_EXCEPTIONS: Record<string, string[]> = {
  maybe: ['may', 'be'],
  nothing: ['noth', 'ing'],
  every: ['ev', 'ery'],
  evening: ['eve', 'ning'],
  beautiful: ['beau', 'ti', 'ful'],
  heaven: ['heav', 'en'],
  people: ['peo', 'ple'],
  different: ['dif', 'fer', 'ent'],
  forever: ['for', 'ev', 'er'],
  together: ['to', 'geth', 'er'],
  being: ['be', 'ing'],
  idea: ['i', 'de', 'a'],
  lion: ['li', 'on'],
  quiet: ['qui', 'et'],
  science: ['sci', 'ence'],
  fire: ['fire'],
  hour: ['hour'],
  our: ['our'],
  flower: ['flow', 'er'],
  power: ['pow', 'er'],
  everybody: ['ev', 'ery', 'bod', 'y'],
  river: ['riv', 'er'],
  never: ['nev', 'er'],
  ever: ['ev', 'er'],
  over: ['o', 'ver'],
  baby: ['ba', 'by'],
  lady: ['la', 'dy'],
  only: ['on', 'ly'],
  little: ['lit', 'tle'],
  music: ['mu', 'sic'],
  money: ['mon', 'ey'],
  very: ['ver', 'y'],
  city: ['cit', 'y'],
  sorry: ['sor', 'ry'],
  body: ['bod', 'y'],
  story: ['sto', 'ry'],
  memory: ['mem', 'o', 'ry'],
  memories: ['mem', 'o', 'ries'],
  family: ['fam', 'i', 'ly'],
  paradise: ['par', 'a', 'dise'],
  tranquility: ['tran', 'quil', 'i', 'ty'],
  miracle: ['mir', 'a', 'cle'],
  miracles: ['mir', 'a', 'cles'],
  innocence: ['in', 'no', 'cence'],
  symphony: ['sym', 'pho', 'ny'],
  reverie: ['rev', 'er', 'ie'],
  fantasy: ['fan', 'ta', 'sy'],
  serenity: ['se', 'ren', 'i', 'ty'],
  sanity: ['san', 'i', 'ty'],
  canvas: ['can', 'vas'],
};

function enNucleusLetters(letters: string): boolean[] {
  return [...letters].map((c, i) => {
    if (c !== 'y') return EN_VOWELS.includes(c);
    if (i === 0) return false; // you, yes
    return true; // my, baby, play (joins the vowel before)
  });
}

function enCuts(letters: string): number[] {
  const n = letters.length;
  const vowel = enNucleusLetters(letters);
  // Vowel groups.
  let groups: Array<[number, number]> = [];
  for (let i = 0; i < n; i++) {
    if (!vowel[i]) continue;
    const last = groups[groups.length - 1];
    if (last && last[1] === i - 1) last[1] = i;
    else groups.push([i, i]);
  }
  if (groups.length === 0) return []; // hmm, shh, brr
  // "ia"/"io" are two syllables except in -tion, -sion, -cial, -cious, -gion style endings.
  const split: Array<[number, number]> = [];
  for (const [a, b] of groups) {
    const g = letters.slice(a, b + 1);
    const before = letters[a - 1] ?? '';
    if ((g === 'ia' || g === 'io' || g === 'iu') && !'tscxg'.includes(before)) {
      split.push([a, a], [a + 1, b]);
    } else split.push([a, b]);
  }
  groups = split;
  // -ing (going, flying, singing) is its own syllable, and the consonants before it stay with
  // the stem: morn-ing, sail-ing (sung that way, not mor-ning).
  const ingAt = letters.endsWith('ing') && n > 4 ? n - 3 : -1;
  if (ingAt > 0) {
    const last = groups[groups.length - 1];
    if (last[0] < ingAt && last[1] >= ingAt) {
      groups[groups.length - 1] = [last[0], ingAt - 1];
      groups.push([ingAt, ingAt]);
    }
  }
  // Pronounced -ed after t/d: want-ed, need-ed.
  const edAt = letters.endsWith('ed') && n > 4 && 'td'.includes(letters[n - 3]) ? n - 2 : -1;
  // Silent endings: final e (not -le after a consonant, not ee/ie/ye/oe), -ed (not after t/d),
  // -es (not after s, x, z, ch, sh, ce, ge).
  const last = groups[groups.length - 1];
  const lastText = letters.slice(last[0], last[1] + 1);
  const end = letters.slice(last[1] + 1);
  const beforeLast = letters[last[0] - 1] ?? '';
  const consonantLe = letters.endsWith('le') && !vowel[n - 3];
  // r or l after a consonant keeps -ed sounding: hun-dred, sa-cred.
  const clusterEd = 'rl'.includes(beforeLast) && !vowel[last[0] - 2];
  if (groups.length > 1 && lastText === 'e') {
    if (end === '' && !consonantLe) groups.pop();
    else if (end === 'd' && !'td'.includes(beforeLast) && !clusterEd) groups.pop();
    else if (end === 's' && !(consonantLe || 'sxz'.includes(beforeLast) || ['ch', 'sh', 'ce', 'ge'].some((d) => letters.slice(last[0] - 2, last[0]) === d) || 'cg'.includes(beforeLast))) groups.pop();
  }
  if (groups.length <= 1) return [];

  const cuts: number[] = [];
  for (let k = 1; k < groups.length; k++) {
    const from = groups[k - 1][1] + 1;
    const to = groups[k][0];
    const cons = letters.slice(from, to);
    if (to === ingAt || to === edAt) cuts.push(to); // morn-ing, want-ed
    else if (cons.length === 0) cuts.push(to);
    else if (cons.length === 1) cuts.push(from); // V-CV: ba-by, mu-sic
    else {
      // Digraphs act as one consonant: "ck" closes the syllable, the others start the next.
      const digraph = EN_DIGRAPHS.find((d) => cons === d || cons.endsWith(d));
      if (digraph === 'ck' && cons === 'ck') cuts.push(to);
      else if (digraph && cons === digraph) cuts.push(from); // fa-ther, mo-ther
      else if (EN_ONSET_CLUSTERS.has(cons.slice(-3)) && cons.length > 3) cuts.push(to - 3);
      else if (cons.length >= 3 && ['st', 'sp', 'sk', 'sc'].includes(cons.slice(-2))) cuts.push(to - 2); // mon-ster
      else if (EN_ONSET_CLUSTERS.has(cons.slice(-2))) cuts.push(to - 2); // a-pril, hun-dred
      else if (digraph && digraph !== 'ck' && cons.endsWith(digraph)) cuts.push(to - digraph.length); // an-them
      else cuts.push(to - 1); // VC-CV: sis-ter, mon-ster
    }
  }
  return cuts;
}

export function syllableCuts(letters: string): number[] {
  const exception = EN_EXCEPTIONS[letters];
  if (exception) {
    const cuts: number[] = [];
    let at = 0;
    for (const part of exception.slice(0, -1)) cuts.push((at += part.length));
    return cuts;
  }
  for (const head of EN_COMPOUND_HEADS) {
    const tail = letters.slice(head.length);
    if (letters.startsWith(head) && EN_COMPOUND_TAILS.includes(tail)) {
      return [...syllableCuts(head), head.length, ...syllableCuts(tail).map((c) => c + head.length)];
    }
  }
  return enCuts(letters);
}
