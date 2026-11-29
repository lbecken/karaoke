# Phase 0: benchmark spike

## Goal

Measure whether separation, transcription and alignment can run on-device in the target
browsers, and how fast. The results decide the device tiers and whether fully on-device
processing is viable on iPhone. No UI polish.

## Acceptance criteria

1. A page at `/bench/` lets the user pick a local audio file and run any combination of the three
   stages: separate, transcribe and align. It works the same when deployed to GitHub Pages.
2. Each stage runs in its own Web Worker, created fresh and terminated afterwards. The page stays
   responsive, and **Cancel** stops the running stage.
3. For each stage the report shows:
   - backend (WebGPU or WASM) and WASM thread count;
   - model id;
   - download size and time, or "cached";
   - model load time;
   - inference time, plus host-side processing time (STFT, resampling, Viterbi);
   - wall time and realtime factor;
   - peak memory from every source the browser exposes (D9 in DECISIONS.md).
4. The report includes the device: user agent, core count, memory hint, whether the page is
   cross-origin isolated, and the WebGPU adapter with its features and key limits.
5. Results can be copied as text with one button. All runs on the device can be copied, or
   downloaded as JSON, at once.
6. If the browser kills or reloads the page mid-run (for example, out of memory on iPhone), the
   next load says which stage was running and keeps the partial report.
7. The only network requests are to the page's own origin and to Hugging Face. Checked
   automatically by `scripts/smoke.mjs`.
8. The size still to download is shown before starting. Phones and tablets ask for confirmation.
   Models are cached on the device, and persistent storage is requested.
9. Unit tests pass for the pure logic: resampler, loudness segmentation, FFT and Demucs
   STFT/iSTFT/overlap-add, CTC Viterbi, lyrics normalisation, emission windowing. CI builds
   every push, and `main` deploys to Pages.
10. Verified end to end in at least one browser here (headless Chromium, WASM backend). WebGPU,
    Android and iPhone runs are for the owner.

## How to run it (owner)

1. One-time setup: in the repository on GitHub, open **Settings → Pages**, set **Source** to
   **GitHub Actions**, then re-run the "Deploy to GitHub Pages" workflow (or push to `main`).
2. Open **https://lbecken.github.io/karaoke/bench/** on the device. The first visit reloads
   once, to turn on cross-origin isolation.
3. Pick a song you own, 3–5 minutes long, and keep the same song on every device. Paste its
   lyrics into the box if you can: alignment is then measured on real lyrics rather than
   Whisper's transcript.
4. Run the configurations below. After each run press **Copy results**, or at the end press
   **Copy all runs**, and send me the text.

| Device | Runs (Backend · Separation · Whisper · Aligner) |
|---|---|
| Desktop (Chrome or Edge) | auto · `demucs-chain-fp16` · `whisper-small-fp32-q4` · `mms-fa-q4`, then the same with `demucs-fp16` and `whisper-turbo-q4f16`, then WASM · `demucs-fp32` · `whisper-base-q8` · `mms-fa-int8` |
| Android (Chrome) | auto · default models (whole song). If it fails, the same on the first 60 s |
| iPhone (Safari) | auto · `demucs-fp32` (or `demucs-chain-fp16` if shader-f16 is "yes") · `whisper-base-q8` · `mms-fa-q4` on the first 60 s, then the whole song |

If a run fails, copy the report anyway. A failed or interrupted run is a result too.

5. Listen to the instrumental and vocals with **Prepare players**. Tell me if the separation
   sounds wrong (for example, silence, noise, or vocals left in).

Downloads per configuration are roughly 0.5–1 GB the first time, so use Wi-Fi. **Delete
downloaded models** frees the space.

## What was verified here

See the Phase 0 report in the conversation, and `test-results/` when you run the smoke test
locally. In short, only desktop headless Chromium with the WASM backend could be tested in the
development container: it has no GPU, no Android and no iPhone.
