# Phase 2: lyrics by lookup or paste, plus alignment

## Goal

Give every song its lyrics, timed against the user's own recording, and show them in the player
with the words lighting up as they are sung. This phase has no transcription (DECISIONS.md D15),
so lyrics come from LRCLIB or the user. The optional lyrics check was added later
([LYRICS-CHECK.md](LYRICS-CHECK.md), DECISIONS.md D26 and D27).

## Acceptance criteria

1. **Getting lyrics.** From a song (right after adding it, or later from the player or library),
   the user can get lyrics three ways:
   - search LRCLIB inside the app: prefilled with title and artist, results ranked by how close
     their length is to the song's, and the user picks one;
   - open lrclib.net in a new tab;
   - paste or type them, plain or synced (LRC).

   Lyrics are never required to play a song.
2. **Song language.** Detected from the lyrics (English or Brazilian Portuguese) and editable.
   It selects the text normaliser: numbers become words ("1999" → "nineteen ninety-nine" /
   "mil novecentos e noventa e nove"), accents are kept for display and removed for the
   aligner. Section labels such as `[Chorus]` are not sung, so they are dropped.
3. **Alignment stage.**
   - Runs in the pipeline after separation, in a worker, with progress, time left and Cancel.
   - Aligns against the vocal stem in karaoke mode, or the original recording in lyrics-only
     mode.
   - Its result is saved, and it never re-runs separation.
   - Changing the lyrics re-runs alignment only.
   - Phones use 15 s aligner windows to bound memory.
4. **Timing document.** Saved per song: lines, each with words, each with start and end times.
   Words carry a confidence and an "edited by user" flag (always false until Phase 5).
   Syllables come in Phase 3.
5. **Graceful fallbacks.**
   - If alignment is interrupted or fails, the user can retry. With synced LRC lyrics, the user
     can instead use LRCLIB's line times, with a note that they may not match the recording.
   - Plain lyrics that are not aligned are shown without timing.
   - Interrupted alignment is never retried automatically (as D22).
6. **Player.**
   - Shows the current line large and the next line smaller. Words fill in as they are sung,
     with a smooth sweep across the current word.
   - Before the first line and in long instrumental gaps it shows a rest marker and the
     upcoming line.
   - Driven by the audio clock in `requestAnimationFrame` (no timers), readable from a few
     metres and on a phone, and respects reduced motion.
7. **Privacy.**
   - LRCLIB is contacted only when the user presses Search, and receives only the search words.
   - Network requests go only to Hugging Face (models) and LRCLIB.
8. **Tests.**
   - Unit tests: number words (en, pt-BR), language detection, lyrics cleaning, timing-document
     building (from alignment and from LRC), current-line lookup.
   - App smoke test: karaoke song → paste lyrics → align → lines shown at the right times;
     lyrics-only song with synced lyrics; LRCLIB search UI.
   - CI passes and `main` deploys.

## What was verified (2026-11-30)

**Setup:** headless Chromium 158 on Linux, 4 cores, no GPU, so the app picked the CPU tier.
Input: the self-made 20 s fixture: espeak-ng speech over synthesised music, with known line
starts at 2.0, 7.5 and 13.0 s.

**Checks run:**
- `npm test`: 77 unit tests.
- `npm run smoke:app`: every check passed.
- `npm run smoke`: the bench, with the new language parameter.

| # | Criterion | Status |
|---|---|---|
| 1 | LRCLIB search in the app (prefilled, ranked, pick), lrclib.net link, paste plain or LRC | Verified for search (8 results for "Sailing Christopher Cross"), Use, paste plain and paste LRC. The link is present but was not opened |
| 2 | Song language detected and editable; numbers, accents, section labels | Detection verified in the app (English). Numbers, accents and labels are covered by unit tests |
| 3 | Align stage: progress, cancel, saved, separation not repeated; lyrics change re-aligns only; 15 s windows on phones | Verified: lyrics saved *during* separation survived it and were aligned straight after; a lyrics-only song aligned on the original. Cancel uses the same path as separation. Phone windows are untested here |
| 4 | Timing document with lines → words, confidence, edited flag | Verified (stored as the `timing` file) |
| 5 | Fallbacks: retry, LRCLIB line timing, untimed lyrics, no automatic retry | Untimed display ("Syncing… %" with the plain lyrics) was seen in screenshots. LRC timing is covered by unit tests; the button was not clicked in a test |
| 6 | Player: current and next line, word sweep, rest marker, audio clock, readable on phone and desktop | Verified: line 1 at 0:03 with words filled up to the sung one; seeking to 7.9 s shows line 2; the intro shows ♪ and the first line as next. Screenshots at 390×844 (light) and 1280×800 (dark) |
| 7 | LRCLIB only on Search; network limited to Hugging Face and LRCLIB | Verified |
| 8 | Unit tests, app smoke test, CI, deploy | Verified locally; CI and the deploy run on push |

**Timings on this machine:**
- 20 s fixture, CPU tier: separation about 37 s, alignment about 24–30 s (MMS q4 on WASM).
- Line starts against the fixture: 20–60 ms in the app, as in the bench.

### Not verified here

- Real songs in the app. The bench result on "Sailing" (owner, M4 Max: "works very well")
  used the same aligner and text path, but not the app's new number and label handling.
- Brazilian Portuguese songs.
- Phones: the iPhone 11 lyrics-only path needs ~600–700 MB of WASM memory for the aligner, which
  is untested on the device.
- The iPhone silent-switch audio fix (pushed before Phase 2) has to be confirmed by the owner.
