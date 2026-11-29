# Implementation brief: on-device karaoke web app

You are implementing an open-source web app from scratch. This brief gives you the product, the constraints, what earlier research found, and a phased plan. Read all of it before writing code.

The research below was desk research done in late November 2026. Nothing in it was measured by us. Libraries in this area change monthly, so treat every library name, model name, size and speed figure as a lead to verify against current documentation, not as a fact to build on blindly.

## 1. What we are building

A karaoke app that runs entirely in the browser. The user picks a song file from their own device (MP3 and other common formats, typically 3 to 5 minutes). The app then:

1. Removes the lead vocal to produce an instrumental track.
2. Obtains the lyrics, either by looking them up online, by transcribing the isolated vocal, or by letting the user paste them.
3. Works out when each word and syllable is sung.
4. Plays the instrumental while showing the lyrics in sync, with a small bouncing ball that lands on each syllable as it should be sung.

The design principle for the lyrics is a deliberate trade-off: **the app does its best, and the user can always correct what it got wrong.** Automatic transcription of singing is unreliable (see section 5), so the app's job is to produce a good draft and make fixing it fast. The song must be playable immediately with the draft; editing is always optional.

## 2. Hard constraints

- **All audio processing happens on the user's device.** The audio file is never uploaded anywhere. This is the core promise of the project.
- **No backend.** The app is a static site deployed to GitHub Pages.
- **Only two kinds of network request are allowed:** downloading model files (from Hugging Face Hub), and an optional lyrics lookup that sends only title, artist and duration. Nothing else, and no analytics.
- **Targets:** desktop, tablet and phone browsers. WebGPU is the primary compute backend, with multi-threaded WASM as the fallback.
- **Open source.** Code under MIT unless the owner says otherwise. Model licences are tracked separately (section 10).
- **Languages:** English and Portuguese at launch, with a structure that makes adding languages a matter of adding a manifest entry and small rule files.

## 3. Out of scope for version 1

Accounts, sync between devices, a server fallback, microphone scoring or pitch display, key or tempo change, video export, bundling any lyrics or audio, and integration with streaming services. Do not build these. If one seems necessary, ask first.

## 4. Stack defaults

Use TypeScript, Vite and React unless you have a concrete reason to propose something else. Bundle size is irrelevant next to model downloads, so optimise for clarity. Use `onnxruntime-web` for inference and `@huggingface/transformers` (transformers.js) where it helps. Pin exact versions of both.

All inference runs in Web Workers so the UI never blocks.

## 5. What the research found

### Vocal separation: solved

- Use HTDemucs v4 (Meta, MIT-licensed weights) exported to ONNX. It splits a track into drums, bass, other and vocals. The instrumental is the sum of the non-vocal stems.
- Standard ONNX exports of HTDemucs fail on the WebGPU execution provider because of in-graph STFT and unsupported operations. Use a browser-specific export. Leads:
  - https://github.com/timcsy/demucs-web
  - https://stemsplit.github.io/demucs-onnx/browser/
  - https://huggingface.co/monteslu/htdemucs-web-onnx
  - https://huggingface.co/monteslu/htdemucs-ft-webgpu (built for "loukai", an in-browser karaoke creator that chains Demucs, Whisper and CREPE on WebGPU; find and study that repo as prior art)
  - https://github.com/nikhilunni/demucs-rs (Rust, compiled to WASM plus WebGPU; an alternative route)
  - https://github.com/bakkot/demucs-js
- Reported sizes: about 84 MB for the standard 4-stem model, about 166 MB for a fine-tuned vocals-only fp16 variant.
- Reported speed: roughly 3x realtime with WebGPU on one developer's desktop, far slower on WASM. Unmeasured on phones.
- Known limits: backing vocals are removed along with the lead, and faint vocal residue can remain.
- Keep the vocal stem. It feeds transcription and alignment, and it gives the user a "guide vocal" volume slider for free.

### Lyrics from audio: the weakest link

- A 2025 study (https://arxiv.org/abs/2506.15514) measured Whisper large-v2 at roughly 20 to 23 percent word error rate on lyrics benchmarks, and about 14 to 15 percent even on clean studio vocal stems. Smaller models that fit on phones will be worse.
- The same study found that feeding Whisper separated vocals instead of the full mix barely helped by itself. What helped consistently was using the separated vocal to decide where to cut the audio (segmenting on vocal loudness), with no fine-tuning.
- Portuguese is one of Whisper's stronger languages on read speech (about 4 percent word error rate for large-v3 on FLEURS per a vendor benchmark). We found no benchmark for sung Portuguese. Expect it to be much worse than that figure.
- Whisper's multilingual model is one download for all languages. There are no per-language packs, only English-only `.en` variants that mainly help at the tiny and base sizes.
- Word-level timestamps in transformers.js have had bugs across versions, including a regression in 4.0 pre-releases (https://github.com/huggingface/transformers.js/issues/1590). Look at https://www.remotion.dev/docs/whisper-webgpu as a working packaged example, and at the `onnx-community/whisper-large-v3-turbo_timestamped` model for a desktop-quality tier.

### Lyrics lookup: far more accurate when available

- LRCLIB (https://lrclib.net) is a free, crowd-sourced lyrics database with no API key. It returns plain lyrics and, for many songs, line-timestamped lyrics. Read its API documentation for the current endpoints and any client-identification etiquette.
- Its line timestamps belong to a specific release of the song and may not match the user's file. Never trust them as final timing. At most use them as hints, and always align against the user's actual audio.

### Timing: forced alignment

- With the text known, alignment is more reliable than transcription. The approach is a CTC acoustic model run over the vocal stem, then Viterbi alignment of the text against the emissions.
- Best lead: https://huggingface.co/Mes51/potlyrics-align. This desktop app uses HTDemucs, romanises the lyrics, runs an int8-quantised MMS forced-alignment ONNX model on CPU, and reports a 67 ms median error per character on one test song. One multilingual model covers every language.
- That MMS model is CC-BY-NC. This is acceptable for this non-commercial project, but put the aligner behind an interface so it can be swapped.
- Alternative: language-specific wav2vec2 models as used by WhisperX (https://github.com/m-bain/whisperx), which has a default for Portuguese. This means one large download per language, so prefer MMS unless it performs badly.

### Platform

- WebGPU: Chrome and Edge 113+ on desktop, Chrome 121+ on Android 12+ with Qualcomm or ARM GPUs, Safari 26 on macOS, iOS and iPadOS, Firefox 141+ on Windows and 145+ on Apple-silicon macOS. See https://web.dev/blog/webgpu-supported-major-browsers.
- **iPhone is the riskiest target.** Developers report a hard memory limit of about 2 GB for a web page's process on iPhone, and there are reports of ONNX Runtime models failing on iOS 26 due to a WebKit memory leak. Design for this from the start (section 7).
- **GitHub Pages** (https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits): published sites are capped at 1 GB, Git rejects files over 100 MB, and there is a soft 100 GB monthly bandwidth limit. Do not put models in the repo. Load them at runtime from Hugging Face Hub with pinned revisions.
- GitHub Pages cannot set response headers, so the page is not cross-origin isolated and multi-threaded WASM will not work out of the box. The usual workaround is https://github.com/gzuidhof/coi-serviceworker, which reloads the page once on first visit. Cross-origin isolation restricts cross-origin fetches, so confirm that Hugging Face and LRCLIB requests still work under it and that it coexists with the app's own service worker.

## 6. The pipeline

Build this as an explicit state machine with one stage per step. Each stage reports progress, can be cancelled, and writes its output to storage so a failure or reload never repeats an earlier stage.

1. **Decode.** `decodeAudioData` to stereo float PCM. Read title and artist from file tags if present.
2. **Separate.** HTDemucs in chunks with overlap-add. Output instrumental and vocal stems.
3. **Get lyrics text.** In this default order, with the user able to choose any of them at any time:
   1. Lookup on LRCLIB using title, artist and duration, shown to the user for confirmation.
   2. Transcribe the vocal stem with Whisper.
   3. Paste or type lyrics by hand.
4. **Align.** Forced alignment of the text against the vocal stem to get word start and end times.
5. **Syllabify.** Split words into syllables with per-language rules, then distribute syllable onsets within each word's time span. Refine with onset or pitch-change detection on the vocal stem if that proves worthwhile.
6. **Play.**

### Preparing audio for Whisper

Do these, in plain JavaScript and Web Audio:

- Downmix the vocal stem to mono and resample to 16 kHz.
- Compute short-window loudness on the vocal stem. Cut at silences into chunks of at most 30 seconds. Do not use fixed 30-second windows.
- Skip regions with no vocal energy entirely. Whisper invents text over music and silence.
- Normalise the level of each chunk.
- Pass the language explicitly. Do not auto-detect on sung audio.
- Discard segments that are repetitive or low-confidence.
- Keep per-word confidence. The editor needs it.

Do not add classical denoising, de-reverb or heavy compression. Whisper was trained on messy audio and the artefacts tend to hurt. If you want to test a filter, measure it on real songs before keeping it.

## 7. Memory, model tiers and downloads

- Load one model at a time. Dispose of each session and release its buffers before loading the next.
- Detect capability at start-up (WebGPU adapter and limits, device memory hints, iOS) and choose a tier. A reasonable starting point:
  - **Lite** (phones, no WebGPU): smallest HTDemucs variant, Whisper base or small (multilingual, quantised).
  - **Standard:** standard HTDemucs, Whisper small.
  - **High** (desktop WebGPU): fine-tuned HTDemucs, Whisper large-v3-turbo.
- The user-correction design means a lighter Whisper is acceptable on weak devices.
- Keep a `models.json` manifest in the repo listing, for each model: URL, pinned revision, size, checksum, licence and which tiers and languages use it.
- Show the download size before fetching and ask for confirmation on mobile. Cache models persistently (Cache API or OPFS) and request persistent storage.
- When a device cannot complete a stage, fail with a clear message that says what happened and what the user can do. Never crash silently or loop.

## 8. Storage and data model

- Store each processed song in OPFS or IndexedDB: metadata, instrumental stem, vocal stem and the lyrics timing document. Uncompressed float stems for a 5-minute stereo song are around 100 MB each, so store them compressed (for example via WebCodecs where available, with 16-bit PCM as the fallback). Show storage use and let the user delete songs.
- Lyrics timing document: lines, each containing words, each containing syllables. Every level has start and end times. Words carry a confidence value and a flag for "edited by user".
- Import and export `.lrc`, including the enhanced word-level form (`<mm:ss.xx>` tags inline). This is how users share corrections.

## 9. User interface

### Player

- Show the current line and the next line. Highlight sung text as it passes.
- The ball lands on each syllable at its onset and travels in a parabolic arc between onsets. Hop height scales with the gap, up to a cap. During long instrumental gaps the ball waits and a short count-in leads into the next line.
- Drive everything from `AudioContext.currentTime`, corrected for output latency, inside `requestAnimationFrame`. Never use timers for sync.
- Provide a global offset control in milliseconds for Bluetooth speaker delay, a guide-vocal volume slider, seek and pause.

### Lyrics editor

- Plain text editing of the lyrics, plus "replace all with pasted lyrics".
- After any text change, re-run alignment automatically against the stored vocal stem. The user fixes words; the machine fixes timing. This must not re-run separation.
- Highlight low-confidence words so the user knows where to look.
- Tapping a line plays that snippet of the vocal stem.
- A "tap along" mode to set line timing by hand for the rare line the aligner gets wrong.

### General

- A library screen of processed songs, a processing screen with per-stage progress and time remaining, and settings for languages and model tier.
- Interface text in English and Portuguese through a simple i18n layer.
- Usable on a phone held in one hand and readable from a few metres on a large screen. Meet basic accessibility expectations: keyboard operation, contrast, reduced-motion support for the ball.

## 10. Languages

Each language is a manifest entry that names: the Whisper variant to use, the aligner, a text normaliser (numbers to words, punctuation, how to romanise for the aligner while keeping accents in the displayed text), and syllabification rules. An optional fine-tuned Whisper per language can be offered as an "accuracy pack". The user picks their languages in settings and the app downloads only what those need.

## 11. Licensing and legal hygiene

- Keep a `MODELS.md` listing every model, its source and its licence. Call out the non-commercial licence on the MMS aligner clearly.
- Never commit lyrics or copyrighted audio. Test fixtures must be self-made or CC0.
- Lyrics lookup happens only at the user's request, and results are stored only on their device.
- Add a short README note that users are responsible for the files and lyrics they use. This is not legal advice and the owner will review it.

## 12. Phases

Finish each phase with something that runs, then stop and report before starting the next.

**Phase 0: benchmark spike.** A bare page that runs separation, Whisper and alignment on a chosen file and reports backend used, time per stage and peak memory, with results copyable as text. The owner will run it on a desktop, an Android phone and an iPhone. Its results decide the tiers, and whether fully on-device processing is viable on iPhone. Do not build UI polish before this.

**Phase 1: separation and playback.** App skeleton, file picking, staged pipeline, separation, stored library, playback with the guide-vocal slider. GitHub Actions deployment to Pages.

**Phase 2: lyrics by lookup or paste, plus alignment.** LRCLIB lookup, manual paste, forced alignment, line-highlighted display.

**Phase 3: bouncing ball.** Syllabification for English and Portuguese, ball animation, count-ins, offset control.

**Phase 4: transcription.** Audio preparation, Whisper with word confidence, as the fallback when lookup finds nothing.

**Phase 5: editor.** Everything in the editor section, plus `.lrc` import and export.

**Phase 6: finish.** Language pack system, offline use after models are cached, accessibility pass, documentation.

For each phase, state the acceptance criteria you are working to before you start it.

## 13. Testing

- Unit tests for pure logic: LRC parsing and writing, loudness segmentation, Viterbi alignment, syllabifiers for both languages, ball trajectory maths, the pipeline state machine.
- An alignment accuracy check: a fixture with known word timings and a script that reports median error and the share within 200 ms.
- A browser smoke test that runs the whole pipeline on a short fixture.

## 14. How to work

- **Verify before building.** Check the current state of each library and model named here. If something has changed or a lead is dead, say so and propose the replacement.
- **Measure instead of guessing.** Any claim about speed, memory or accuracy in your reports must come from a run, and must say on what device and browser.
- **Be exact about what you tested.** You probably cannot test on an iPhone or Android phone. Say which results are verified, which are untested, and what the owner needs to run.
- **Ask before** adding a backend, analytics, a large dependency, or anything listed as out of scope.
- **Keep a `DECISIONS.md`** with each significant choice, the alternatives and the reason.
- Do not report a phase as done if any acceptance criterion is unverified. Report it as partly done and list what remains.

## 15. Your first reply

Before writing application code, reply with:

1. Questions and assumptions, especially anything in this brief that looks wrong or outdated.
2. What you found when checking the current state of the key libraries and models.
3. A proposed repository layout.
4. Acceptance criteria for Phase 0.

Then build Phase 0.
