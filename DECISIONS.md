# Decisions

Each significant choice, the alternatives, and why. Newest last. "Verified" means it was run;
everything else is a reasoned choice still to be confirmed by measurement.

## D1. Stack: TypeScript + Vite, React from Phase 1, no PixiJS

- **Chosen:** TypeScript and Vite. Phase 0 uses plain DOM code (a bare page, as the brief asks).
  React arrives in Phase 1 for the library, processing, editor and settings screens.
- **Considered:** PixiJS (used by the owner's jigsaw app). PixiJS is a 2D WebGL/WebGPU renderer.
  It would sit next to TypeScript and Vite, not replace them. The real choice is DOM/React versus
  a canvas scene graph.
- **Why not PixiJS:**
  - Most of Canta is ordinary UI: file picking, lists, progress, settings, and a lyrics text
    editor. On a canvas we would rebuild text input, selection, scrolling, focus, screen-reader
    support and i18n text layout, all of which the DOM gives for free. The brief requires
    keyboard operation and accessibility.
  - The player shows two lines of text, a highlight sweep and one ball. CSS transforms driven
    from `requestAnimationFrame` can do this at 60 fps. DOM text stays sharp at any size,
    which matters for reading from a few metres away.
  - The GPU is already busy with inference. A second WebGPU or WebGL user adds memory pressure,
    and iPhone is the tight target.
- **Revisit** in Phase 3 only if a measured DOM player drops frames on a phone. If so, PixiJS
  (or a plain canvas) can be one component inside React for the ball layer.

## D2. Toolchain versions (pinned exactly)

Vite 8.4.0, TypeScript 7.0.2 (the native compiler; it typechecks this code base without changes),
Vitest 5.1.2, onnxruntime-web 1.31.1, @huggingface/transformers 4.3.2.

- transformers.js 4.3.2 pins `onnxruntime-web` to `1.31.0-dev.20260914`. Two copies of ORT
  would mean two ~28 MB WASM binaries and separate `env` objects.
- **Chosen:** an npm `overrides` entry makes transformers.js use our 1.31.1. `onnxruntime-common`
  1.31.1 is also pinned, because transformers.js imports `Tensor` from it without declaring it,
  and hoisting otherwise picked 1.30.0 from `onnxruntime-node`.
- **Risk:** transformers.js was released against the dev build, not 1.31.1. The Phase 0 runs
  check this. Fallback: pin our ORT to the same dev build.

## D3. One self-hosted ORT binary, no CDN, external loader

The `onnxruntime-web/webgpu` build runs both the WebGPU and WASM execution providers from one
file, `ort-wasm-simd-threaded.asyncify.wasm` (28.7 MB, about 7.3 MB gzipped), plus its 53 kB
loader `ort-wasm-simd-threaded.asyncify.mjs`. Vite emits both with content hashes.

`vite.config.ts` aliases `onnxruntime-web/webgpu` to `dist/ort.webgpu.min.mjs` (external loader)
instead of the default "bundle" build. Verified: with the bundle build, multi-threaded sessions
hang forever at creation inside our workers. Emscripten starts each WASM thread as
`new Worker(import.meta.url)`, which inside a bundled worker is our own worker file, so the
threads never initialise. Single-threaded runs worked. With the external loader the threads load
ORT's own `.mjs` and run. 4 threads were 2.5× faster than 1 for Demucs on WASM in headless
Chromium.

transformers.js points ORT at cdn.jsdelivr.net when `wasmPaths` is unset at import time.
`src/lib/ort.ts` sets it while the module loads, and every worker imports that module before
transformers.js. This keeps the "only Hugging Face and LRCLIB" network rule. The smoke test
checks it.

## D4. Cross-origin isolation with our own service worker

GitHub Pages cannot set COOP/COEP headers. `public/sw.js` adds them to same-origin responses,
using coi-serviceworker's approach (MIT). `public/coi.js` registers it and reloads once,
guarded by `sessionStorage` so it can never loop.

- **COEP:** `require-corp`, not `credentialless`. Safari lacks `credentialless`, and every
  cross-origin request Canta makes is a CORS `fetch()`. Verified with curl: Hugging Face
  (every redirect hop, including the CDN) and LRCLIB send `Access-Control-Allow-Origin`.
- **One worker, not the vendored script:** a scope can have only one service worker. Offline
  caching (Phase 6) will be added to this same file.
- The dev and preview servers send the headers directly.

## D5. One fresh Web Worker per stage

Each stage runs in a new worker that is terminated when the stage ends. WASM memory never
shrinks, and disposing sessions does not reliably release it. Terminating the worker is the only
dependable way to free it, which is how "one model at a time" is enforced.

## D6. Vocal separation: three HTDemucs exports behind one DSP

All three exports in `models.json` use the same contract: STFT and iSTFT run in JavaScript, and
the graph takes `mix` plus the complex spectrogram. Standard exports with the STFT inside the
graph fail on WebGPU (ScatterND).

- The DSP (`src/separation/demucs-dsp.ts`) is our own implementation of the parameters used by
  timcsy/demucs-web (MIT).
- loukai (AGPL-3.0) was read for facts (piece-0 CPU node list, f16 requirement) but no code
  was copied.
- **Efficiency:**
  - Left and right are transformed in one complex FFT.
  - The three accompaniment spectrograms are summed before the inverse STFT (it is linear), so
    each segment needs two inverse transforms instead of four.
  - Overlap weights are computed rather than stored, which saves 40 MB on a 4-minute song.
- **Instrumental = drums + bass + other** (as the brief says), not mix − vocals.
- Demucs drops two STFT frames at each segment edge, so about 1.5k samples at each edge are
  attenuated. The overlap fades hide this. Tests check reconstruction on segment interiors.
- **Variants, all MIT:**
  - Proven fp16 chain (`demucs-chain-fp16`): 21 graphs, needs `shader-f16`.
  - New single-file fp16 (`demucs-fp16`).
  - fp32 (`demucs-fp32`): the only one that runs without `shader-f16` or on WASM.
  - Phase 0 measures which to keep per tier.
- **Later candidate:** the Mel-Band RoFormer "kara2" model (Apache-2.0) separates lead from
  backing vocals, which fixes the brief's "backing vocals are removed" limitation. Not in
  Phase 0. Its desktop GPU use, about 1.2 GB per window, makes it a High-tier option at most.

## D7. Whisper via transformers.js, `_timestamped` models, loudness chunks

- **`_timestamped` exports only.** Only these return the cross-attentions that word timestamps
  need. Plain `onnx-community/whisper-*` repos cannot give word times.
- **Chunking:** the transcribe worker cuts the vocal stem at silences into chunks of at most
  28 s (`src/audio/segment.ts`) and skips silent regions. Each chunk is normalised and sent as
  one pipeline call with the language forced. Fixed 30 s windows are never used.
- **Leak workaround:** transformers.js 4.3.2 leaks the KV cache in word-timestamp mode on
  WebGPU (issue #1967, fix in PR #1968, not released). `transcribe.worker.ts` patches
  `generate()` to dispose it. Remove the patch once the fix ships.
- **Known bias:** word times reportedly come out about 0.28 s late (PR #1809, disputed).
  Alignment, not Whisper, provides the final timing, so this matters little.
- **Per-word confidence:** deferred to Phase 4. transformers.js has no scores API. The plan is
  a custom `LogitsProcessor` with direct `model.generate()` calls, which gives the same
  per-token probability that openai/whisper averages per word.
- **No dependency on `@remotion/whisper-webgpu`:** it pins transformers 4.2.0, is WebGPU-only,
  downloads from its own mirror, and returns no confidence. We use it as a reference only.

## D8. Forced alignment: MMS (CC-BY-NC) with our own Viterbi

- **Model:** `onnx-community/mms-300m-1130-forced-aligner-ONNX`, in q4 (WASM and WebGPU),
  q4f16 (WebGPU with f16) and int8 (WASM).
- **Not PotLyrics' `mms.onnx`.** It is per-channel int8 and reportedly accurate, but its repo
  has no licence and no source. If 4-bit accuracy proves too low, it is the next thing to try.
- **Input:** the whole vocal stem is normalised once (zero mean, unit variance). Per-window
  normalisation would amplify silent windows into noise.
- **Windows:** 20 s, with 2 s of context on each side that is cropped after inference. The
  frame grid is global (frame g always covers samples g·320 … g·320+400), so windows join
  without seams. Attention memory grows with the square of the window length, so phones may
  need 15 s.
- **Vocabulary:** `<pad>`, `</s>` and `<unk>` are excluded from the softmax, as torchaudio's
  `MMS_FA` bundle does.
- **Viterbi:** one global CTC Viterbi over the song, with 1-byte back-pointers
  (`src/align/ctc.ts`). That is about 36 MB for a 4-minute song with 1,500 characters.
- **Star tokens** go at the start, at each line break and at the end, to absorb ad-libs and
  backing vocals.
- **Deviation from torchaudio:** torchaudio gives the star log-probability 0. That makes star
  frames free, so the star eats the first frames of the next word and delays its onset. A test
  shows this. We use log(0.5).
- **Romanisation:**
  - NFKD, then strip combining marks, then lowercase, then keep a–z and `'`. This equals
    uroman for Latin-script English and Portuguese.
  - Digits are dropped for now. Spelling out numbers per language comes in Phase 2.
  - Words without alignable characters get interpolated times.
- **Commercial replacements** are listed in MODELS.md.

## D9. Measuring memory

No browser exposes a page's real memory use on every platform. Phase 0 reports what can be seen:

- **WASM memory:** the worker instruments `WebAssembly.Memory` and `instantiate*`. Memory only
  grows, so the final size is also the peak.
- **WebGPU buffers:** the worker wraps `GPUDevice.createBuffer` and `GPUBuffer.destroy` to count
  live buffer bytes. This is a lower bound: no textures, no driver overhead.
- **Chromium only:** `performance.memory` (page JS heap) and
  `performance.measureUserAgentSpecificMemory()` (the whole page including workers, when
  isolated).
- **Safari has none of these,** so on iPhone the real signal is whether the page survives. A
  marker in `localStorage` records the running stage. If the tab is killed and reloads, the
  page reports which stage was running.

## D10. Resampling in TypeScript

`src/audio/resample.ts` is a Kaiser-windowed sinc resampler with a polyphase table: 44.1 kHz to
16 kHz is 160/441. It runs in workers and in Node tests. OfflineAudioContext would not: it is
unavailable in workers, and Safari's sample-rate limits for it are unclear.

## D11. Model downloads

- **Our models** (separation, alignment) are fetched by `src/lib/model-cache.ts`. It reports
  progress, checks size and SHA-256 from `models.json`, and caches in the Cache API
  (`canta-models-v1`), keyed by URL with a pinned revision.
- **Whisper** is fetched and cached by transformers.js (`transformers-cache`). Its revision is
  pinned, but it does not verify checksums.
- The page shows the size still to download, asks for confirmation on phones and tablets, and
  calls `navigator.storage.persist()` before downloading.
- OPFS was not needed for Phase 0. It is the likely home of stored stems in Phase 1.

## D12. Phase 0 is deployed to Pages

The brief places Pages deployment in Phase 1. It was moved forward because the owner has to open
the benchmark on an Android phone and an iPhone, which needs an HTTPS URL. The workflows follow
the owner's jigsaw repo: CI on every push, and deploy on `main`.

## D13. Work on `main` without pull requests

The owner asked for commits to go straight to `main`.

## D14. ORT graph optimisation level per backend

The bench now has a "Graph optimisation" option, passed to every session. Its default, `auto`,
means `all` on WebGPU and `basic` on WASM.

Measured on `demucs-fp32` with WASM, 4 threads, the 20 s fixture, in headless Chromium:

| Level | Run time | Peak WASM memory |
|---|---|---|
| `all` | 28.5–31.4 s (four runs) | 2389 MB |
| `extended` | 24.9 s | 2392 MB |
| `basic` | 24.8 s | 2402 MB |
| `disabled` | 25.1 s | 2458 MB |

Disabling ORT's memory arena and memory pattern did not change the peak either. A model card
(aruiki/stemstudio-htdemucs-onnx) reports 1.2 GB unoptimised vs 3.3 GB optimised, but that is a
different graph. For this export, memory does not depend on the optimisation level: the 2.4 GB
is the model's own working memory on one 7.8 s segment.

**Consequence:** HTDemucs on WASM cannot fit a ~2 GB iPhone page. Confirmed on the owner's
iPhone (iOS 18.7, no WebGPU): the tab was killed during separation twice. Phones without WebGPU
need a different, lighter separator, or no on-device separation.

## D15. Version 1 scope: no transcription; lyrics come from LRCLIB or the user

Owner decision, 2026-11-29.

- **Version 1 has no Whisper.** Lyrics come from an in-app LRCLIB search, a link to lrclib.net,
  or pasting by hand. Transcription (brief Phase 4) moves to after v1.
- **Why:**
  - It is the least reliable stage: 15.5% WER for Whisper small on "Sailing", even on the
    separated vocal.
  - It is the largest optional download: 80–560 MB.
  - It is the biggest memory user: about 1.2 GB of WASM plus 1.4 GB of GPU buffers on the
    owner's Mac.
  - Phase 0 showed the aligner times official lyrics very well.
- **LRCLIB search runs inside the app,** on the user's request only. It sends only the search
  words and ranks results locally by the file's duration. The website link stays as a
  fallback.
- **Synced (LRC) lyrics** are accepted from LRCLIB or pasted. Only their text is aligned; their
  line times are hints and a measure of agreement, never final timing (brief §5). Some LRCLIB
  entries are badly off for a given release: one "Sailing" entry starts 32 s early.
- **Later:** LRCLIB entries with `hasWordSync` carry word timings (`lyricsfile`). They could
  seed alignment in a later phase.

## D16. Lyrics-only mode instead of refusing

Owner decision, 2026-11-29. Some devices cannot remove vocals: phones without WebGPU, and
any device whose processing crashed. They get a lyrics-only mode instead. Canta keeps the
original file and plays it with the synced lyrics, with the singer still audible. The app says
why, and the user can try full processing again. Alignment on the full mix worked in Phase 0
(fixture: same line starts as on the vocal stem).

## D17. Portuguese means Brazilian Portuguese

Owner decision, 2026-11-29. Interface text uses pt-BR. Number spelling and syllabification
rules (Phases 2–3) follow Brazilian usage.

## D18. Library storage in IndexedDB, not OPFS

Song records and files (as Blobs) live in IndexedDB (`src/core/db.ts`): one store for songs and
one for files keyed `<songId>/<name>`. IndexedDB with Blobs works the same in Chromium, Firefox
and Safari, including iOS. Writable OPFS files (`createWritable`) arrived in Safari much later
than in Chromium, and the sync-access alternative only runs in workers. Songs are a few files of
1–10 MB each, which IndexedDB handles well. The brief allows either.

## D19. Stems stored as Opus, with a 16-bit PCM fallback

- **Format:** stems are encoded with WebCodecs `AudioEncoder` (Opus, 128 kb/s) into a small
  container of our own (`src/core/stem-codec.ts`). For the 20 s fixture that was about 340 kB
  per stem, against 3.5 MB as float.
- **Fallback:** where Opus encoding is not available, stems are stored as 16-bit PCM, half the
  size of float.
- **Why not AAC:** headless Chromium on Linux has no AAC encoder; Opus was the one codec it
  could both encode and decode.
- **Timing verified** (`npm run check:browser`, click track in headless Chromium): Opus
  decodes at 48 kHz with clicks within 1.7 ms of their true time, and PCM within 0.75 ms.
  Decoding places each block by its timestamp, so encoder priming never shifts the audio.

## D20. The original file is kept with each song

The library keeps the user's original file alongside the stems. It is needed to:
- resume processing after a reload, since separation needs the input again;
- play lyrics-only songs (D16);
- process a song again later with a better model.

It costs the original's size, typically 4–10 MB, which is shown in the library.

## D21. App structure: plain React, hash routes, no state library

- **Routing:** hash routes (`#/`, `#/add`, `#/process/<id>`, `#/song/<id>`, `#/settings`).
  They work on GitHub Pages without a 404 fallback, and avoid adding a router dependency.
- **Processing** lives in a singleton outside React (`src/core/processor.ts`), so it continues
  while the user moves around the app. Screens subscribe with `useSyncExternalStore`.
- **Playback:** the player redraws its time display and seek bar from the audio clock inside
  `requestAnimationFrame`, through refs, without re-rendering React every frame.

## D22. Interrupted processing is never retried automatically

- **Detection:** before a stage starts, it is saved as `running` with an attempt counter. At
  start-up, nothing can be running in a new tab, so any `running` stage was cut off and is
  marked `interrupted` (`recoverAfterStartup`).
- **Recovery:** the user chooses **Try again** or **Use lyrics-only mode**. After two
  interrupted attempts, lyrics-only becomes the highlighted choice. Nothing restarts by
  itself, so a phone that runs out of memory cannot fall into a crash loop. This follows the
  brief's "never crash silently or loop".
- **Screen lock:** while processing, the app keeps the screen on with the Wake Lock API where
  available, because phones suspend background pages.

## D23. Song records change only by atomic read-modify-write

Processing runs in the background while the user can edit the song (for example, adding lyrics
during separation). Every change goes through `mutateSong`, which reads and writes the record in
one IndexedDB transaction, so the processor's end-of-stage save never overwrites newer
lyrics.

After each stage the processor reads the song again and runs whatever is now pending, so lyrics
added during separation are aligned in the same run. Verified in the app smoke test.

If the lyrics change while an alignment is running, its result is discarded rather than saved
against the wrong text.

## D24. What the aligner hears

- **Languages:** each song language (`src/languages.ts`) supplies its aligner and an
  `alignerText` function: numbers spoken in that language ("1999" → "nineteen ninety-nine" /
  "mil novecentos e noventa e nove"), `&` as "and" / "e", then the uroman-like romanisation
  (D8).
- **Cleaning (`src/lyrics/clean.ts`):**
  - Section labels in square brackets ("[Chorus]") and repeat markers ("x2") are dropped:
    they are not sung.
  - Lines in parentheses are kept, because they are usually sung backing vocals.
- **Language detection** counts common short words of each language. It decides between
  English and Brazilian Portuguese well on real lyrics, and the user can override it.
- **Display:** the displayed text is always the user's own; only the aligner sees the
  normalised form.

## D25. Synced lyrics as a fallback timing, never the default

LRCLIB's line times belong to one release; one "Sailing" entry is 32 s off for the owner's file.
So Canta always aligns.

When alignment cannot run (crashed or failed), a song with synced lyrics can use the LRC line
times instead. Each line runs to the next (at most 8 s) and its words share it evenly. The
player shows a note that the timing comes from LRCLIB and may not match the recording.

## D26. The transcript checks the lyrics; it is never their source

Owner decision, 2026-12. Research: reports/On device sung lyrics transcription.md.

- **Measured:** the pilot ran 10 English Jam-ALT songs through the app's own chunking and
  decoding. Whisper small: 45.4% corpus WER (median 29.9% per song), 37.0% with the loop filter
  (D28). Large-v3-turbo with the loop filter: 21.2%. No song was under 5% for any system, and an
  oracle picking the right word from nine systems still missed 7.4%. The literature's best open
  system is about 20% on Jam-ALT; a perfect studio vocal stem still leaves Whisper large-v2 at
  about 15%. Our earlier 15.5% on "Sailing" was 84 words of one easy song (95% interval about
  9-25%).
- **So:** lyrics come from LRCLIB or the user (D15). The transcript only marks where it disagrees
  with them; the user decides each disagreement, and the lyrics stay freely editable. A draft
  from the transcript is offered only for songs without lyrics, with a notice that it has many
  wrong words.
- Comparison ignores case, accents, punctuation and spoken-form variants ("gonna", "pra");
  vocable-only differences are minor (`src/check/words.ts`).

## D27. The lyrics check is optional and started by the user

- It is not a pipeline stage: `pendingStages` never includes it, and its state is
  `Song.transcription`, outside `Song.stages`, so a failed, cancelled or interrupted check never
  changes whether a song is ready, playable or failed. It is shown on the check screen only.
- It reuses the processor's job state, progress, cancel and fresh-worker-per-stage machinery
  (D5). A page kill (phones run out of memory) is detected at start-up and never retried (D22).
- It transcribes what the aligner hears (vocal stem, or the original in lyrics-only mode), and
  only when nothing else is processing: two models at once do not fit a phone.
- The transcript is stored with the song (`transcript` file next to `timing`). It depends only on
  the audio, so new lyrics or re-alignment keep it, and conflicts are recomputed without
  transcribing again.
- Model per device (`src/core/transcriber.ts`): WebGPU with f16 → turbo q4f16; WebGPU without
  f16 → small (fp32 encoder, q4 decoder); desktop CPU → small q8; iOS, other phones without
  WebGPU and devices under 4 GB → base q8 on WASM (Safari kills a page well below 2 GB; turbo
  needed 1.97 GB on an iPhone 16e). Settings can override it. Before a model's first download,
  phones always ask, desktops above 100 MB.

## D28. Repetition-loop filter on every transcript

Whisper sometimes repeats a word or a short phrase dozens of times; in the pilot one "bum bum
bum" loop added about 300 words to one song (185% WER). `derep` cuts any 1- to 4-word sequence
repeated more than 4 times in a row to 4 repeats (the pilot's `derep_simple`). Measured in the
pilot: about −8 WER points on Whisper small (45.4% → 37.0%) and on turbo, and it never made a
song worse. It runs on the worker's words before the transcript is stored.

## D29. Corrections in their own IndexedDB database

Each decision on the check screen is stored as a `Resolution` record (words, times, features,
choice; no audio) in a separate database, `canta-corrections` (one store keyed by id, with a
songId index), not in `canta`. Adding a store to `canta` would mean bumping its version, a
migration that conflicts with parallel work on the song library. The records survive deleting
a song: they are the classifier's training data and can be exported from Settings as one JSON
file (schema version, export time, app version, records, current calibration model) for
training later models. Decisions that `applyResolutions` could not apply are not stored, so
their conflicts stay open.

## D30. Conflict ordering: a hand-set prior until 30 labelled decisions

A logistic regression over 12 conflict features (kind, word counts, similarity, aligner
confidence, local agreement, vocables only, whole line, duration) predicts P(the lyrics are
wrong here); below 15% a conflict goes into the collapsed "minor" group. Its starting weights
are hand-set, not measured: most disagreements are the model mishearing, so the lyrics win
unless the aligner was unsure, the spellings differ a lot, or a whole line disagrees. Below 30
labelled decisions (Keep lyrics = 0; Use what was heard / Edit = 1; Dismiss = no label), or
with only one label present, `train` returns the prior: fewer samples would only add noise.
Training is full-batch gradient descent pulled toward the prior, deterministic, and takes
milliseconds, so the model is kept in memory and re-trained at app start and after each Apply.
The check needs aligned lyrics: LRC-only timing has no aligner confidence, which the features
rely on.

A conflict id hashes the start rounded to 1 s, which re-alignment can flip. A decision
therefore also settles a recomputed conflict of the same kind with the same normalised words
starting within 3 s, so settled conflicts do not come back after Apply re-aligns.

## D31. Syllables by rule, per language

`src/lyrics/syllables.ts`. Brazilian Portuguese uses its normative syllabification rules. These
are regular: all 45 test words come out right, including diphthongs and hiatus (*sau-da-de*,
*ra-i-nha*), digraphs (*fi-lho*, *quan-do*) and clusters (*a-bra-ço*, *abs-tra-to*). English
spelling has no reliable rules, so English uses a heuristic, plus an exception list for common
lyric words:
- vowel groups;
- silent final *e*, *-ed* and *-es*;
- *-le*, *-ing* and *-ed* after t/d as syllables;
- consonant clusters and digraphs;
- compounds such as *some-thing*.

Alternatives were TeX hyphenation patterns (they hyphenate rather than syllabify, they skip the
edges of words, and their licence restricts modification) and the CMU pronouncing dictionary
(3.6 MB). The syllables of a word always join back to the displayed word. Users will correct
the rest in the editor (Phase 5).

## D32. Syllable onsets come from the aligner's letters

The MMS aligner already times every letter, so the align worker returns each word's
per-letter onsets. Each syllable starts at its first aligned letter: on the fixture, *morn*
started at 2.20 s and *ing* at 2.50 s.

This needs no extra model or onset detection on the vocal stem, which the brief left optional.
When the aligner's letters don't map one-to-one onto the displayed word (numbers spoken as
words), or onsets are missing, the word's syllables share its span in proportion to their
length. Timing documents are now version 2. Version 1 documents get proportional syllables when
loaded, so songs synced before Phase 3 still show the ball.

## D33. How the ball moves

`src/player/ball.ts` holds pure functions, unit-tested. The view only measures syllable
positions and draws.
- **Landing:** the ball lands on each syllable exactly at its onset.
- **Held notes:** it rests on the syllable and takes off at most 0.55 s before the next onset,
  so it doesn't drift slowly across the screen.
- **Hop height:** grows with the hop's duration, capped at 0.9× the line's font size.
- **Short gaps:** the next line appears up to 0.6 s early (never before the previous line's last
  syllable has landed), and the ball hops onto its first syllable.
- **Long gaps (≥ 3.5 s of silence):** the display rests (♪ and the next line), then a 3-2-1
  count-in of up to 3 s, with a small hop on each beat, lands on the first syllable.
- **Reduced motion:** the ball moves from syllable to syllable without flying.

## D34. Two clocks: what you hear and what the lyrics show

`StemPlayer.currentTime()` is the audio position, corrected for output latency; the time
display and seek bar use it. `lyricsTime()` subtracts the user's offset; the lyrics and the ball
use it, paused or playing.

The offset is a device setting (Settings and a compact control in the player, ±50 ms steps).
Positive values make the lyrics later, for Bluetooth speakers.

Separating the clocks fixed two bugs found by the smoke test:
- the offset was ignored while paused;
- pausing stored the offset-shifted time, so each pause and resume would have moved playback by
  the offset.

## D35. The timing editor edits lines, not words

Phase 5's editor (`#/edit/<song>`, `src/lyrics/edit.ts`) works on whole lines: play one, nudge
it by 0.1 s, or tap along to set line starts. A moved line keeps its internal word and syllable
timing, which the aligner gets right far more often than the line position. An overlapping
neighbour is squeezed instead of overlapped.

Taps use the lyrics clock (D34), so they are compensated for the user's offset. Edits stay a
draft, with undo, until Save; leaving with unsaved changes asks first. Line snippets play the
separated vocal alone (or the original in lyrics-only mode); tap along plays the full song.
Word-level editing is left for later: the brief asks for line timing by hand, and the lyrics
check (D26–D30) covers wrong words.

## D36. Hand timing survives re-alignment

Hand-timed words are marked `edited`. Changing the lyrics keeps the old timing aside
(`timing-previous`). When alignment runs again, lines whose normalised text is unchanged
(matched by occurrence, with the same word count) get their hand-set timing back.

So the user fixes words and the machine fixes timing, without undoing manual work. Verified in
the app smoke test: after a word in line 1 changed, the hand-timed lines 2 and 3 were exactly
where the user put them.

## D37. Enhanced LRC as the sharing format

- **Export** writes `[mm:ss.xx]` line tags, `<mm:ss.xx>` word tags and a closing tag, plus
  title, artist, album and length. Players that ignore word tags still show the lines.
- **Import of plain or synced LRC** replaces the lyrics and aligns them as usual.
- **Import with word tags** offers to use the file's timing as is, for a correction shared for
  the same recording. Those words are marked edited (D36). Otherwise the words are aligned to
  the user's recording.
- The file never leaves the device. Export is a download; import reads a local file.

## D38. Song languages are packs

Each song language is a folder in `src/languages/<code>/` with its number words, syllable rules
and a pack entry: aligner, Whisper code, optional accuracy pack, words for detecting the
language, and lyrics-check data. Shared code (aligner text, syllables, numbers, the lyrics check,
the align stage's choice of model) asks the pack and never checks for a language itself. Adding
a language is a folder plus one line in `src/languages/index.ts` (docs/LANGUAGES.md); a test
checks every registered pack.

Settings has the languages the user sings in (all by default). They limit language detection and
the lyrics language menu (plus a song's current language), and decide which models the offline
download fetches. Interface languages stay separate (`src/app/i18n.ts`).

## D39. Offline use: the one service worker caches the app

A scope has one service worker, so `public/sw.js` does both jobs: it adds the isolation headers
(D4) and caches the app. The build writes the list of the app's files and a hash of their
contents into it (`vite.config.ts`, about 30 MB, mostly ONNX Runtime's WASM; source maps are left
out). The cache is named after the hash.

- **First visit.** The worker takes control at once, so the page reloads into isolation without
  waiting for 30 MB. The app then asks it to cache the files, and asks again at every start
  while online, which fills any gaps.
- **Updates.** A new worker caches its version completely, then waits. The app shows "A new
  version is ready · Reload"; otherwise the update applies once every tab is closed. A running
  page never loses the files of its own version.
- **Serving.** Pages come from the network first, with a 4 s timeout, then from the cache.
  Other files come from the cache first. Every same-origin response gets the isolation headers,
  cached or not.
- **Models.** These stay in the app's own caches (`canta-models-v1`, and `transformers-cache` for
  transformers.js), which the worker never deletes. Settings → **Use offline** lists the app,
  the separation model for this device and the aligner for the user's song languages (the speech
  model for the lyrics check is optional). It shows sizes and what is on the device, and
  downloads the rest with progress.
- **Offline.** The header says so; LRCLIB search is disabled with a note; adding a song whose
  separation model is missing explains why instead of starting. A stage whose model is missing
  stops before doing any work, with the reason.

Models are not downloaded on first visit: 300–500 MB is the user's choice, and it happens
anyway at the first song.

## D40. Accessibility check with axe-core

`scripts/a11y.mjs` runs axe-core on every screen, in light and dark mode and in both interface
languages, and checks the keyboard path: a skip link, focus moving to the new screen, a visible
focus outline, and the player by keyboard alone. axe-core (MPL-2.0) is an exact-pinned
devDependency, used only by this script and never shipped. The check needs no downloads: it uses
lyrics-only mode with blocked model requests, and timing from the fixture's LRC.
