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
   Whisper's transcript. **Find lyrics on LRCLIB** opens lrclib.net with the song name. If
   LRCLIB has a *synced* version, paste that one, timestamps and all. The bench aligns only the
   text and then reports how closely our line starts agree with LRCLIB's ("vs LRC line times"
   in the align notes).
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
6. After a run that aligned lyrics, use **Check the alignment**. It plays the song and highlights
   each word when the aligner says it is sung. Tell me where it is early, late or lost, giving
   the time shown under the buttons.

Downloads per configuration are roughly 0.5–1 GB the first time, so use Wi-Fi. **Delete
downloaded models** frees the space.

## What was verified here (2026-11-29)

These runs used the development container: headless Chromium 158 on Linux, 4 CPU cores, no GPU.
The input was the self-made 20 s fixture from `scripts/make-fixture.sh` (espeak-ng speech over
synthesised music, not real singing). The numbers describe this machine only.

| Stage | Backend | Model | Load | Run | xRT | Peak WASM memory |
|---|---|---|---|---|---|---|
| separate | WASM, 4 threads | `demucs-fp32` | 3.9 s | 31.4 s | 0.61x | 2389 MB |
| separate | WASM, 1 thread | `demucs-fp32` | 3.0 s | 77.8 s | 0.25x | 2395 MB |
| transcribe | WASM, 4 threads | `whisper-tiny-q8` | 2.5 s | 5.6 s | 3.6x | 245 MB |
| align | WASM, 4 threads, 20 s window | `mms-fa-q4` | 2.9 s | 12.6 s | 1.6x | 718 MB |
| align | WASM, 4 threads, 15 s window (2 windows) | `mms-fa-q4` | 3.5 s | 17.1 s | 1.2x | 599 MB |

- **Alignment:** first-word start of each line against the fixture's known line starts, with
  the lyrics pasted. Errors were 20, 0 and 60 ms on the vocal stem, and 20, 20 and 60 ms on the
  full mix with no separation. This is speech, not singing.
- **Transcription** (tiny, English): "The morning light is coming home. We're all done. Hold on
  to me and never let go. you". The second line is wrong and the final "you" is a hallucination.
  Phase 4 adds the filters.
- **Network:** the only external hosts contacted were `huggingface.co` and `us.aws.cdn.hf.co`.
- **Cross-origin isolation** worked in all three setups:
  - with headers from `vite preview`;
  - through the service worker, with `dist/` served under `/karaoke/` by a plain static server
    that sends no special headers, as GitHub Pages does. After the one-time reload the page was
    isolated, and stayed isolated on later loads with no reload loop.
  - on the live site, https://lbecken.github.io/karaoke/bench/, in headless Chromium.
- **WebGPU,** checked for correctness only on Chromium's software adapter (SwiftShader, no
  shader-f16). Speeds there are meaningless.
  - `demucs-fp32` produced valid (non-NaN) output for its first segment. The full run was
    stopped: about 9 minutes per segment.
  - `whisper-tiny-q8` transcribed. On the full mix without separation it produced only "I'm
    already in the right place.", compared with three nearly right lines from the vocal stem
    on WASM.
  - `mms-fa-q4` gave the same line starts as on WASM: 20, 20 and 60 ms.
  - The GPU-buffer probe reported 392 MB for Whisper tiny and 767 MB for MMS q4.
- **Disabling ORT's memory arena and memory pattern** did not lower Demucs' 2.4 GB WASM peak.

## Owner runs

### Laptop: Apple M4 Max, macOS 15.7.4, Chrome 156 (2026-11-29)

WebGPU (Metal 3, shader-f16 yes), 16 cores, cross-origin isolated. Two real songs of about
4 minutes. Configuration: `demucs-chain-fp16`, `whisper-small-fp32-q4`, `mms-fa-q4`, all on WebGPU.

| Stage | First run (downloading) | Cached run (4:15 song) | Speed (cached) | Peak GPU buffers | Peak WASM |
|---|---|---|---|---|---|
| separate | 51.8 s | 15.5 s | 17x | 1433 MB | 90 MB |
| transcribe | 62.4 s | 10.5 s | 31x | 1428–1499 MB | 1186 MB |
| align | 40.9 s | 3.6 s | 80x | 1102–1279 MB | 599 MB |

- **Whole pipeline:** about 30 s for a 4:15 song once the models are cached. Desktop WebGPU is
  viable at the High tier.
- **The fp16 Demucs chain** produced valid output on a real GPU.
- **Whisper small** on the separated vocal of "Sailing" (Christopher Cross) got 13 of the first
  84 words wrong (15.5% WER), checked against the official lyrics. That is in line with the
  research.
- **Separation:** host-side DSP (JavaScript STFT and iSTFT) was 4 s of the 15 s. In the first
  run it was 21 s, which is unexplained: it may be the first-run JIT or contention with
  caching. Watch this on phones.
- **Phone memory risk:** every stage keeps about 1.1–1.5 GB of GPU buffers, and transcription
  also takes 1.2 GB of WASM memory (the weights pass through it). Together that exceeds the
  ~2 GB iPhone page limit, so phones will need smaller models or a lower-memory ORT
  configuration.
- **Alignment timing** was checked by ear with the alignment check player on "Sailing", with the
  official lyrics pasted. The owner's verdict: "works very well". Runs were deterministic:
  identical word times across three runs.
- **Aligner confidence is not a reliable error signal.** Correctly placed words scored as low as
  0.03 ("to") and 0.29 ("paradise"). The editor's "look here" highlighting (Phase 5) should come
  from Whisper's confidence, or from where Whisper's transcript disagrees with the lyrics, not
  from the aligner alone.

### Phone: iPhone 11, iOS 18.7, Chrome for iOS (2026-11-29)

No WebGPU (it arrives with iOS 26), so only the WASM backend was available. Cross-origin
isolation worked. Two runs with `demucs-fp32` on the whole song: both times the tab was killed
during separation, after the 180 MB model had downloaded. On desktop the same model peaks at
about 2.4 GB of WASM memory, which is above what iOS allows a page. Conclusion: HTDemucs cannot
run on iPhones without WebGPU. Alignment on the iPhone (with Separate unchecked) is still to be
tried. An update to iOS 26 would allow a WebGPU attempt.

### Android

Deferred: no device available now. The owner will ask the person who proposed the app to test
once the app is further along. The device will be a **Samsung Galaxy S23** (Snapdragon 8 Gen 2,
Adreno 740 GPU, 8 GB RAM). Its GPU is not one of the Adreno 6xx parts with the known ONNX
Runtime WebGPU layout bug, and Chrome on Android 12+ has WebGPU, so it should get the high tier
(fp16 chain).

### Not verified (needs your devices)

- Any phone, Safari or Firefox.
- `demucs-fp16` (single-file fp16).
- Whisper turbo; the q4f16 and int8 aligners.
- Alignment timing on real singing beyond one English song; Portuguese.

### Early warning for iPhone

fp32 Demucs on WASM peaks at about 2.4 GB of WebAssembly memory. That is above the ~2 GB per-page
limit reported for iPhone, so on iPhone separation must use WebGPU, ideally the fp16 chain. On
Apple GPUs, GPU memory shares the same RAM budget, so the iPhone run is what decides this.
