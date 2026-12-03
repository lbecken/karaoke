# Phase 3: bouncing ball

## Goal

Show singers exactly when each syllable starts: a ball lands on every syllable at its onset and
hops between them, with a count-in after long instrumental breaks, and an offset control for
speakers that add delay (Bluetooth).

## Acceptance criteria

1. **Syllables.**
   - Words are split into syllables by per-language rules: English (heuristic: vowel groups,
     silent *e*, *-le*, *-ed*, *-es*, *-ing*, consonant clusters and digraphs) and Brazilian
     Portuguese (normative rules: digraphs, inseparable clusters, diphthongs, hiatus, accents).
   - The syllables of a word always join back to exactly the displayed word.
   - Unit tests cover lists of common lyric words in both languages.
2. **Syllable timing.**
   - Each syllable's onset is taken from the aligner's character timings: the start of its first
     aligned letter.
   - Where there are no character timings (LRC fallback timing, songs synced before Phase 3),
     onsets are spread across the word by syllable length.
   - The timing document stores syllables (version 2); version 1 documents are upgraded when
     loaded.
3. **Ball.**
   - The ball lands on each syllable at its onset and travels in a parabolic arc between onsets.
   - The hop height grows with the gap between onsets, up to a cap.
   - It is driven by `AudioContext.currentTime` (corrected for output latency and the user
     offset) inside `requestAnimationFrame`, never timers.
   - The ball's path maths are pure functions with unit tests.
4. **Lines and count-in.**
   - When lines follow closely, the next line takes over shortly before its first syllable, and
     the ball hops onto it.
   - After a long instrumental gap the ball waits; then a short count-in (3, 2, 1 with a hop on
     each count) leads into the next line, landing on its first syllable at its onset.
5. **Offset control.**
   - A global offset in milliseconds, for Bluetooth or other delayed speakers, in Settings and
     in the player.
   - Saved on the device and applied to highlighting and the ball. Positive values make the
     lyrics later.
6. **Reduced motion.** With `prefers-reduced-motion`, the ball does not arc: a marker moves from
   syllable to syllable, and the count-in shows numbers only.
7. **Tests.**
   - Unit tests: syllabifiers, syllable timing, ball path, count-in schedule, line switching.
   - App smoke test: the ball is over the right syllable at known times on the fixture, and the
     offset setting shifts the highlight.
   - CI passes and `main` deploys.

## What was verified (2026-12-03)

**Setup:** headless Chromium 158 on Linux, 4 cores, no GPU, so the app picked the CPU tier.
Input: the self-made 20 s fixture.

**Checks run:**
- `npm test`: 254 unit tests.
- `npm run smoke:app`, `npm run smoke:check` and `npm run smoke`: every check passed.

| # | Criterion | Status |
|---|---|---|
| 1 | Syllables per language; they join back to the word | Verified: 45 Portuguese and 45 English test words. English is a heuristic; the rules and exceptions are in D31 |
| 2 | Syllable onsets from the aligner's letters, proportional fallback, timing v2, v1 upgrade | Verified: the fixture's "morning" was timed *morn* 2.20 s, *ing* 2.50 s. Fallback and upgrade are covered by unit tests |
| 3 | Ball lands at onsets, flies a parabola, height grows with the gap up to a cap, audio clock | Verified in the browser: at the onset of *ing* the ball sat on the syllable's centre (x 383 vs 383 px, at rest); 0.1 s before, it was 31 px up. The path maths have unit tests |
| 4 | Next line early after short gaps; rest and 3-2-1 count-in after long gaps | Count-in seen on screen (a timing file edited to add a 6 s gap showed "2" with the ball parked). The schedule has unit tests |
| 5 | Offset in Settings and the player, saved, positive = later | Verified: +1000 ms turned line 2 at 7.4 s into the rest before it, and Reset restored it |
| 6 | Reduced motion: no flight | Verified: mid-hop, the ball stayed on the syllable it had reached |
| 7 | Tests, CI, deploy | Verified locally; CI and the deploy run on push |

### Not verified here

- Real songs.
- How the English heuristic does on a full song's words.
- Brazilian Portuguese on a real recording.
- Frame rate on phones.
- Whether the count-in thresholds (3.5 s gap, 3 s count-in) feel right musically. The
  count-in is not tied to the song's tempo.
