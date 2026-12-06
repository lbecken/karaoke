# Canta

Canta is an open-source karaoke web app that runs entirely in your browser. You pick a song file
from your own device. Canta removes the lead vocal, takes the lyrics from a lookup or from you, works
out when each word is sung, and plays the instrumental with the lyrics in sync.

**Your audio never leaves your device.** There is no backend and no analytics. The only network
requests are model downloads from Hugging Face and, when you search for lyrics, a request to
LRCLIB that sends only your search words.

**App: https://lbecken.github.io/karaoke/** · Interface in English and Brazilian Portuguese.

## Status: Phase 6 (finish)

All phases of version 1 are built: vocal removal, lyrics search and sync, the bouncing ball, the
timing editor, song language packs, offline use and an accessibility pass. Transcription of songs
without lyrics moved after version 1 (DECISIONS.md D15); the optional lyrics check covers part of
it. What was verified, and on which devices, is in the phase notes:
[0](docs/PHASE0.md), [1](docs/PHASE1.md), [2](docs/PHASE2.md), [3](docs/PHASE3.md),
[5](docs/PHASE5.md), [6](docs/PHASE6.md). The original brief is [docs/BRIEF.md](docs/BRIEF.md).

## User guide

### Adding a song

Open **Add song** and pick an audio file from your device (any format your browser can play,
such as MP3, M4A or WAV), or drop it on the page. Canta reads the title and artist from the file.

- **Karaoke mode** (computers, and phones with WebGPU): Canta removes the lead vocal. The first
  time, it downloads the separation model (90–180 MB, depending on the device) and keeps it.
  A 4-minute song takes from about 30 seconds (a recent Mac) to several minutes (CPU only).
- **Lyrics-only mode** (phones without WebGPU, devices with little memory): the song plays as it
  is, with the lyrics in sync. You can choose it yourself in Settings.

Processing goes on while you use the rest of the app. If the page is closed in the middle, Canta
says so next time and lets you try again or switch to lyrics-only mode.

### Lyrics

While the vocals are removed, add the lyrics:

- **Search LRCLIB** inside the app (a free lyrics database). Check the language: LRCLIB sometimes
  has a translation instead of the original. **Search the web** opens a search in a new tab, so
  you can copy lyrics from a lyrics site.
- **Paste** lyrics, or open an `.lrc` file.

Canta then works out when each word is sung, against the separated vocal (or the whole song in
lyrics-only mode). It recognises the language among the **languages you sing in** (Settings):
English and Brazilian Portuguese today.

### Playing

The player shows the current and next line. Syllables fill as they are sung, a ball lands on
each one, and a 3-2-1 count-in appears before a line that follows a long instrumental break.

- **Guide vocal**: mix some of the original voice back in.
- **Lyrics timing**: if the lyrics run early or late (Bluetooth speakers add delay), move them
  in steps of 50 ms. The setting is kept.
- Keys: Space plays and pauses, ← and → jump 5 seconds. Headset and lock-screen controls are
  supported.

### Fixing the timing

**Edit timing** lists every line with its start time. Play a line, nudge it 0.1 s earlier or
later, or **tap along**: the song plays and you tap (or press Space) when each line starts.
Words the machine was least sure of are marked. Nothing is saved until **Save**, and undo is
available. Lines you timed by hand keep their timing when you later fix a word in the lyrics.

**Export .lrc** saves the timing with word tags, to keep or share; **Import .lrc** reads one back,
either aligned to your recording or with the file's own timing.

The optional **lyrics check** listens to the song with a speech model and shows where it hears
something different from the lyrics, for you to decide ([docs/LYRICS-CHECK.md](docs/LYRICS-CHECK.md)).

### Offline

Once Canta has what it needs on the device, it works with no internet: playing your songs, and
adding and processing new ones. **Settings → Use offline** lists what this device needs (the app,
the separation model, the aligner for your song languages) with sizes, and downloads it ahead
with progress. Offline, the header says so, and the lyrics search is turned off (paste or open
an `.lrc` instead). When a new version of Canta is ready, a bar offers to reload.

### Privacy

- Songs, stems, lyrics and timing are stored in your browser (IndexedDB) and never uploaded.
- Models come from Hugging Face at pinned versions and are checked against known checksums.
- The lyrics search sends only the words you search for to LRCLIB, and only when you press
  **Search**.
- No accounts, no cookies, no analytics.

### Devices and limits

- **Best:** a computer whose browser has WebGPU. Tested on a MacBook (M4 Max); in headless
  Chromium without a GPU it runs on the CPU, slowly. Other browsers are not tested yet.
- **Phones:** iPhones without WebGPU (iOS before 26) and low-memory phones get lyrics-only mode,
  because separation needs more memory than the browser allows. Android phones with WebGPU
  (Chrome) can run karaoke mode; not yet tested on a real Android phone.
- **Storage:** each song keeps the original file plus two compressed stems; models take
  240–420 MB (MODELS.md).
- **Alignment** follows the lyrics in order. Choirs and overlapping voices can confuse it; the
  timing editor fixes those lines.
- **Song languages:** English and Brazilian Portuguese. Adding one is a folder of rules
  ([docs/LANGUAGES.md](docs/LANGUAGES.md)).

## Development

Requires Node 22.

```bash
npm ci
```

```bash
npm run dev        # http://localhost:5173/ (app) and /bench/; sends COOP/COEP for multi-threaded WASM
```

```bash
npm test           # unit tests (Vitest)
```

```bash
npm run build      # typecheck + production build into dist/
```

Browser smoke test (headless Chromium, needs Playwright, espeak-ng and ffmpeg). It builds a
self-made 20 s test song, runs all three stages, checks that the only external requests went to
Hugging Face, and compares aligned line starts with the known ones:

```bash
npm run fixture && npm run build && npm run smoke -- --backend wasm --verbose
```

Add `--webgpu-flags --backend webgpu` to use Chromium's software WebGPU adapter (checks that the
code works; its speed means nothing).

The app smoke test covers add song → remove vocals → lyrics → play, the ball and offset, the
timing editor, an interrupted run, lyrics-only mode, the language switch and deleting. The offline
smoke test downloads for offline use, cuts the network, then reloads, adds, processes and plays.
The accessibility check runs axe-core on every screen (light and dark, both languages) and checks
the keyboard path. The browser check covers stem compression timing:

```bash
npm run build && npm run smoke:app
```

```bash
npm run smoke:offline
```

```bash
npm run a11y
```

```bash
npm run check:browser
```

## Deployment

`.github/workflows/deploy-pages.yml` tests, builds and publishes `dist/` on every push to `main`.
`.github/workflows/ci.yml` tests and builds every branch and pull request.

One-time setup: on GitHub, open **Settings → Pages → Build and deployment** and set **Source** to
**GitHub Actions**.

GitHub Pages cannot send the headers needed for cross-origin isolation, so `public/sw.js` adds
them; it also caches the app for offline use (see [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)).
The first visit reloads the page once.

### Developer notes

- How the pieces fit: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Why: [DECISIONS.md](DECISIONS.md).
- Models and their licences: [MODELS.md](MODELS.md) and [models.json](models.json). A new model
  needs a pinned revision, sizes and SHA-256 there.
- Adding a song language: [docs/LANGUAGES.md](docs/LANGUAGES.md). Adding an interface language: a
  dictionary in `src/app/i18n.ts` (a test checks every key is translated).
- Test audio is self-made (`npm run fixture`). Never commit songs or lyrics you do not own.

## Repository layout

```
index.html              the app (React), entry src/app/main.tsx
bench/index.html        Phase 0 benchmark page
models.json             manifest of every downloadable model (revision, size, sha256, licence)
public/sw.js, coi.js    service worker: cross-origin isolation and offline cache
src/app/                React app: screens, i18n (en, pt-BR), context, router
src/core/               tiers, tag reading, stem codec, IndexedDB library, song state, processor, lyrics-check state
src/player/             StemPlayer (Web Audio) and timing helpers
src/audio/              decoding, resampling, loudness segmentation, PCM helpers
src/separation/         FFT and HTDemucs host-side DSP (STFT, iSTFT, overlap-add)
src/align/              CTC Viterbi forced alignment, lyrics normalisation, windowing
src/lyrics/             lyrics cleaning, LRC, LRCLIB client, numbers, syllables, timing, editor
src/languages/          one pack per song language (en, pt-BR)
src/check/              optional lyrics check
src/lib/                onnxruntime-web setup, model download cache
src/metrics/            capability detection and memory probes
src/workers/            one Web Worker per stage: separate, transcribe, align
src/bench/              benchmark page controller and report
tests/                  unit tests; tests/browser/ pages for browser-only checks
scripts/                fixture generator, smoke tests, browser checks
docs/                   brief, phase notes, architecture, languages, lyrics check
```

## Licence

Code: MIT, see [LICENSE](LICENSE). Models have their own licences, listed in [MODELS.md](MODELS.md).
The forced-alignment model (MMS) is **CC-BY-NC 4.0, non-commercial only**.

## Your responsibility

Canta processes files and lyrics that you provide. You are responsible for having the right to use
them. Canta does not include or distribute any songs or lyrics. (This note is not legal advice.)
