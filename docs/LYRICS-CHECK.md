# Lyrics check: compare the lyrics with what a speech model hears

## What it does

An optional check, started only by the user from the **Check lyrics against the audio** link
(Lyrics screen and player, route `#/check/<song id>`). A Whisper model transcribes what the
aligner hears (the vocal stem for karaoke songs, the original recording for lyrics-only songs).
Canta compares the transcript with the aligned lyrics and lists the places where they disagree.
The user settles each one:

- **Keep lyrics**: the lyrics were right (the model misheard).
- **Use what was heard**: the transcript was right.
- **Edit**: both were wrong; the user types the right words.
- **Dismiss** (minor differences only): not worth deciding; no label.

Decisions are staged on screen, with Undo, and written together by **Apply**: the records are
stored, the text changes go into the lyrics in one update (so alignment runs once), and the
normal pipeline re-aligns. Decisions that cannot be applied safely (`applyResolutions` reports
them as skipped: a repeated or changed line, overlapping edits) are not stored; the screen lists
them so the user can fix them on the Lyrics screen, and their conflicts stay open.

The transcript is a **checker, never the source** of lyrics (DECISIONS.md D26): speech models
mishear 20-45% of sung words. The user can always edit the lyrics freely on the Lyrics screen.

**Drafts.** A song without lyrics can get a draft from the same transcription: **Draft lyrics
from the audio** on the Lyrics screen fills the text box with the transcript, one line per
transcribed chunk, with a notice that a draft from singing has many wrong words. Nothing is saved
until the user presses **Save and sync**. A stored transcript is reused (no second run).

## Screen states

| State | Shown |
|---|---|
| No lyrics | A link to add them |
| Lyrics not aligned (timing missing, from LRCLIB line times, or failed) | "needs the lyrics synced first", no Start: the ordering relies on aligner confidences, which LRC timing does not have |
| Alignment running | "being synced", results return when it ends |
| No transcript | What it does, model picker with download size, Start; the last run's failure, cancellation or interruption if any |
| Running | Phase (download, load, listening), progress, time left, Cancel |
| Results | Agreement in words, a warning when the lyrics are probably of another version, the conflicts to review in time order, a collapsed group of minor differences, Apply, Run again (any model), Delete transcript |

Each conflict shows its time, the lyrics line with the disputed words marked (a `+` where heard
words would be inserted), what was heard, and **Play this part** (1.5 s before to 1.5 s after,
from the vocal stem when there is one, else the original).

## The job

`src/core/transcription.ts`. Never part of the pipeline: `pendingStages` does not include it,
and its state lives in `Song.transcription`, outside `Song.stages`, so a failed, cancelled or
interrupted check never changes whether a song is ready, playable or failed. It reuses the
processor's pieces: its job-state shape, progress phases, `runStage` (a fresh worker, terminated
afterwards) and AbortSignal cancellation. A page kill leaves `running`, which start-up turns
into `interrupted` (`recoverInterrupted`); nothing restarts by itself (D22).

- One transcription at a time, and none while songs are being processed (two models at once do
  not fit a phone). Karaoke songs need their vocal stem first.
- Audio: `processor.alignerAudio` (mono 16 kHz); the buffer is transferred to the worker, so the
  page does not keep the decoded song.
- Whisper language: `en`, or `pt` for `pt-BR`.

## Data stored

**Transcript** (`transcript` file next to `timing` in the song library, `src/check/transcript.ts`):

```json
{ "version": 1, "modelId": "whisper-base-q8", "backend": "wasm", "language": "en",
  "whisperLanguage": "en", "audio": "original", "rawWords": 17,
  "words": [{ "text": " The", "start": 2.0, "end": 2.2 }],
  "chunks": [{ "start": 0, "end": 20 }], "createdAt": 1764670000000 }
```

`words` have been through the loop filter (`derep`). The transcript depends only on the audio:
new lyrics and re-alignment keep it, so conflicts are recomputed without transcribing again.
Deleting the song deletes it.

**Corrections** (`canta-corrections` IndexedDB database, store `resolutions`, keyed by `id`,
index `songId`; `src/core/corrections.ts`): one `Resolution` record per decision
(`src/check/resolutions.ts`): song id, time, language, transcriber and aligner model ids, lyrics
source, conflict kind, audio span, position in the lyrics, the lyrics words, the heard words with
times, the choice, the final text, the 12 classifier features and the score shown. Words, times
and numbers only, no audio. A separate database so the song library's schema never changes for
it. Records are **kept when a song is deleted**.

**Calibration model**: kept in memory only (`src/core/calibration.ts`), trained at app start
and after each Apply from all records (milliseconds).

## Export

Settings → **Export corrections** downloads `canta-corrections-YYYY-MM-DD.json`:

```json
{ "schema": "canta-corrections", "schemaVersion": 1, "exportedAt": "2026-12-02T12:00:00.000Z",
  "app": { "name": "Canta", "version": "0.0.1", "commit": "abc1234" },
  "records": [ /* Resolution */ ], "calibration": { /* CalibrationModel */ } }
```

With the song's audio, each record pairs an audio span with verified text: training data for
later. **Delete all corrections** asks first.

## Calibration

`src/check/calibrate.ts`: logistic regression over the conflict features, predicting P(the lyrics
are wrong here). It orders nothing by itself; `rank` splits the pending conflicts into "review"
(by time) and "minor" (vocables only, or below 15%). Until 30 labelled decisions with both labels
exist, `train` returns the hand-set prior (D30). Settings says which is in use.

## Settled conflicts after re-alignment

A conflict id hashes the start rounded to 1 s, and re-alignment can move a start across a second.
`pendingConflicts` therefore also treats a conflict as settled when a decision has the same kind,
the same normalised heard words, the same normalised lyrics words (or the decision's final text),
and a start within 3 s (`SETTLED_TOLERANCE_SECONDS`). Repeats of a chorus are further apart than
that, so a decision on one repeat does not hide another.

## Model per device

`src/core/transcriber.ts`, automatic by default; Settings → **Speech model** overrides it with
any Whisper entry of models.json this device can run (shown with its download size).

| Device | Model | Backend | Download |
|---|---|---|---|
| WebGPU with `shader-f16` (not iOS) | `whisper-turbo-q4f16` | WebGPU | 566 MB |
| WebGPU without `shader-f16` | `whisper-small-fp32-q4` | WebGPU | 589 MB |
| Desktop without WebGPU | `whisper-small-q8` | WASM | 252 MB |
| iPhone / iPad (any), other phones without WebGPU, devices reporting < 4 GB | `whisper-base-q8` | WASM | 80 MB |

iOS always gets base: Safari kills a page well below 2 GB, turbo needed 1.97 GB on an iPhone 16e
(reports/On device sung lyrics transcription.md). An override runs on WebGPU when the model and
device allow it, else WASM.

**Download confirmation:** before a model's first download Canta asks, showing the size, on
phones and tablets always and on desktops for anything over 100 MB.

## Limits

- Accuracy depends on the model: turbo misheard about 21% of words on the pilot's hard songs,
  small 37%, with the loop filter. Base and tiny are worse. Most conflicts on a correct lyric are
  mishearings; the ordering learns that from the user's decisions.
- Whisper word times are about 0.3 s late; the conflict times come from the aligned lyrics when
  the lyrics have words there.
- Lyrics with a line repeated on several LRC time tags cannot be changed by Apply (skipped).
- Not measured on phones. Portuguese is untested.
- Only one transcription at a time; none while vocals are being removed.

## How to test

```bash
npm test                       # tests/check-*.test.ts
npm run fixture && npm run build && npm run smoke:check
```

`scripts/smoke-check.mjs` adds the fixture song in lyrics-only mode, drafts lyrics from the audio,
saves the fixture lyrics with "morning" changed to "evening" and "together" removed, waits for
alignment, runs the check with `whisper-base-q8` on WASM (`--model` to change it), resolves one
conflict with **Use what was heard** and one with **Keep lyrics**, applies, waits for
re-alignment, and checks the text, that the kept conflict stays settled, the two records in
`canta-corrections`, the Settings export, and that only Hugging Face was contacted. Whisper tiny
hears too little of the fixture's mix ("I'm already in the light, it's coming home. We're all
done."), so the test uses base.
