# Phase 6: finish

## Goal

The language pack system, offline use once models are downloaded, an accessibility pass and
documentation (BRIEF §12, Phase 6).

## Acceptance criteria

1. **Language packs** (BRIEF §10).
   - Each song language is a folder in `src/languages/<code>/` with:
     - its number words and syllable rules;
     - a pack entry naming its aligner, Whisper code, optional accuracy pack, detection words
       and lyrics-check data.
   - Shared code (aligner text, syllables, numbers, lyrics check) only dispatches through the
     pack.
   - Adding a language = a folder plus one line in `src/languages/index.ts`, documented step by
     step in `docs/LANGUAGES.md`.
   - A test checks that every registered pack is complete and that its models exist in
     models.json.
2. **Song languages setting.**
   - The user picks the languages they sing in.
   - Language detection and the lyrics language menu offer only those, plus a song's current
     language.
   - The offline download fetches only the models those languages need.
3. **Offline use.**
   - The service worker caches the app (pages, scripts, styles, WASM, workers) at install time
     and serves it offline, still adding the cross-origin isolation headers.
   - Once its models are on the device, the app opens, plays the library, and adds and
     processes new songs with no network.
   - A Settings card lists the models this device and these languages need, with sizes and
     on-device status, and downloads them ahead of time with progress.
   - Offline, the app says so: LRCLIB search is disabled with a note, and processing that would
     need a download explains why it cannot start instead of failing mid-way.
4. **Accessibility.**
   - An automated check (axe-core, test-only dependency) runs on every screen, in light and dark
     mode and in both interface languages, with no violations.
   - There is a skip link and landmarks.
   - Everything works by keyboard, with visible focus.
   - Reduced motion is respected (Phase 3).
5. **Documentation.**
   - The README gains a user guide (adding songs, lyrics, playing, editing, offline, privacy,
     devices and limits) and developer notes.
   - `docs/ARCHITECTURE.md` describes the pipeline, storage, workers, models and service worker.
   - MODELS.md and DECISIONS.md are current.
6. **Tests.**
   - Unit tests pass.
   - The app smoke test and an offline smoke test pass: cache, go offline, reload, play a song,
     add and process a new song offline.
   - The accessibility check passes.
   - CI passes and `main` deploys.

## What was verified (2026-12-03)

**Setup:** headless Chromium on Linux, 4 cores, no GPU, so the app picked the CPU tier. Input:
the self-made 20 s fixture. Nothing in this phase was tried on a phone yet.

**Checks run:**
- `npm test`: 266 unit tests, including the language-pack completeness test.
- `npm run smoke:offline`, `npm run a11y`, `npm run smoke:app`, `npm run smoke:check` and
  `npm run smoke`: every check passed.

| # | Criterion | Status |
|---|---|---|
| 1 | Language packs | Verified: en and pt-BR moved to `src/languages/<code>/`; shared code dispatches through the pack; the completeness test checks fields, Whisper code, aligner in models.json, numbers, syllables and detection for every pack. Writing it found a crash of the English syllabifier on words without vowels ("hmm"), now fixed. How to add a language: docs/LANGUAGES.md |
| 2 | Song languages setting | Verified in code and in the offline test: the card lists the aligner "for English, Português (Brasil)". Detection and the lyrics menu use the setting; not tested with a single language chosen |
| 3 | Offline use | Verified: Settings → Use offline downloaded the app (13 files, 30 MB) and both models (422 MB, about 20–30 s here). With the server stopped and the network cut, the app reloaded, stayed cross-origin isolated, separated and synced a new song in 42 s, played it with synced lyrics, and played it again after another offline reload. LRCLIB search was disabled with a note. With the models removed, adding a song explained why it could not start, and re-syncing stopped at once with the reason. No requests left the device while offline |
| 4 | Accessibility | Verified: axe-core found no violations in 41 runs (every screen, light and dark, English and Portuguese, plus the add form and a failed sync). First fixed: four buttons whose visible text ("−5 s", "−50") was not part of their accessible name. Keyboard: skip link first, moves focus to the content; a new screen focuses its content; visible focus outline; the player started by Tab and Enter alone |
| 5 | Documentation | Done: README user guide and developer notes, docs/ARCHITECTURE.md, docs/LANGUAGES.md, MODELS.md (models per device tier), DECISIONS.md D38–D40 |
| 6 | Tests, CI, deploy | Verified: CI and the Pages deploy passed. On the live site, headless Chromium became isolated, cached the 13 app files (30 MB) and reloaded offline, still isolated, with the offline badge |

### Not verified here

- Offline use on a phone, and Safari's handling of the service worker's cache (iOS may clear
  data of sites not opened for weeks unless the app is added to the home screen).
- The "new version ready" bar: it needs a deployed site with an older worker installed. It
  should appear on devices that opened Canta before this deploy (their worker only added
  headers): reload once, and offline use starts from there.
- Downloading the speech model ahead (optional, for the lyrics check) and then using it offline.
- A screen reader. The automated check and keyboard checks are not a substitute.
