# Canta

Canta is an open-source karaoke web app that runs entirely in your browser. You pick a song file
from your own device. Canta removes the lead vocal, finds or transcribes the lyrics, works out when
each word is sung, and plays the instrumental with the lyrics in sync.

**Your audio never leaves your device.** There is no backend. The only network requests are model
downloads from Hugging Face and, later, an optional lyrics lookup that sends only title, artist
and duration.

## Status: Phase 0 (benchmark)

The app is not built yet. Version 1 will not transcribe lyrics: they come from LRCLIB or the
user (see DECISIONS.md D15). Phase 0 is a bare benchmark page. It runs separation, transcription and
alignment on a file you choose, then reports the backend, the time per stage and peak memory. Its
results will decide the device tiers, and whether fully on-device processing works on iPhone.

- Benchmark: **https://lbecken.github.io/karaoke/bench/** (once Pages is enabled, see below)
- How to run it and what to send back: [docs/PHASE0.md](docs/PHASE0.md)
- The original brief: [docs/BRIEF.md](docs/BRIEF.md)
- Design decisions: [DECISIONS.md](DECISIONS.md)
- Models and their licences: [MODELS.md](MODELS.md) and [models.json](models.json)

## Development

Requires Node 22.

```bash
npm ci
```

```bash
npm run dev        # http://localhost:5173/bench/ (sends COOP/COEP, so multi-threaded WASM works)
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

## Deployment

`.github/workflows/deploy-pages.yml` tests, builds and publishes `dist/` on every push to `main`.
`.github/workflows/ci.yml` tests and builds every branch and pull request.

One-time setup: on GitHub, open **Settings → Pages → Build and deployment** and set **Source** to
**GitHub Actions**.

GitHub Pages cannot send the headers needed for cross-origin isolation, so `public/sw.js` adds
them (see [DECISIONS.md](DECISIONS.md)). The first visit reloads the page once.

## Repository layout

```
bench/index.html        Phase 0 benchmark page
index.html              landing page
models.json             manifest of every downloadable model (revision, size, sha256, licence)
public/sw.js, coi.js    service worker for cross-origin isolation
src/audio/              decoding, resampling, loudness segmentation, PCM helpers
src/separation/         FFT and HTDemucs host-side DSP (STFT, iSTFT, overlap-add)
src/align/              CTC Viterbi forced alignment, lyrics normalisation, windowing
src/lib/                onnxruntime-web setup, model download cache
src/metrics/            capability detection and memory probes
src/workers/            one Web Worker per stage: separate, transcribe, align
src/bench/              benchmark page controller and report
tests/                  unit tests
scripts/                fixture generator and browser smoke test
docs/                   brief and phase notes
```

## Licence

Code: MIT, see [LICENSE](LICENSE). Models have their own licences, listed in [MODELS.md](MODELS.md).
The forced-alignment model (MMS) is **CC-BY-NC 4.0, non-commercial only**.

## Your responsibility

Canta processes files and lyrics that you provide. You are responsible for having the right to use
them. Canta does not include or distribute any songs or lyrics. (This note is not legal advice.)
