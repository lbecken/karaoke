# Phone browser runtime feasibility for larger ASR models (iPhone 11, Galaxy S23), December 2026

Scope: runtime feasibility only (memory, backends, speed, fallbacks). Research done 2026-12-02. Every claim is dated where the source gives a date. "Measured" means a number someone reported from a real run; "estimate" means arithmetic in this file, shown step by step.

Canta's own baseline (from `docs/PHASE0.md`, measured 2026-11-29):
- M4 Max, Chrome 156, WebGPU: Whisper small (fp32 encoder / q4 decoder) took 10.5 s for a 4:15 song (31x realtime), with 1428-1499 MB peak GPU buffers and 1186 MB peak WASM. Demucs fp16 chain: 1433 MB GPU. MMS aligner: 1102-1279 MB GPU.
- Headless Chromium, WASM 4 threads: whisper-tiny-q8 ran at 3.6x realtime with a 245 MB WASM peak. demucs-fp32 peaked at 2389 MB WASM.
- iPhone 11, iOS 18.7, Chrome for iOS (WebKit): no WebGPU. The tab was killed twice during demucs-fp32 on WASM.

---

## 1. iPhone 11 (A13, 4 GB): OS, WebGPU, memory ceilings, storage

### Takeaway
The iPhone 11 can run iOS 26 and iOS 27, so Safari 26+ WebGPU is available on it in principle. Nobody has published an A13-specific WebGPU limits dump or an ML run on it. The binding constraint is the per-WebContent-process jetsam limit. That limit is 2048 MB on newer iPhones, and an Apple engineer says it is "somewhat lower" on iPhones with less RAM, so plan for about 1.2-1.5 GB on a 4 GB iPhone 11 (estimate). GPU buffers and the WASM heap count against the same limit. Whisper large-v3-turbo only just fit on an 8 GB iPhone 16e (1972 of 2048 MB), so it will not fit on an iPhone 11 in a browser. Whisper small or base is the realistic ceiling.

### Cited Findings
**OS support**
- iOS 27 supports iPhone 11 and newer, the same list as iOS 26. Apple confirmed this at WWDC on 2026-06-08, and iOS 27 shipped in September 2026. Apple Intelligence features are not available on iPhone 11. — [MacRumors 2026-06-08](https://www.macrumors.com/2026/06/08/ios-27-supports-iphone-11-newer/); [MacRumors 2026-09-14](https://www.macrumors.com/2026/09/14/ios-27-compatible-iphones/)

**WebGPU on iOS**
- Safari 26 ships WebGPU on iOS and iPadOS 26. Earlier iOS releases do not enable it by default. — [WebGPU in iOS 26](https://appdevelopermagazine.com/webgpu-in-ios-26/); [web.dev](https://web.dev/blog/webgpu-supported-major-browsers)
- Apple's WWDC25 WebGPU session says shader-f16 is "supported on all Apple devices" but is still optional, so check for it. web3dsurvey lists shader-f16 at 100% on Apple GPUs in Safari, with no per-chip breakdown. — [WWDC25 session 236](https://developer.apple.com/videos/play/wwdc2025/236/); [web3dsurvey shader-f16](https://web3dsurvey.com/webgpu/features/shader-f16)
- A WebKit bug in Safari 26 and iOS 26.5 rejects render pipelines whose fragment shader writes an f16 output. This is a render-path bug, not compute, so ORT compute shaders are probably unaffected (inference). — [orktes/jsui PR #213](https://github.com/orktes/jsui/pull/213)
- WebKit before iOS 26.2 lacks `GPUDevice.adapterInfo`, which onnxruntime-web reads. On iOS 26.0 and 26.1 no ORT WebGPU model ran at all: the error was "another WebGPU EP inference session is being created". The fix is a shim that defines `adapterInfo` from `adapter.info` (musetric #1086, Oct 2026). — [musetric issue #1088](https://github.com/musetric/musetric/issues/1088)
- An iPhone 14 Pro Max on iOS 26.6.2 (Safari 26.6.1) reported these WebGPU limits (Sep 2026): maxStorageBufferBindingSize and maxBufferSize of 1 GB, workgroup storage of 32 KB, 1024 invocations, shader-f16 yes, subgroups no. About 81% of iOS devices in web3dsurvey report a binding size of at least 1 GiB. Some projects still treat 128-256 MB per binding as the practical phone cap. — [Nehanth/pooled #207](https://github.com/Nehanth/pooled/issues/207); [web3dsurvey maxStorageBufferBindingSize](https://web3dsurvey.com/webgpu/limits/maxStorageBufferBindingSize)
- The musetric turbo export uses query-block attention to cut the encoder's peak score tensor from 171.7 MiB to 28.6 MiB, "to fit the 128 MiB WebGPU binding limit on mobile GPUs". — [musetric/whisper-large-v3-turbo-onnx](https://huggingface.co/musetric/whisper-large-v3-turbo-onnx)
- Safari kills the GPU process if a Metal command buffer is still incomplete 3 s after submission (WebKit `Queue::commitMTLCommandBuffer`). This was observed on an iPhone 16 Pro Max on iOS 27.2 in Nov 2026, and the fix was to size each pass to about 1 s. — [tanstack-ai-browser #27](https://github.com/daveycodez/tanstack-ai-browser/issues/27)

**Memory limits (jetsam)**
- iPhone 16e (A18, 8 GB) on iOS 27.0.1 (Oct-Nov 2026): the WebContent process has a hard limit of 2048 MiB (`exceeded mem limit: ActiveHard 2048 MB (fatal)`). The limit depends on process type, not device RAM; iPads allow 5120 MiB. WebGPU buffers count against the limit. JavaScriptCore can add a 2-3 GiB malloc spike while onnxruntime-web compiles in a fresh page. — [musetric #1088](https://github.com/musetric/musetric/issues/1088)
- iPhone 16 Pro Max on iOS 27.2: `per-process-limit … 2097155KB`, which is about 2 GB. — [tanstack-ai-browser #27](https://github.com/daveycodez/tanstack-ai-browser/issues/27)
- A Safari engineer on WebKit bug 277848 says iPhone WebContent processes have a soft limit of about 1.5 GB, "somewhat lower on iPhone models with less RAM". A tester saw about 3 GB on iPhone 15 Pro. — [WebKit bug 277848](https://bugs.webkit.org/show_bug.cgi?id=277848)
- Lapcat (Jan 2026, iOS 26.2) says there is no fixed threshold: pages crashed at about 100 MB on an iPhone SE 3 and about 200 MB on an iPad 8 under memory pressure. — [lapcatsoftware 2026/1/7](https://lapcatsoftware.com/articles/2026/1/7.html)
- iPhone 12 Pro: about 1.5 GB, or about 3 GB right after a reboot, falling to about 1.5 GB after a few days. — [Apple forums 761666 via pooled #207](https://developer.apple.com/forums/thread/761666)
- No published WebContent limit exists for a 4 GB iPhone 11. A Nov 2026 project working on an iPhone 11 (iOS 16.4.1) states "a 4 GB iPhone's foreground WebContent limit is not published". — [Meridian #330](https://github.com/veeresh-bikkaneti/Meridian/issues/330)

**ML-in-browser behaviour on iPhone**
- When "auto" picked WebGPU on an iPhone, the Whisper encoder loaded in fp32 plus a 242 MB phoneme model, and the page was killed on every load. The fix routes iPhone, iPad and any device with 4 GB of RAM or less to WASM. It also leaves a crash breadcrumb so the next start steps down WebGPU -> WASM -> low-memory mode. — [schwa PR #3, 2026-10-19](https://github.com/preetsingh-007/schwa/pull/3)
- transformers.js v3 had crash and reload loops on iOS with whisper-base (Safari and Chrome, iOS 18 era). Downgrading to 2.15.1 avoided them. — [transformers.js #1241](https://github.com/huggingface/transformers.js/issues/1241); [#1242](https://github.com/huggingface/transformers.js/issues/1242)

**Load-path memory issues (transformers.js 4.3.2, Nov 2026)**
- On a cache miss, transformers.js holds a large `.onnx_data` file in memory twice. A 760 MB file produced a peak of about 1.5 GB of JS buffers and the tab was killed at the end of the download.
- Safari's GC never freed the 760 MB weights ArrayBuffer after session creation. The fix is to detach it with `ArrayBuffer.prototype.transfer(0)`.
- ORT's JSPI build, instead of Asyncify, gave about 730 MB lower tab peak and about 15% faster generation on Safari.
- Streaming external weights from OPFS via `session_options.externalData` kept a 1.09 GB-weight 1.7B LLM within the iPhone limit.
- Upstream issues: transformers.js #1827, #1747 and #1835, and onnxruntime #33964.
- Source: [tanstack-ai-browser #27](https://github.com/daveycodez/tanstack-ai-browser/issues/27)

**WASM Memory64 and storage**
- Memory64 landed in Safari Technology Preview 251 (2026-08-26) and 252 (2026-09-11). caniuse lists it as unsupported through Safari iOS 27.2, so it is not in stable iOS. — [STP 251](https://webkit.org/blog/18194/release-notes-for-safari-technology-preview-251/); [caniuse](https://caniuse.com/wf-wasm-memory64)
- Storage quota: since iOS 17, a browser or Home Screen web app gets about 60% of disk per origin, and all origins together are capped at 80% of disk. — [MDN](https://developer.mozilla.org/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria); [WebKit storage policy](https://webkit.org/?p=14403)
- Eviction: Safari deletes script-writable storage after 7 days of Safari use without interaction with the site. Home Screen web apps are exempt (they have their own day counter). Persistent mode (`navigator.storage.persist()`) excludes an origin from eviction. Whether OPFS is covered by the 7-day rule is an open WebKit question. — [web.dev](https://web.dev/articles/storage-for-the-web); [WebKit storage policy](https://webkit.org/?p=14403); [WebKit bug 276998](https://bugs.webkit.org/show_bug.cgi?id=276998)

### Inferences
- **WebContent budget on iPhone 11 (estimate).** On an 8 GB iPhone the limit is 2048 MB, and Apple says it is lower with less RAM. Take a planning budget of about 1.2-1.4 GB for everything the page holds: WASM heap, GPU buffers, JS buffers and JSC malloc. This is unverified and needs a test page on the device.
- **Turbo does not fit.** musetric's turbo needed a 1972 MB WebContent peak on iPhone 16e (q4 encoder 433 MB, fp16 decoder 318 MB, external weights, one window per call). That is about 500-700 MB over the estimated iPhone 11 budget. Turbo in a browser on iPhone 11 is not feasible.
- **Canta's current whisper-small config would be killed.** It uses about 1.43 GB GPU plus 1.19 GB WASM = 2.6 GB. Even with external data (musetric cut WASM from 1080 to 272 MiB), it would still be about 1.4 GB GPU plus 0.3 GB WASM = 1.7 GB, over the iPhone 11 budget.
- **Whisper small on iPhone 11 is borderline.** It needs a q8 or q4 encoder, external weights, ORT's GPU buffer pool kept small, and a fresh worker or page per stage.
- **Whisper base is the safe tier for iPhone 11.**
- **Demucs and A13 WebGPU.** On iPhone 11, Demucs on WebGPU (fp16 chain, 1.43 GB GPU on desktop) is itself probably over budget. musetric needed a distilled separator (about 1.55 GB) even on an 8 GB iPhone.
- **Large models need persistent storage.** For 0.5-1 GB of models, use a Home Screen install plus `navigator.storage.persist()` and OPFS, which avoids the 7-day eviction and the double copy on download.

### Gaps
- No public WebGPU limits dump (maxBufferSize, maxStorageBufferBindingSize, shader-f16) or ML run specifically on A13 under iOS 26/27 was found. The owner should run Canta's device report on iOS 26+ to get them.
- No published WebContent jetsam limit for 4 GB iPhones was found.
- Whether OPFS counts toward the 7-day ITP deletion is unresolved.

---

## 2. Galaxy S23 (Snapdragon 8 Gen 2, Adreno 740, 8 GB, Chrome Android)

### Takeaway
Chrome Android has WebGPU on Android 12+ with Qualcomm GPUs. The closest measured data is musetric's Whisper large-v3-turbo (q4 encoder, fp16 decoder) on WebGPU in Chrome:
- Adreno 750 (S24 Ultra): about 33 s per 30 s window, with model load about 24 s.
- Adreno 660: about 63 s per 30 s window.

The Adreno 740 should land between them, so turbo is feasible on S23 at roughly 0.7-0.9x realtime (estimate). Watch two known Adreno bugs: an ORT 1.30 subgroups crash in Qualcomm's shader compiler, and the tiled-Transpose bug on Adreno 6xx/730.

### Cited Findings
- **Turbo on Adreno, measured (Sep 2026, Chrome 153).** musetric ran whisper-large-v3-turbo in Chrome on Android with ORT WebGPU, measuring the median of 3 loads on 30 s of sung audio:

  | GPU (phone) | onnxruntime-web | Model load | First 30 s window | Second 30 s window |
  |---|---|---|---|---|
  | Adreno 750 (S24 Ultra, Android 16) | 1.29 | 24.2 s | 33.1 s | 33.5 s |
  | Adreno 750 | 1.30, subgroups off | 24.6 s | 31.4 s | 32.2 s |
  | Adreno 660 (OnePlus 9RT) | 1.29 | 26.8 s | 64.1 s | 63.2 s |

  - The Adreno 660 had thermal outliers up to about 100 s per window.
  - Output was deterministic across devices.
  - Source: [musetric #901](https://github.com/musetric/musetric/issues/901)
- **ORT 1.30.0 subgroups crash.** The MatMulNBits subgroup path crashes Qualcomm's shader compiler (`libllvm-qgl.so`, SIGSEGV) on Adreno 750. Workaround: create the WebGPU device without the `subgroups` feature; it costs no speed. Forcing MatMulNBits nodes to CPU instead took about 92 s per window. — [musetric #901](https://github.com/musetric/musetric/issues/901); [#1139](https://github.com/musetric/musetric/issues/1139)
- **Per-token decode times.** A cached decoder step took 49.7 ms on Adreno 750, against 20.1 ms on desktop NVIDIA. Per-token decode on Adreno 660 is 266-325 ms. — [musetric turbo model card](https://huggingface.co/musetric/whisper-large-v3-turbo-onnx)
- **Memory with external weights.** On Adreno phones, external weights cut WASM from 1080-1445 MiB to 272 MiB and RAM by 1.2-1.6 GiB, with no change in speed or GPU memory. Using an fp16 decoder instead of q4 cut peak VRAM from 4089 to 3101 MiB (desktop measurement). — [musetric PR #1159](https://github.com/musetric/musetric/pull/1159); [model card](https://huggingface.co/musetric/whisper-large-v3-turbo-onnx)
- **Tiled-Transpose bug.** ORT WebGPU's shared-memory tiled Transpose computes wrong results on Adreno 730 (8+ Gen 1): 40 of 235 single-op models failed, and an unpadded tile for Qualcomm fixed it (Sep 2026, native Dawn build). Whether other generations are affected is unknown. — [onnxsim PR #1993](https://github.com/onnxsim/onnxsim/pull/1993)
- **Earlier Adreno 730 validation error.** ORT #21970 (2024) reported a WebGPU validation error on SM8450 (Adreno 730) that did not occur on SM8250. — [onnxruntime #21970](https://github.com/microsoft/onnxruntime/issues/21970)
- **LiteRT.js on Adreno 8xx.** CompiledModel gives correct output only on the first inference on Adreno 8xx (Galaxy Z Fold 7, Chrome 149). The reporter suspects a Qualcomm Vulkan driver regression. — [LiteRT #8065](https://github.com/google-ai-edge/LiteRT/issues/8065)
- **Native NPU upper bound (Qualcomm AI Hub, QNN, 30 s input, max 200 tokens).** On 8 Gen 3, the whisper-large-v3-turbo encoder takes about 400 ms and the decoder about 7.8 ms per token, with peak memory under 75 MB per component. No 8 Gen 2 row is listed. — [qualcomm/Whisper-Large-V3-Turbo](https://huggingface.co/qualcomm/Whisper-Large-V3-Turbo)
- **Whisper-small encoder on S23 GPU (TFLite).** AI Hub reports 687 ms; the model card table gives 967 ms (older) and 1245 ms (newer). — [AI Hub job](https://aihub.qualcomm.com/jobs/jpvrdrkk5); [qualcomm/Whisper-Small](https://huggingface.co/qualcomm/Whisper-Small)
- **WASM heap cap (historical).** Chromium bug 40747423 (around Chrome 88, marked Fixed) reported Chrome Android capping the WASM heap at about 500 MB because the browser was 32-bit. No current figure was found. — [Chromium 40747423](https://issues.chromium.org/issues/40747423)

### Inferences
- **Turbo speed on S23 (estimate).** Assume the Adreno 740 is 0.75-0.95x the Adreno 750, taking the generational gap as roughly 20-30% (unverified). Per 30 s window: 33 s / 0.95 = 35 s to 33 s / 0.75 = 44 s. A 4-min song is 8 windows, so 280-352 s, plus about 25 s load = **about 5-6.5 min, or 0.6-0.8x realtime**. Expect worse under thermal throttling: the Adreno 660 had outliers of +50%.
- **Whisper small on S23 WebGPU (estimate).** Its encoder has about 88M parameters against about 635M for turbo, and its decoder is 12 layers at d=768 against 4 layers at d=1280. Assume about 3-4x faster than turbo, giving about 9-15 s per window, so 8 windows = **about 1.2-2 min per song**.
- **Memory on S23.** 8 GB of RAM leaves room for a turbo peak of about 2-2.7 GB (musetric's desktop estimate before external weights was about 2.66 GB). No per-tab hard limit was found, and Android's low-memory killer depends on background apps. Use external weights.
- **Required ORT settings on Adreno.** Pin or patch ORT so the device is created without `subgroups`, and test the Transpose path, because the Adreno 740 has not been tested by anyone in these sources.

### Gaps
- No Adreno 740 (S23) WebGPU ML benchmark of any kind was found. Its WebGPU limits are also unknown.
- No current Chrome Android WASM heap ceiling or per-tab memory limit was found.
- No reports were found of Parakeet, Gemma 3n or other audio-LLMs running in Chrome Android on the S23.

---

## 3. Runtime options (December 2026 state)

### Takeaway
onnxruntime-web via transformers.js remains the only path with real phone evidence for Whisper-turbo-class models (musetric, Oct-Nov 2026). Lowest memory comes from:
- external weights (`.onnx_data`) streamed from OPFS;
- the JSPI build;
- detaching JS weight buffers;
- an fp16 decoder;
- a q4 encoder;
- one window per call on iOS.

Other runtimes:
- **parakeet.js** (ORT, WebGPU encoder plus WASM decoder) is the practical Parakeet path.
- **whisper.cpp WASM** is documented only up to small and is CPU-only.
- **sherpa-onnx WASM** is CPU-only.
- **WebNN** is not available on Android or iOS.
- **Chrome Prompt API audio** is not available on Android.

### Cited Findings
- **Whisper turbo in onnxruntime-web/transformers.js (onnx-community).** The download is about 983 MB, with about 1.6 GB of GPU memory on WebGPU or about 1.1 GB on CPU (demo page claims). The int8 encoder is 645 MB against 425 MB for q4. — [onnx-community/whisper-large-v3-turbo](https://huggingface.co/onnx-community/whisper-large-v3-turbo); [Voice-Message-Transcriber](https://github.com/RobertoReale/Voice-Message-Transcriber)
- **musetric's turbo needs a custom decode loop.** It requires a host-side K/V step and per-token stepping, which the stock transformers.js pipeline does not do. It also needs shader-f16. — [musetric model card](https://huggingface.co/musetric/whisper-large-v3-turbo-onnx)
- **WebGPU GPU-memory leak (transformers.js #1739, open 2026-08-03 to 2026-11-26).**
  - Original report: about 650 MB of leaked GPU memory per 30 s chunk with whisper-small_timestamped, fp32 encoder and q4 decoder. That is Canta's configuration.
  - Later report: about 100 MB per window with `return_timestamps:'word'`.
  - Fix PR #1968 (dispose the KV cache) keeps memory flat but is not merged. Canta already patches this (DECISIONS.md).
  - Source: [transformers.js #1739](https://github.com/huggingface/transformers.js/issues/1739)
- **ORT buffer pool on WebGPU.** onnxruntime-web reuses a freed buffer only for a tensor of the same size, so the pool grows with every distinct shape (about 1.2-1.3 GiB for one vocal separator). Options to shrink it were tried and rejected. — [musetric #1088](https://github.com/musetric/musetric/issues/1088)
- **whisper.cpp WASM** is documented to run "all models up to size small inclusive". It needs WASM SIMD, and there is no WebGPU in the official example. — [whisper.wasm README](https://cdn.jsdelivr.net/npm/nodejs-whisper@0.3.0/cpp/whisper.cpp/examples/whisper.wasm/README.md)
- **Parakeet TDT 0.6B in the browser.** parakeet.js uses onnxruntime-web with a WebGPU encoder and WASM decoder. An int4 v3 export is about 409 MB and int8 about 890 MB. A sidecar file over 2 GB cannot load in browsers. — [parakeet.js](https://github.com/ysdede/parakeet.js); [efederici int4](https://huggingface.co/efederici/parakeet-tdt-0.6b-v3-onnx-int4); [nasedkinpv int8](https://huggingface.co/nasedkinpv/parakeet-tdt-0.6b-v3-onnx-int8)
- **TDT in transformers.js.** A demo runs TDT models through transformers.js v4. — [tdt-webgpu-demo](https://github.com/ysdede/tdt-webgpu-demo)
- **sherpa-onnx WASM** runs ORT without WebGPU, so it is CPU-only (comparison table). — [search summary via parakeet.js discussion](https://huggingface.co/nvidia/parakeet-tdt-0.6b-v2/discussions/56)
- **WebNN.** The Chrome origin trial ran M146-M148, and Android was excluded on 2026-02-13 for immaturity. Android supports only CPU inference; GPU and NPU are incomplete. Nothing for Safari. — [blink-dev](https://mid.mail-archive.com/blink-dev@chromium.org/msg15857.html); [Phoronix](https://phoronix.com/news/chrome-146-beta)
- **Chrome Prompt API (Gemini Nano).** Audio input is documented but needs a GPU. Chrome for Android and iOS are "not yet supported" by the Gemini Nano APIs. — [Chrome Prompt API docs](https://developer.chrome.com/docs/ai/prompt-api)
- **Web Speech API on-device.** `processLocally` exists. Chrome's May 2026 Intent to Ship adds an on-device `quality` option (command, dictation or conversation). No confirmation for Chrome Android or Safari. It is also a live-mic speech API, unlikely to suit sung lyrics from a separated file (inference). — [MDN processLocally](https://developer.mozilla.org/docs/Web/API/SpeechRecognition/processLocally); [blink-dev Intent to Ship](https://groups.google.com/a/chromium.org/g/blink-dev/c/P8P-x7AnC6I)
- **Small LLMs on iPhone through transformers.js.** These LLMs fit only with the OPFS, detach, JSPI and chunked-prefill workarounds: LFM2.5 1.2B and LFM3 1.7B at q4f16 on iPhone 16 Pro Max, iOS 27.2. Qwen3.5 2B (1.38 GB of weights) does not fit. — [tanstack-ai-browser #27](https://github.com/daveycodez/tanstack-ai-browser/issues/27)

### Inferences
- **Low-memory recipe for Canta, ranked by measured effect:**
  1. Load Whisper weights as external data, never embedded. WASM fell from 1080 to 272 MiB.
  2. Use the JSPI ORT build where available. Tab peak fell by about 730 MB on Safari.
  3. Stream from OPFS and detach the ArrayBuffers after session creation.
  4. Use a q4 encoder, an fp16 decoder and an fp16 KV cache.
  5. Process one 30 s window per call on iOS.
  6. Run a new worker per stage, which Canta already does. A Safari GPU process may keep its own pool, so consider a page reload between heavy stages; musetric proposed this but did not test it.
  7. Keep each GPU dispatch under 3 s on Safari.
- **Disabling the arena and mem-pattern did not help.** Canta measured that it did not lower Demucs's WASM peak. On WebGPU the pool is the problem, and ORT does not offer a best-fit allocator.
- **Audio-LLMs of 1-4B parameters are not feasible on iPhone 11 in a browser.** 1.2-1.7B text LLMs only just fit an 8 GB iPhone with heavy workarounds.
- **The S23 may manage a 1-2B audio-LLM at q4.** No ASR audio-LLM browser report was found.

### Gaps
- No reports found on MLC WebLLM, LiteRT.js or MediaPipe running Gemma 3n audio in a browser, on wllama with an audio mmproj, or on ExecuTorch web, Candle, ratchet or Burn running ASR on phones.
- No transformers.js v4 support matrix for Voxtral, Granite Speech or Gemma 3n audio was checked. Other researchers cover the catalogue.
- No published peak-memory table for Whisper tiny through medium in ORT-web on phones was found. musetric's turbo figures are the only phone numbers.

---

## 4. Speed estimates for about 4 min of vocals

### Takeaway
- **S23, WebGPU:** turbo about 5-6.5 min, small about 1-2 min (estimates anchored to Adreno 750/660 measurements).
- **iPhone 11:** turbo is out on memory grounds. Whisper small on WASM is likely 15-40+ min, and on WebGPU, if it fits, perhaps 3-8 min. These are loose estimates and need a device run.
- **Native upper bounds** are 10-30x faster: Qualcomm NPU turbo would be about 10-15 s per song.

### Cited Findings
- Adreno 750, turbo WebGPU: 31-33 s per 30 s window. Adreno 660: 61-64 s. — [musetric #901](https://github.com/musetric/musetric/issues/901)
- iPhone 16e (A18, iOS 27), musetric full pipeline: about 9 min per track. That covers separation, turbo transcription, rhythm and key/chords, with no per-stage times. — [musetric #1088](https://github.com/musetric/musetric/issues/1088)
- Desktop RTX 3060, turbo: 16.2x realtime with 4 windows per call, 12.7x with 1 window per call (one window per call is about 20% slower). — [musetric #1158](https://github.com/musetric/musetric/issues/1158)
- Qualcomm 8 Gen 3 NPU turbo: encoder 0.40 s and decoder 7.8 ms per token. S23 GPU whisper-small encoder (TFLite): 0.69-1.25 s. — [qualcomm/Whisper-Large-V3-Turbo](https://huggingface.co/qualcomm/Whisper-Large-V3-Turbo); [qualcomm/Whisper-Small](https://huggingface.co/qualcomm/Whisper-Small)
- WhisperKit support tables mark unquantized large-v3-turbo "Not Supported" even on iPhone 15, 16 Pro and 16e. Compressed variants (954 MB, 632 MB) are supported on those phones. Older WhisperKit benchmark data shows only tiny.en and base runs on an iPhone 11 (iOS 17.6.1). — [WhisperKit support CSV](https://huggingface.co/spaces/argmaxinc/whisperkit-benchmarks/blob/a2b7a6bfea201c7999d01f13996da2a46f0fd67c/dashboard_data/support_data_c814cae.csv)
- A 2026 iOS guide recommends Whisper base as the fallback for iPhone SE and iPhone 11. — [forasoft](https://www.forasoft.com/blog/article/speech-recognition-with-neural-networks-on-ios-1621)
- Desktop Chrome WASM: whisper-base.en fp32 at about 3.4x realtime; tiny.en int8 single-threaded at 1.7x realtime (int8 slower than fp32 there). — [dev.to benchmark](https://dev.to/zephyrwr6k/we-benchmarked-whisper-in-browser-wasm-across-linux-windows-and-macos-4-surprises-in-the-data-3132)
- whisper.cpp native on iPhone 15 Pro: small.en Q5_1 at an RTF of about 0.4-0.5, and medium at about 1.2 (unverified blog). — [jvoltci whisper.cpp notes](https://jvoltci.github.io/mosaic/edge-ai/multimodal/whisper-cpp)

### Inferences (arithmetic shown)
- **(c) S23 WebGPU, turbo:** 8 windows x 35-44 s + 25 s load ≈ **5.1-6.3 min**.
- **(c) S23 WebGPU, small:** 8 x (9-15 s) + about 10 s load ≈ **1.4-2.2 min**.
- **(c) S23 native NPU upper bound, turbo:** per window 0.4 s encoder + 100 tokens x 7.8 ms = 1.2 s. 8 windows = **about 10 s**. That uses the 8 Gen 3 figure; 8 Gen 2 is perhaps 1.3-1.6x slower (unverified).
- **(c) S23 WASM, small.**
  - Canta's desktop WASM tiny-q8 ran at 3.6x realtime.
  - Small has about 6x the parameters of tiny (244M vs 39M), so desktop WASM small ≈ 3.6/6 ≈ 0.6x realtime.
  - Assume the 8 Gen 2 is about 1.5-2x slower per thread than the desktop CI runner (unverified). That gives about 0.3-0.4x realtime, so **10-13 min**.
  - WASM turbo is about 4-6x slower again: **about 45-80 min**. That is impractical but technically within "minutes to an hour".
- **(a) A13 WASM, 2-4 threads.**
  - The A13 has 2 performance cores and 4 efficiency cores, so effective parallelism is about 2-3. Assume about 2.5-3.5x slower than the desktop run.
  - Small ≈ 0.6 / 3 ≈ 0.2x realtime, so **about 15-25 min**, if memory allows. A q8 small is about 250 MB of weights plus activations and threads, around 0.6-0.9 GB in total (estimate).
  - Base ≈ 1.5x realtime, so about 3 min.
  - Turbo is ruled out by memory.
- **(b) A13 WebGPU.**
  - The A13 GPU is a 4-core Apple GPU, roughly comparable to an Adreno 660 in FP32 throughput (unverified).
  - From the Adreno 660 turbo figure of about 63 s per window, and small being about 3-4x lighter, small would take about 16-21 s per window, so **about 2.5-3.5 min per song**.
  - The 3 s Metal command-buffer watchdog is a risk for large single dispatches on a slow GPU.
- **WhisperKit A13 bound.** Argmax tests and lists only tiny and base for iPhone 11. Even natively, turbo on A13 is not a supported configuration (inference from the support data).

### Gaps
- No measured Whisper speed on A13 in any browser or in WhisperKit beyond tiny and base.
- No measured whisper.cpp numbers for 8 Gen 2.
- The relative throughput of A13, Adreno 740 and Adreno 750 GPUs on WebGPU compute is assumed, not measured.

---

## 5. Native escape hatches, PWA, companion processing

### Takeaway
Fallbacks while staying "a web app":
- **Android:** a Capacitor shell with a native ASR plugin (sherpa-onnx, or QNN/LiteRT on NPU). It is 10-30x faster and has no browser memory cap.
- **iOS:** a native plugin does not lift the WebContent cap if models still run in the WKWebView; musetric rejected app-process inference to stay web-only. It must run models in the app process, which has a separate and larger budget.
- **iPhone 11 has no Apple SpeechTranscriber** (reported).
- **WhisperKit on A13** realistically means base or small.
- **Companion desktop over LAN.** The owner's Mac already does the whole pipeline in about 30 s. This is the most capable fallback for iPhone 11, and audio stays on the owner's devices. Inference: it needs a local HTTPS or WebRTC data channel, and mixed-content rules from a GitHub Pages origin are an obstacle.

### Cited Findings
- **Hidden WKWebView executor.** musetric runs models in a hidden 1x1 WKWebView in a native iOS app. Everything counts toward the 2048 MiB WebContent limit. No supported way to raise that limit exists. Running models natively in the app process was rejected for product reasons, not technical ones. — [musetric #1088](https://github.com/musetric/musetric/issues/1088)
- **Apple SpeechTranscriber (iOS 26).** It has unpublished hardware requirements; Apple says to check `isAvailable`, and suggests DictationTranscriber for older hardware. Developers report iPhone 11 and SE 2 as unsupported. — [Apple forums 802863](https://developer.apple.com/forums/thread/802863); [807739](https://developer.apple.com/forums/thread/807739); [801197](https://developer.apple.com/forums/thread/801197)
- **WhisperKit compressed turbo variants.** Supported on iPhone 15 and 16-class phones: 632 MB and 954 MB variants. No iPhone 11 column in the current support data. — [WhisperKit support CSV](https://huggingface.co/spaces/argmaxinc/whisperkit-benchmarks/blob/a2b7a6bfea201c7999d01f13996da2a46f0fd67c/dashboard_data/support_data_c814cae.csv)
- **Qualcomm native turbo (QNN).** About 400 ms per 30 s encoder on 8 Gen 3, with under 75 MB peak per component. — [qualcomm/Whisper-Large-V3-Turbo](https://huggingface.co/qualcomm/Whisper-Large-V3-Turbo)
- **musetric's iOS build** requires iOS 26 (first with WebGPU). WebGPU in WKWebView creates an adapter and device on iOS 26.1. — [musetric PR #1087](https://github.com/musetric/musetric/pull/1087)

### Inferences
- **iOS native path.** For iPhone 11, a Capacitor app with WhisperKit (base or small, CoreML/ANE) or whisper.cpp (Metal, small q5) in the app process sidesteps the WebContent cap. It cannot reach turbo-class accuracy on 4 GB, by the support data.
- **Android native path.** For S23, Capacitor plus sherpa-onnx or QNN could run turbo or Parakeet natively in about 10-60 s per song.
- **PWA install** does not raise memory limits. It only helps storage persistence and Wake Lock.

### Gaps
- No confirmation that WebNN or Chrome built-in audio AI ships on Android in 2026 (both were excluded or unsupported as of the sources).
- No numbers found for WhisperKit large-v3-turbo on A13. It is likely unsupported.

---

## 6. Thermal throttling, backgrounding, Wake Lock

### Takeaway
A multi-minute job must stay in the foreground with the screen on, and must checkpoint per window so a kill or reload can resume.

### Cited Findings
- Screen Wake Lock works on iOS 16.4+, was fixed for Home Screen apps in iOS 18.4, and is released when the page is hidden. — [pooled #207](https://github.com/Nehanth/pooled/issues/207)
- The Adreno 660 showed single thermal outliers of up to about 100 s per window against 63 s typical, about +55%. — [musetric #901](https://github.com/musetric/musetric/issues/901)
- iOS killed the WebContent process repeatedly. Later the whole WebKit GPU process died, giving the misleading error "could not get a WebGPU adapter". — [musetric #1088](https://github.com/musetric/musetric/issues/1088)
- iOS shows "This webpage was reloaded because it was using significant memory" when it kills a page for memory. — [pooled #207](https://github.com/Nehanth/pooled/issues/207)

### Inferences
- **Checkpointing.** Persist each 30 s window's transcript in IndexedDB as it completes, and use a startup breadcrumb so a reload steps down a model tier (the schwa pattern).
- **Backgrounding.** Warn users not to switch apps: iOS suspends hidden tabs, and Android Chrome may discard them.
- **Thermal headroom.** Add about 30-50% to phone time estimates for throttling on long songs.

### Gaps
- No quantitative data on A13 or 8 Gen 2 thermal throttling under sustained WebGPU compute in a browser.
