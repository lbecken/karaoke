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
