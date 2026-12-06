# Verify lyrics against audio, don't transcribe them

**Audio-only transcription will not get Canta under 5% word error rate (WER) on a realistic mix of songs, on any device or with any model size, in December 2026.** Our own pilot ran 10 English Jam-ALT songs through the app's exact pipeline. Whisper small scored **45.4%** corpus WER, with a 29.9% median per song. The best on-device-sized system, large-v3-turbo plus a repetition-loop filter, reached **21.2%**. **No song was under 5% for any system**, and even an oracle that picks the right word from any of nine systems still missed 7.4% of words. The literature agrees. The best open system on Jam-ALT is about 20% WER, the best commercial one 16.1%, and a perfect studio vocal stem still leaves Whisper large-v2 at about 15%. The app's 13-15% figure is real, but it comes from one easy song and 84 words. Easy songs in the pilot scored the same (10-17%). Four harder songs pulled the average to 45%. The realistic route to "<5% lyrics" is **audio-verified lyrics**: transcribe on device, find a matching LRCLIB entry, and use the audio and the MMS aligner to accept, reject or flag each word of that entry. Fall back to an improved transcript, marked as unverified, only when no entry exists. That design is an estimate (1-3% effective WER where an entry exists) and has not been measured yet; it is the first experiment to run. On devices: the **Galaxy S23** can run Whisper large-v3-turbo in Chrome on WebGPU. The **iPhone 11** cannot. Its realistic ceiling in a browser is Whisper small or base, and even small needs memory fixes. On the iPhone 11 the database merge matters most, and a desktop companion is the only way to reach turbo-level accuracy there.

## Why 13% in the app and 45% in the pilot are both right

The two numbers measure different things, and neither one is wrong. The app's figure (DECISIONS.md D15) is **15.5% on the first 84 words of "Sailing"**, scored against an LRCLIB-style reference. That is about 13 errors. The 95% Wilson interval for that is about **9.3-24.7%**, before allowing for errors bunching within lines, which widens it further. So the figure cannot separate 10% from 20% ([alt_state_of_the_art.md §6](<../research_notes/On device sung lyrics transcription/alt_state_of_the_art.md>)). The pilot ported the app's chunker (`segment.ts`) and its greedy decoding line by line. It ran Whisper small on HTDemucs vocals for 10 Jam-ALT English songs, one per genre (3,151 words), and scored them with alt-eval. On the clear pop and indie songs it reproduced the app's figure: **HILA 15.2%, Lower Loveday 10.0%, Cortez 16.7%**. The 45.4% corpus figure comes from four songs between 49% and 185%. One electronic track scored 185% because a single "bum bum bum" loop inserted about 300 words ([empirical_pilot.md §2.1, §2.6](<../research_notes/On device sung lyrics transcription/empirical_pilot.md>)). The **29.9% median** is the fairer "typical song" number for Whisper small as the app runs it.

Three more factors explain the gap, and none of them helps the app's figure hold up. First, **Jam-ALT English is a hard set**. Whisper large-v2 scores 24.73% on its English subset, against 14-16% on German and Spanish ([Syed et al. 2025](https://arxiv.org/html/2506.15514)). A curated commercial pop catalogue is probably easier, and rap and metal are harder. Second, **the reference changes the score**. Scoring the original JamendoLyrics text against the corrected Jam-ALT reference gives 11.1% WER with no ASR involved ([Cífka et al. 2024](https://arxiv.org/html/2408.06370)). An LRCLIB reference can therefore make a transcript look better or worse by several points. Third, **the pilot ran a different runtime**: faster-whisper/CTranslate2 int8 on CPU, not the app's transformers.js q4/fp32 ONNX on WebGPU. Quantisation costs about 0.3-2 points on noisy speech ([arXiv 2511.08093](https://arxiv.org/html/2511.08093v1)). That shifts results by a little, not by the tens of points separating configurations here. Some notes, written before the pilot, said Canta's 13-15% was "already near the published floor". The pilot refutes that. Whisper small is roughly **twice as error-prone as large-v2** on representative material, and every gain estimate that starts from a 14% baseline is optimistic.

## Every measured lever stops well above 5%

The pilot is the only source that measures these levers with small and turbo models on the app's own pipeline. The table separates what we measured from what the literature reports.

| Lever | Result | Evidence |
|---|---|---|
| Whisper small, app settings (baseline) | 45.4% [CI 24.9-71.9], median 29.9% | Pilot, 10 songs |
| + n-gram loop filter ("derep") | 37.0%, never worsened a song | Pilot, 10 songs |
| small, beam 5 + derep | 27.8% | Pilot, 10 songs |
| small + temperature fallback | 37.4% (−7.9 pts, CI spans 0) | Pilot, 10 songs |
| large-v3-turbo, app chunks + derep | **21.2%** [13.7-27.2] | Pilot, 10 songs |
| turbo, long-form, `condition_on_previous_text` on → off | 47.3% → 22.9% (−24.3 pts, 9/10 songs) | Pilot, 10 songs |
| medium + derep / large-v3 / turbo + derep | 23.6% / 19.7% / 17.1% | Pilot, 5 songs only |
| Parakeet TDT 0.6B v2 (English only) | 26.2%, no loops, RTF 0.06 | Pilot, 10 songs |
| Parakeet TDT 0.6B v3 (multilingual) | 40.4% EN, 53.8% ES (mostly deletions) | Pilot, 10 + 4 songs |
| 3-system ROVER vote | 20.2% (−1.0 pt, not significant) | Pilot, 10 songs |
| Oracle over 9 systems | 7.4% floor | Pilot, 10 songs |
| Whisper large-v2, RMS-VAD, best open | 20.35% Jam-ALT, 24.73% EN | [Syed et al. 2025](https://arxiv.org/html/2506.15514) |
| AudioShake v3 (commercial) | 16.1% Jam-ALT | [Cífka et al. 2024](https://arxiv.org/html/2408.06370) |
| Whisper large-v2 on a true studio vocal stem | 14.98% MUSDB-ALT | [Syed et al. 2025](https://arxiv.org/html/2506.15514) |
| Gemini-2.5-Pro / Qwen3-ASR-1.7B | 12.18% / 14.60% on an internal English song set | [Qwen3-ASR report](https://arxiv.org/html/2601.21337) |

Sources: pilot rows from [empirical_pilot.md §2](<../research_notes/On device sung lyrics transcription/empirical_pilot.md>).

**The oracle row decides the question.** Suppose a perfect combiner picks the correct word whenever any of nine Whisper and Parakeet variants produced it. It still misses **7.4%** of reference words. With three systems the floor is 11.6-12.5% ([empirical_pilot.md §2.5](<../research_notes/On device sung lyrics transcription/empirical_pilot.md>)). No decoding trick, vote or text corrector working on these outputs can therefore reach 5%. In the literature, **no full-mix benchmark has a published WER below 10%**. Sub-5% results exist only for Mandarin studio a cappella singing (Opencpop, about 3%) ([Qwen3-ASR report](https://arxiv.org/html/2601.21337)). The error mix explains why. In the best pilot system, after loop filtering, **27 of 40 sampled error regions were genuine mis-hearings** (a word heard as a similar-sounding one, a short phrase misheard). Only 6 were normalisation differences, worth about 1-3 points in total ([empirical_pilot.md §3](<../research_notes/On device sung lyrics transcription/empirical_pilot.md>)). Backing vocals and non-lexical vocables are 8-10% of Jam-ALT reference words, and Whisper deletes about 6 points' worth of them even on a perfect stem ([Syed et al. 2025](https://arxiv.org/html/2506.15514)). **Under 5% per song happens only on easy material.** The best single song was a stripped acoustic track at 6.3%.

Portuguese was not measured. No published sung-Portuguese result exists except one 20-song Jamendo set, where Whisper large-v2 scored 32.7-35.5% ([Huang et al., Interspeech 2025](https://www.isca-archive.org/interspeech_2025/huang25_interspeech.pdf)). In the pilot, Spanish stood in for Portuguese (4 songs, indicative only). Turbo scored **16.8%** and small **39.7%**, a gap of about 23 points, against 6-16 points in English. On this evidence, Whisper small is especially weak outside English, so moving Portuguese users off small matters more than moving English users. This is an inference that still needs a Portuguese measurement.

## Where the notes disagree, and what resolves it

**Vocal separation before Whisper.** The literature mostly says HTDemucs hurts large models. On Jam-ALT, large-v2 went from 27.9% to 33.5% and large-v3 from 32.6% to 46.6% ([Cífka et al. 2024](https://arxiv.org/html/2408.06370)). Another study found it neutral (20.35 vs 20.72) ([Syed et al. 2025](https://arxiv.org/html/2506.15514)). The pilot shows why. The vocal stem **triggers repetition loops** on vocalisations. With loops left in, turbo did better on the mix (21.9% vs 30.6%, 5 songs). With loops filtered, the stem did better (17.1%). For small, the stem beat the mix (45.4% vs 53.2%, CI spans 0) ([empirical_pilot.md §4.8](<../research_notes/On device sung lyrics transcription/empirical_pilot.md>)). The fair reading is that separation is roughly neutral for accuracy once a loop filter runs. Canta should keep the stem, because the MMS aligner needs it anyway.

**Segmentation.** The literature found that RMS-based VAD chunking beats Whisper's native long-form decoding by 7-15% relative, and the techniques note calls Canta's chunker "already best practice". In the pilot, small did better with faster-whisper's long-form decoding (28.4%) than with the app's chunks plus fallback (37.4%). For turbo, app chunks plus derep (21.2%) and long-form without conditioning (22.9%) were statistically the same. The pilot comparison changes two things at once, segmentation and temperature fallback. The app chunker's real weakness is that **it has no loop guard**, not where it cuts. The fix is to keep the chunks and add the filter.

**Prompting and beam search.** In LyricWhiz, a "lyrics" prompt cut WER from 33.21% to 24.25% ([LyricWhiz](https://arxiv.org/html/2306.17103v4)). In the pilot, the prompt "Lyrics:" on small helped on only 2 of 5 songs (CI −34 to +7). Treat prompting as unproven for small models. Beam 5 and temperature fallback each gained about 7-8 points for small, mainly because they suppress the same loop failure that derep removes.

**Large-v3 vs turbo vs v2.** Jam-ALT shows v3 worse than v2. The lyrics-bench paper shows turbo within 0.7 points of v3 on separated vocals (22.8% vs 22.1%) once `condition_on_previous_text` is off ([lyrics-bench](https://lyrics-bench.onrender.com/papers/lyrics_transcription_paper.pdf)). The pilot agrees: large-v3 19.7% vs turbo + derep 17.1% on 5 songs. Turbo keeps the full large-v3 encoder, so **nothing is lost by choosing turbo over large-v3**, and turbo is the only one of the two that fits on phones.

**Parakeet.** The catalogue had no singing data and flagged a risk that the model would delete sung words. The pilot confirmed this for v3: 40.4% in English and 53.8% in Spanish, mostly deletions. The English-only v2 was strong instead (26.2%, about 4x faster than turbo, no loops). **Parakeet v2 is a good English second opinion. Parakeet v3 is not a Portuguese option.**

## Recommended architecture per device

The same logical pipeline runs everywhere, in this order:

1. HTDemucs vocals.
2. On-device transcription, with a loop guard and no conditioning on previous text.
3. LRCLIB candidate lookup (title, artist, duration). Each candidate is scored by WER against the draft.
4. Word-level diff between the draft and the best candidate. Each disputed span goes to the MMS aligner as a two-hypothesis test.
5. Forced alignment of the merged text.

The devices differ in the transcription model and in how much memory engineering they need.

| | Galaxy S23 (Adreno 740, 8 GB, Chrome) | iPhone 11 (A13, 4 GB, iOS 26+ Safari) | Desktop (WebGPU) |
|---|---|---|---|
| Transcriber | Whisper large-v3-turbo, q4 encoder (~425 MB) + fp16 decoder | Whisper small, q8/q4 encoder + q4 decoder; base as crash fallback | large-v3-turbo; for English, add Parakeet TDT 0.6B v2 as a second system |
| Runtime | onnxruntime-web via transformers.js, WebGPU, device created **without `subgroups`** | onnxruntime-web, WebGPU only on iOS 26.2+ (or an `adapterInfo` shim), else WASM | transformers.js WebGPU |
| Expected audio-only WER (Jam-ALT-like EN) | ~21% (pilot, turbo + derep) | ~28-37% (pilot, small + beam/fallback + derep) | ~20-21%; second system adds little (+1 pt) but supplies disagreement flags |
| Speed, 4-min song | ~5-6.5 min transcription (estimate) | ~2.5-3.5 min on WebGPU, ~15-25 min on WASM (loose estimate) | under 1 min (small: 10.5 s measured on an M4 Max) |
| Lyrics merge | Primary output when an entry exists | Essential; audio-only output is a draft | Primary output when an entry exists |

Sources for the table: [phone_browser_runtime.md](<../research_notes/On device sung lyrics transcription/phone_browser_runtime.md>), [model_catalogue.md](<../research_notes/On device sung lyrics transcription/model_catalogue.md>), [empirical_pilot.md](<../research_notes/On device sung lyrics transcription/empirical_pilot.md>).

**Galaxy S23.** The closest measurements come from musetric, which ran turbo (q4 encoder, fp16 decoder) through ORT WebGPU in Chrome Android. It took **31-33 s per 30 s window on an Adreno 750** and 63 s on an Adreno 660, with about 24 s to load the model ([musetric #901](https://github.com/musetric/musetric/issues/901)). The Adreno 740 should land between them, which gives about 0.6-0.8x real time. That is an estimate, because nobody has published an Adreno 740 WebGPU ML run. Two Adreno issues are known. ORT 1.30's MatMulNBits subgroup path crashes Qualcomm's shader compiler, and the workaround is to create the device without `subgroups`. ORT's tiled Transpose gives wrong results on the Adreno 730 ([onnxsim #1993](https://github.com/onnxsim/onnxsim/pull/1993)), so run a numerical check against desktop output on the S23. **Load weights as external `.onnx_data`**. This cut WASM memory from about 1,080 MiB to 272 MiB on Adreno phones ([musetric PR #1159](https://github.com/musetric/musetric/pull/1159)). If browser speed is not acceptable, a Capacitor shell with Qualcomm's native turbo would take about 10-15 s per song (an estimate based on 8 Gen 3 NPU figures) ([qualcomm/Whisper-Large-V3-Turbo](https://huggingface.co/qualcomm/Whisper-Large-V3-Turbo)).

**iPhone 11.** WebGPU needs iOS 26 or later, and the iPhone 11 can run iOS 26 and 27 ([MacRumors](https://www.macrumors.com/2026/06/08/ios-27-supports-iphone-11-newer/)). The binding limit is the WebContent process memory cap. On an 8 GB iPhone 16e it is 2,048 MB, and a Safari engineer says it is "somewhat lower" on phones with less RAM ([WebKit bug 277848](https://bugs.webkit.org/show_bug.cgi?id=277848)). We plan on about 1.2-1.4 GB for the iPhone 11, which is an unverified estimate. **Turbo needed 1,972 MB on the iPhone 16e**, so it does not fit ([musetric #1088](https://github.com/musetric/musetric/issues/1088)). Canta's current Whisper small configuration peaked at about 1.43 GB of GPU buffers plus 1.19 GB of WASM on desktop (docs/PHASE0.md). That is about twice the budget, and the tab was already killed twice running Demucs on WASM. These fixes are ranked by measured effect:

1. Use external weights instead of embedded ones (WASM 1,080 → 272 MiB).
2. Use the JSPI build of ORT (about 730 MB lower tab peak on Safari).
3. Stream weights from OPFS, and detach the weight `ArrayBuffer` with `transfer(0)` after the session is created.
4. Use a q8/q4 encoder and an fp16 decoder and KV cache.
5. Decode one 30 s window per call.
6. Use a fresh worker per stage, possibly with a page reload between Demucs and Whisper.
7. Keep each GPU dispatch under about 1 s, because Safari's watchdog kills the GPU process at 3 s.
8. Keep the KV-cache dispose patch for the transformers.js GPU leak (about 650 MB per chunk in Canta's configuration).

Sources for these fixes: [tanstack-ai-browser #27](https://github.com/daveycodez/tanstack-ai-browser/issues/27), [transformers.js #1739](https://github.com/huggingface/transformers.js/issues/1739). Use a Home Screen install with `navigator.storage.persist()` so Safari's 7-day eviction does not delete the models. Add a crash breadcrumb so the next start steps down from WebGPU to WASM to base. Whether HTDemucs itself fits on an A13 is unknown, and this is the biggest open question for this device. If it does not fit, the options are a **desktop companion over the LAN**, which is the only way an iPhone 11 user gets turbo-level accuracy, or a native Capacitor build running WhisperKit, which is limited to base or small on the A13.

**Desktop.** Desktop has room to run turbo (or large-v3, which was no better in the pilot) plus a second system. Parakeet v2 suits English. For Portuguese, the second system could be a turbo decode with shifted chunk boundaries. The second system's value is not the ROVER vote, which gained 1 point. It is **marking the words where the systems disagree**, which is the input the lyrics merge and the correction UI need.

## Improvements ranked by expected gain

The ranking puts measured, free fixes first and expensive estimates last. Each row says whether its gain was measured or estimated.

| # | Change | Expected gain | Status |
|---|---|---|---|
| 1 | Audio-verified LRCLIB merge (draft vs candidate diff; MMS two-hypothesis test on disputed spans; flag repeats, "x2" and ad-libs) | ~1-3% effective WER where a matching entry exists | **Estimate, unmeasured** ([accuracy_techniques.md §8](<../research_notes/On device sung lyrics transcription/accuracy_techniques.md>)) |
| 2 | Loop guard: cap any 1-4-gram at 4 consecutive repeats | −8 pts (small and turbo), never worse | Measured (pilot) |
| 3 | Move off Whisper small: turbo on S23 and desktop | −16 pts raw; 37.0 → 21.2% with derep; ES 39.7 → 16.8% | Measured (pilot; ES n=4) |
| 4 | Temperature fallback or beam 5, if transformers.js supports them | −7 to −8 pts on small | Measured on CTranslate2; transformers.js beam support unconfirmed |
| 5 | Never condition on previous text; keep app-style chunks | Avoids a −24 pt failure mode | Measured (pilot) |
| 6 | Fine-tune small/turbo on separated-vocal singing data (EN + pt-BR) | 20-40% relative | **Estimate**; Greek study measured 49-64% from a much worse start ([arXiv 2609.11302](https://arxiv.org/html/2609.11302)) |
| 7 | Confidence-gated re-decode plus chorus consensus | 10-25% relative | Estimate |
| 8 | Second system / ROVER | ~1 pt; mainly useful for flags | Measured (pilot) |
| — | Silero VAD, "Lyrics:" prompt, Parakeet v3, on-device LLM rewrite | None, or harmful | Measured (pilot) or judged risky |

Stacking items 2-5 on turbo gives the measured 21% on hard Jam-ALT material. Adding fine-tuning might plausibly reach 13-17%, and probably lower on mainstream pop. That is still about 3x the target, so **item 1 is the only path to under 5%**, and items 2-7 decide how good the fallback and the "unverified" highlighting are. Fine-tuning also carries a licence risk. MulJam is CC BY-NC-SA, and DALI and DSing are research-only, so a shipped fine-tune would inherit those restrictions. Licence-clean data would have to be bootstrapped from CC songs through the app's own aligner.

## How to measure progress honestly

Use **alt-eval WER** (Jam-ALT normalisation) as the headline metric. Report a second "lexical-core" WER alongside it, with backing vocals and vocables stripped and contractions normalised, because a karaoke reference may legitimately leave those out. Score **whole songs**. Report corpus WER, the median per-song WER, and each song's WER, because a few catastrophic songs dominate the corpus number. Put 95% bootstrap confidence intervals over songs on every figure, and use a **paired bootstrap** to compare two pipeline versions on the same songs. For ±1 point of precision near 5%, independent errors would need about 1,800 words. Between-song variance (an assumed design effect of 2-4) raises that to **about 4,000-8,000 words, or 15-30 songs per language**. The pilot's 10 songs still gave a CI of ±7 points ([alt_state_of_the_art.md §6](<../research_notes/On device sung lyrics transcription/alt_state_of_the_art.md>)).

For **English**, use Jam-ALT EN (20 songs, CC) plus MUSDB-ALT (39 songs, research-only licence, includes true stems). For **Brazilian Portuguese**, use the 20-song Interspeech 2025 PT set ([alt-datasets](https://www.isca-archive.org/interspeech_2025/huang25_interspeech.pdf)), plus 10-20 songs from Canta's actual catalogue (sertanejo, pop, MPB, funk) with references hand-corrected to the Jam-ALT guidelines. Stratify all results by genre. Two further requirements are easy to miss. First, **run the evaluation inside the browser runtime**, using transformers.js q4/q8 on WebGPU and WASM, because no singing WER exists for those exports. Second, **evaluate the merge path end to end**. That means the final lyrics' WER against hand-corrected references, the LRCLIB hit rate on the catalogue, and the precision and recall of mismatch flags, measured by deliberately corrupting entries with deleted repeats, "x2" shorthand and wrong words.

## Open risks and next experiments

The decision rests on three unmeasured estimates. Each has a concrete test.

**The merge's 1-3% is the core bet.** Build it offline first, reusing pilot outputs on Jam-ALT. Compare the original JamendoLyrics text (the "database") against the Jam-ALT reference (the "truth"). They differ by 11%, which makes them a ready-made testbed of realistic database errors. The risk is that Whisper or the aligner "agrees" with a wrong database word on unclear audio, and only measurement shows how often that happens.

**Fine-tuning gains for English and Portuguese have not been measured.** Untested candidates already exist: `LongshenOu/whisper-alt-singstyle111en` (no licence), and `mrfakename/w2v-bert-2.0-music-lyrics-ctc`, which may have been trained on the test set. Distil-large-v3.5 is English-only and was not run.

**Device feasibility is still estimated.** Nobody has measured the iPhone 11 WebContent budget, whether Demucs fits on the A13, turbo speed and correctness on the Adreno 740, or Portuguese singing WER for any model. The first device task is a memory-probe page on an iPhone 11 running iOS 26.2+ and a turbo run on an S23.

## Conclusion

Lyrics found on a site and audio-only transcription stop looking like competitors once the error floors are measured. Transcription stalls near 20% on hard songs even when phone limits are ignored. A curated lyrics source differed from the corrected Jam-ALT reference by only 11% before any checking. Database errors also tend to be structural (missing repeats, shorthand, version edits), which a 20% transcript can catch. The product question changes from "can we transcribe well enough?" to "can the audio judge a candidate text well enough?" That moves engineering effort away from bigger models and toward Canta's existing MMS aligner and confidence signals. It also means the iPhone 11, which cannot run turbo, loses much less than the raw WER numbers suggest, provided the merge works.

Measure the merge before investing in fine-tuning or more models. If it delivers anywhere near 1-3%, transcription quality only needs to be good enough to identify the song and flag disputes. Turbo on the S23 and desktop already reaches that level, and small with a loop guard probably does on the iPhone 11. If the merge does not deliver, no on-device model in the evidence base will rescue the <5% goal. Canta's audio-only mode should then be positioned honestly, as a fast first draft with highlighted uncertain words.
