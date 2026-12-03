# Canta

Canta is an open-source karaoke web app that runs entirely in your browser. You pick a song file
from your own device. Canta removes the lead vocal, finds or transcribes the lyrics, works out when
each word is sung, and plays the instrumental with the lyrics in sync.

**Your audio never leaves your device.** There is no backend. The only network requests are model
downloads from Hugging Face and, later, an optional lyrics lookup that sends only title, artist
and duration.

## Status: Phase 5 (lyrics editor)

- **App:** **https://lbecken.github.io/karaoke/**
  - Add a song from your device. Canta removes the vocals on the device and keeps the song in
    a library.
  - Find the lyrics on LRCLIB inside the app, or paste them. Canta times every word against
    the recording.
  - The player shows the current and next line. Syllables fill in as they are sung, a ball
    lands on each one, and a 3-2-1 count-in follows long instrumental breaks. A guide-vocal
    slider and a lyrics timing offset (for Bluetooth speakers) are included.
  - Timing editor: play any line, nudge it, or tap along to set line starts. Hand timing
    survives later lyric edits. Import and export enhanced `.lrc` files to share corrections.
  - Devices that cannot remove vocals, such as phones without WebGPU, get lyrics-only mode.
  - Version 1 has no transcription (DECISIONS.md D15).
  - Optional lyrics check: a speech model listens to the song and you settle each place where it
    disagrees with the lyrics, or drafts lyrics for a song without any
    ([docs/LYRICS-CHECK.md](docs/LYRICS-CHECK.md)).
- **Benchmark:** **https://lbecken.github.io/karaoke/bench/** (Phase 0, see
  [docs/PHASE0.md](docs/PHASE0.md)).
- **Phase notes:** [docs/PHASE1.md](docs/PHASE1.md), [docs/PHASE2.md](docs/PHASE2.md),
  [docs/PHASE3.md](docs/PHASE3.md) and [docs/PHASE5.md](docs/PHASE5.md). The
  original brief is [docs/BRIEF.md](docs/BRIEF.md).
- **Design decisions:** [DECISIONS.md](DECISIONS.md).
- **Models and their licences:** [MODELS.md](MODELS.md) and [models.json](models.json).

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

The app smoke test covers add song → remove vocals → play, an interrupted run, lyrics-only mode,
the language switch and deleting. The browser check covers stem compression timing:

```bash
npm run build && npm run smoke:app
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
them (see [DECISIONS.md](DECISIONS.md)). The first visit reloads the page once.

## Repository layout

```
index.html              the app (React), entry src/app/main.tsx
bench/index.html        Phase 0 benchmark page
models.json             manifest of every downloadable model (revision, size, sha256, licence)
public/sw.js, coi.js    service worker for cross-origin isolation
src/app/                React app: screens, i18n (en, pt-BR), context, router
src/core/               tiers, tag reading, stem codec, IndexedDB library, song state, processor
src/player/             StemPlayer (Web Audio) and timing helpers
src/audio/              decoding, resampling, loudness segmentation, PCM helpers
src/separation/         FFT and HTDemucs host-side DSP (STFT, iSTFT, overlap-add)
src/align/              CTC Viterbi forced alignment, lyrics normalisation, windowing
src/lyrics/             LRC parsing, LRCLIB client
src/lib/                onnxruntime-web setup, model download cache
src/metrics/            capability detection and memory probes
src/workers/            one Web Worker per stage: separate, transcribe, align
src/bench/              benchmark page controller and report
tests/                  unit tests; tests/browser/ pages for browser-only checks
scripts/                fixture generator, smoke tests, browser checks
docs/                   brief and phase notes
```

## Licence

Code: MIT, see [LICENSE](LICENSE). Models have their own licences, listed in [MODELS.md](MODELS.md).
The forced-alignment model (MMS) is **CC-BY-NC 4.0, non-commercial only**.

## Your responsibility

Canta processes files and lyrics that you provide. You are responsible for having the right to use
them. Canta does not include or distribute any songs or lyrics. (This note is not legal advice.)
