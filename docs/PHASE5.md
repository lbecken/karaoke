# Phase 5: lyrics editor

## Goal

Make fixing what the machine got wrong fast: the user fixes words, the machine fixes timing,
and the rare line the aligner misplaces can be set by hand. Corrections can be shared as `.lrc`
files. (Phase 4, transcription, moved after v1: DECISIONS.md D15; the optional lyrics check of
D26–D30 covers part of it.)

## Acceptance criteria

1. **Text editing.**
   - The lyrics stay editable as plain text, and pasted lyrics replace them all.
   - Saving re-runs alignment automatically against the stored vocal stem (or the original in
     lyrics-only mode), never separation. *Existing since Phase 2; kept.*
2. **Timing editor** (`#/edit/<song>`). It lists the lines with their start times. For each
   line it offers:
   - **Play** (that line's snippet of the vocal stem, or the original in lyrics-only mode);
   - **earlier/later** nudges of 0.1 s;
   - a mark on words the aligner was least sure of, with a legend.
3. **Tap along.**
   - Starting from a chosen line, the song plays from a few seconds before it. The user taps
     (button or Space) when each line starts.
   - Each tap moves that line to the tapped time and keeps its internal word and syllable timing.
     The previous line is shortened if it would overlap.
   - Taps are compensated for the lyrics offset (D34). Undo is available, and nothing is saved
     until **Save**.
4. **Edits survive re-alignment.**
   - Hand-timed lines are marked edited.
   - When the text changes elsewhere and alignment runs again, unchanged edited lines keep
     their hand-set timing.
5. **`.lrc` export.**
   - Exports the timing as an LRC file with line tags and enhanced word tags
     (`[mm:ss.xx]<mm:ss.xx>word <mm:ss.xx>word`), plus title and artist tags.
   - Downloaded on the device; nothing is uploaded.
6. **`.lrc` import.**
   - A plain or synced LRC file replaces the lyrics and is aligned as usual.
   - A file with word tags can instead be used as is ("use the file's timing"), for sharing
     corrections of the same recording.
7. **Tests.**
   - Unit tests: LRC writing and reading with word tags (round trip), line shift and nudge,
     tap-along application, merging edited lines after re-alignment, low-confidence selection.
   - App smoke test: nudge, tap along, save, export (file content checked), import with the
     file's timing, and a text edit that keeps a hand-timed line.
   - CI passes and `main` deploys.

## What was verified (2026-12-03)

**Setup:** headless Chromium 158 on Linux, 4 cores, no GPU, so the app picked the CPU tier.
Input: the self-made 20 s fixture.

**Checks run:**
- `npm test`: 262 unit tests.
- `npm run smoke:app`, `npm run smoke:check` and `npm run smoke`: every check passed.

| # | Criterion | Status |
|---|---|---|
| 1 | Text editing; saving re-aligns, never re-separates | Verified: a word changed in line 1 re-aligned. Separation stayed done; only alignment is pending after a text change, by design (D23) |
| 2 | Timing editor: lines with times, play a line, nudge, unsure words marked | Verified: nudge +0.2 s saved exactly; Play line highlighted its line and stopped at its end; unsure words shown in screenshots |
| 3 | Tap along with Space or a button, offset-compensated, undo, save | Verified with Space: a tap 0.4 s after line 3's old start moved it 0.29 s (the rest is audio start-up and output latency). Undo verified on a nudge. Offset compensation is by design (taps read the lyrics clock, D34) and was not tested with a non-zero offset |
| 4 | Hand timing survives re-alignment | Verified: lines 2 and 3 kept their hand-set starts exactly after line 1's text changed |
| 5 | Enhanced LRC export | Verified: `Canta Fixture Band - Morning Light.lrc` with title tag, 3 timed lines and word tags |
| 6 | LRC import, plain or with the file's timing | Verified: the exported file shifted 1 s later was imported with its own timing (line 2 at +1.00 s). Plain import uses the normal lyrics path |
| 7 | Tests, CI, deploy | Verified locally; CI and the deploy run on push |

### Not verified here

- Tapping along on a phone (touch latency).
- Real songs with choirs.
- Leaving the editor with unsaved changes inside the app: only page unload asks, not
  in-app navigation.
