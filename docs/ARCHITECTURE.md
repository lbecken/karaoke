# Architecture

Canta is a static web app: HTML, JavaScript, WASM and a service worker, served from GitHub
Pages. Everything that touches audio runs in the browser. The only network requests are model
downloads from Hugging Face and, when the user asks, a lyrics search on LRCLIB (search words
only). Why things are the way they are is in [DECISIONS.md](../DECISIONS.md); this page says
where they are.

## The pipeline

```
song file ─► decode (Web Audio, 44.1 kHz stereo)
          ─► separate  (HTDemucs, ONNX Runtime Web; WebGPU or WASM)      karaoke mode only
               └─► instrumental + vocals, compressed to Opus (WebCodecs) and stored
lyrics    ─► clean (section labels, LRC tags) ─► aligner text (numbers spelled, romanised)
vocals    ─► 16 kHz mono ─► align (MMS CTC aligner + Viterbi with star tokens, in windows)
               └─► timing document: lines → words → syllables, with confidence
player    ─► instrumental + guide vocal on the AudioContext clock ─► lyrics, fill, ball
```

In lyrics-only mode (phones without WebGPU, low memory) there is no separation: the aligner
listens to the original mix and the player plays the original.

- **Stages** (`src/core/processor.ts`) run one after another, outside React, so processing goes
  on while the user moves around the app. Each stage runs in a fresh Web Worker
  (`src/workers/`: `separate`, `align`, `transcribe`), which frees all its memory when it ends.
- **State** is saved on the song record after each stage. A stage cut off by a reload or a crash
  is reported as interrupted and only restarted when the user asks (D22). Every write to a song
  record is an atomic read-modify-write (`mutateSong`), so lyrics saved during separation are not
  lost.
- **Device tiers** (`src/core/tiers.ts`) choose the separation model and backend: `high` (WebGPU
  with half precision), `standard` (WebGPU), `cpu` (desktop WASM), `lyrics-only`. Settings can
  override.

## Code map

| Folder | What is there |
|---|---|
| `src/app/` | React app: screens, components, interface text (`i18n.ts`, en and pt-BR), settings context, hash router, offline helpers |
| `src/core/` | Tiers, tag reading, stem codec, IndexedDB library, song state, processor, lyrics-check state (transcription, corrections, calibration) |
| `src/workers/` | One worker per stage, the message protocol, shared progress and memory reporting |
| `src/separation/` | HTDemucs host-side DSP (STFT, iSTFT, overlap-add) and FFT; the model runs in `src/workers/separate.worker.ts` |
| `src/align/` | Lyrics to aligner tokens, emissions in windows, CTC Viterbi forced alignment |
| `src/lyrics/` | Lyrics cleaning, LRC read/write, LRCLIB client, numbers, syllables, timing document, editor operations |
| `src/languages/` | One pack per song language (D38, [LANGUAGES.md](LANGUAGES.md)) |
| `src/check/` | Optional lyrics check: transcript comparison, conflicts, resolutions ([LYRICS-CHECK.md](LYRICS-CHECK.md)) |
| `src/player/` | `StemPlayer` (Web Audio), audio-session fix for iOS, timeline and ball geometry |
| `src/audio/` | Decoding, resampling, loudness segmentation, PCM helpers |
| `src/lib/` | ONNX Runtime setup, model download cache |
| `src/metrics/` | Capability detection and memory probes |
| `src/bench/` | The Phase 0 benchmark page |

## Storage

All on the device:

| Where | What |
|---|---|
| IndexedDB `canta`, store `songs` | One record per song: title, artist, duration, mode, stage states, lyrics, file sizes |
| IndexedDB `canta`, store `files` | Blobs per song: `original`, `instrumental`, `vocals` (Opus in a small container, or PCM16 when the browser cannot encode Opus), `timing`, `timing-previous` |
| IndexedDB `canta-corrections` | Lyrics-check decisions (words and times, no audio) |
| Cache `canta-models-v1` | Model files, keyed by their pinned Hugging Face URL, verified by size and SHA-256 |
| Cache `transformers-cache` | Speech models loaded by transformers.js |
| Cache `canta-app-<hash>` | The app's own files, for offline use (D39) |
| `localStorage` `canta-settings` | Settings: interface language, song languages, tier, speech model, lyrics offset |

The app asks for persistent storage before the first model download, so the browser does not
evict songs when space is short.

## Models

[models.json](../models.json) lists every model the app may download, with its pinned revision,
file sizes, SHA-256 and licence. [MODELS.md](../MODELS.md) explains the choices. A model is
downloaded the first time a stage needs it, or ahead of time from Settings → Use offline.

## Service worker

`public/sw.js` is the only service worker; `public/coi.js` registers it on every page.

1. **Isolation.** It adds `Cross-Origin-Opener-Policy`, `Cross-Origin-Embedder-Policy` and
   `Cross-Origin-Resource-Policy` to same-origin responses, because GitHub Pages cannot. That
   enables `SharedArrayBuffer`, so ONNX Runtime can use several threads. The first visit reloads
   once to become isolated.
2. **Offline.** The build (`vite.config.ts`) writes the app's file list and content hash into the
   worker. The worker caches those files in `canta-app-<hash>`. It serves pages network-first
   with a timeout and everything else cache-first, adding the headers in both cases. A new version
   caches itself completely, then waits for the user's "Reload" or for every tab to close.

## Tests

| Command | What it checks |
|---|---|
| `npm test` | Unit tests (Vitest): DSP, alignment, lyrics, timing, syllables, language packs, editor, lyrics check, i18n parity |
| `npm run smoke` | Benchmark page: all three stages on the fixture, alignment accuracy, network requests |
| `npm run smoke:app` | The app end to end: add, separate, lyrics, align, play, ball, offset, editor, lyrics-only, delete |
| `npm run smoke:check` | The lyrics check end to end |
| `npm run smoke:offline` | Download for offline use, then with no network: reload, add, process, play |
| `npm run a11y` | axe-core on every screen (light/dark, en/pt-BR) and keyboard checks |
| `npm run check:browser` | Stem compression in the browser |

The browser tests use a self-made 20 s fixture song (`npm run fixture`, espeak-ng and ffmpeg),
never copyrighted audio or lyrics.
