# Phase 1: separation and playback

## Goal

A first real app: add a song from the device, remove its vocals on the device, keep it in a
library, and play the instrumental with a guide-vocal slider. Lyrics come in Phase 2.

## Acceptance criteria

1. **App shell.** The site root is a React app with four screens: Library, Add song (including
   processing), Player and Settings. The Phase 0 benchmark stays at `/bench/`.
2. **Adding a song.**
   - Pick a file, or drop it on the page.
   - Title and artist are read from the file's tags (MP3 ID3, M4A/MP4, FLAC). If there are none,
     the file name is used. Both can be edited.
   - The duration is shown before processing starts.
3. **Device tier.** Chosen automatically from the device's capabilities and the Phase 0 data,
   and can be overridden in Settings.
   - Devices that cannot remove vocals get **lyrics-only mode**: the original song is kept and
     played. The app says why. It does not crash or refuse.
4. **Downloads.** The size still to download is shown before processing. Phones and tablets ask
   for confirmation. Models are cached, and persistent storage is requested.
5. **Pipeline.** Processing is an explicit sequence of stages. Each stage:
   - shows progress and an estimate of the time left;
   - can be cancelled;
   - saves its output, so a reload never repeats a finished stage.
6. **Crashes.** If the page dies during processing (for example, out of memory on a phone), the
   next visit says so. It offers **Try again** or **Use lyrics-only mode**, and never retries
   automatically in a loop.
7. **Library.**
   - Songs are stored on the device in IndexedDB: metadata, the original file, and the
     instrumental and vocal stems.
   - Stems are compressed as Opus via WebCodecs where the browser supports it, otherwise as
     16-bit PCM.
   - The library shows each song's size and the total storage used, and songs can be deleted.
8. **Player.**
   - Plays the instrumental with a guide-vocal volume slider, or the original in lyrics-only
     mode.
   - Play/pause, a seek bar, and skip back/forward 5 s.
   - Driven by `AudioContext.currentTime`, corrected for output latency.
9. **Language.** The interface is in English and Brazilian Portuguese. It follows the browser
   language by default and can be changed in Settings.
10. **Usability.**
    - Works one-handed on a phone and readable on a large screen.
    - Can be operated by keyboard, has visible focus, passes contrast checks, and respects
      reduced motion.
11. **Privacy.** No network requests other than the app itself and Hugging Face model
    downloads.
12. **Tests.**
    - Unit tests cover tier choice, tag parsing, the stem container, the pipeline state
      machine and the i18n dictionaries.
    - A browser smoke test runs add song → process → library → play, plus the interrupted-run
      and lyrics-only paths.
    - CI passes and `main` deploys to Pages.

## Out of scope here

Lyrics (Phase 2), the bouncing ball and offset (Phase 3), the editor and LRC files (Phase 5),
offline use (Phase 6), and transcription (moved after v1, DECISIONS.md D15).

## What was verified (2026-11-29)

**Setup:** headless Chromium 158 on Linux, 4 cores, no GPU, so the app picked the CPU tier
(`demucs-fp32` on WASM). Input: the self-made 20 s fixture (`npm run fixture`).

**Checks run:**
- `npm test`: 65 unit tests.
- `npm run smoke:app`: every check passed.
- `npm run check:browser`: stem timing.
- `npm run smoke`: the bench still works after the refactor.

| # | Criterion | Status |
|---|---|---|
| 1 | App shell, four screens, bench still at `/bench/` | Verified |
| 2 | Pick or drop a file; title and artist from ID3 tags, else the file name; duration shown | Verified for pick, drop, ID3 and file name. MP4, FLAC and Ogg tags are covered by unit tests only |
| 3 | Automatic tier, Settings override, lyrics-only with a reason | Verified for the CPU tier and lyrics-only. The WebGPU tiers are covered by unit tests only, because there is no GPU here |
| 4 | Download size shown; confirmation on phones; cache; persistent storage | Size shown and verified. Phone confirmation is untested: it only appears on phones with WebGPU |
| 5 | Stages with progress, time left and Cancel; finished stages saved | Verified |
| 6 | Interrupted run reported, Try again or lyrics-only, no automatic retry | Verified with a page reload mid-run. A real out-of-memory kill is untested |
| 7 | Library on the device; Opus stems; sizes, storage use, delete | Verified: Opus, about 340 kB per stem for 20 s |
| 8 | Player: guide vocal, play/pause, seek, ±5 s, audio clock | Verified for playback, +5 s, Space and the guide slider in karaoke mode |
| 9 | English and pt-BR, browser default, switch in Settings | Verified for the switch. Detection is covered by unit tests |
| 10 | One-handed phone layout, keyboard, focus, contrast, reduced motion | Checked by screenshots at 390×844 in light and dark mode, plus keyboard checks. There was no audit with assistive technology |
| 11 | Only Hugging Face contacted | Verified |
| 12 | Unit tests, smoke tests, CI, deploy | Verified locally; CI and the Pages deploy run on push |

### Timings on this machine (CPU tier, 20 s fixture)

Processing took 41–43 s end to end: decoding, separation, Opus encoding and saving. That is in
line with the bench's separation time for the same model on this machine (38–51 s).

### Not verified here

- The WebGPU tiers inside the app: the same worker and models as the bench, which ran on the
  owner's M4 Max.
- Safari, Firefox and phones. The iPhone 11 on iOS 18.7 will get lyrics-only mode
  automatically (no WebGPU).
- Real songs. Owner check: add a song on the Mac and play it.
