/**
 * Turns pasted or downloaded lyrics into the lines Canta sings: plain or synced (LRC), minus
 * things that are not sung, such as section labels ("[Chorus]", "[Verse 2: Name]") and repeat
 * markers ("x2"). Lines in parentheses are kept: they are usually backing vocals that are sung.
 */

import { parseLrc, type LrcLine } from './lrc';

const SECTION = /^\[[^\]]*\]$/;
const REPEAT = /\s*[([]?\s*(?:[x×]\s*\d+|\d+\s*[x×])\s*[)\]]?\s*$/i;

export interface CleanLyrics {
  lines: LrcLine[];
  synced: boolean;
}

export function cleanLyrics(text: string): CleanLyrics {
  const doc = parseLrc(text);
  const lines: LrcLine[] = [];
  for (const line of doc.lines) {
    const t = line.text.trim();
    if (SECTION.test(t)) continue;
    const without = t.replace(REPEAT, '').trim();
    if (!without || !/[\p{L}\p{N}]/u.test(without)) continue;
    lines.push({ ...line, text: without });
  }
  return { lines, synced: doc.timed && lines.some((l) => l.time !== undefined) };
}
