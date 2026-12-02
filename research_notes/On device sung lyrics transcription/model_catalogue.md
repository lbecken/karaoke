# Model catalogue: small / on-device ASR and audio-LMs for sung lyrics (EN + pt-BR), as of 2026-12-02

Research done 2026-12-02. Scope: the model catalogue and how well each candidate fits. ALT benchmarks, runtime limits and accuracy techniques are covered by other researchers.
Labels used below:
- **[V]**: verified this session from the cited page.
- **[PK]**: from the researcher's prior knowledge (training data to mid-2026). Not re-fetched this session, so treat as unverified until someone checks the linked card.
- **[EST]**: a size worked out as params × bytes per weight, not a measured file size.

## Q1: Which candidate models exist, and how do they compare on size, language, licence, WER, architecture and browser export?

### Takeaway
Few models fit all of these: English and Portuguese, under about 1.5 GB, a licence that allows commercial use, and a working browser export. Those that do are Whisper small/medium/turbo, Parakeet-TDT-0.6B-v3, Canary-1B-v2, Qwen3-ASR-0.6B, Cohere Transcribe (2B, q4), Voxtral-Mini-4B-Realtime (q4 ≈1.5 GB) and Omnilingual/MMS-style CTC. Qwen3-ASR and Fun-ASR-MLT-Nano are the only small models whose cards report singing results. Parakeet and Canary have no published singing results.

### Cited Findings: dense comparison table

| Model | Params | Download size (fp16 / q8 / q4) | EN | PT | Licence | Speech WER (headline) | Singing evidence | Arch | Browser / on-device export |
|---|---|---|---|---|---|---|---|---|---|
| Whisper tiny / base / small / medium | 39M / 74M / 244M / 769M [PK] | small: ~490 / ~250 / ~150–180 MB [EST]; your measured fp32 enc + q4 dec ≈590 MB, q8 ≈250 MB | yes | yes (99 langs) [PK] | MIT [PK] | not re-measured | user's own test: small ≈13–15% WER on sung EN. Greek thesis: Whisper-medium zero-shot 92.1% WER on Greek lyrics ([UoA thesis](https://pergamos.lib.uoa.gr/uoa/dl/object/5310603/file.pdf), via search snippet) | enc-dec | transformers.js / onnx-community, whisper.cpp WASM, sherpa-onnx, CoreML/ANE (WhisperKit) [PK] |
| Whisper large-v3 | 1.55B [PK] | ~3.1 GB / ~1.6 GB / ~0.9 GB [EST] | yes | yes | MIT | LibriSpeech 1.51 / 3.97 ([Qwen3-ASR repo table](https://github.com/qwenlm/qwen3-asr)) [V] | Jam-ALT full mix 32.6 vs v2 27.9 ([2408.06370](https://arxiv.org/pdf/2408.06370)); singing sets: M4Singer 13.58, MIR-1k 11.71, Popcs 13.77 ([Qwen3-ASR repo](https://github.com/qwenlm/qwen3-asr)) [V] | enc-dec | too big for iPhone 11 in browser (inference) |
| Whisper large-v3-turbo | 809M; 4 decoder layers vs 32 ([lyrics-bench paper](https://lyrics-bench.onrender.com/papers/lyrics_transcription_paper.pdf)) [V] | ~1.6 GB / ~0.85 GB / ~0.5 GB [EST] | yes | yes | MIT | "within ~0.4 pt of v3" on speech (same paper) | 22.8% WER on Demucs vocals vs 22.1% for large-v3, on 12 songs in 4 languages (same paper) [V] | enc-dec | onnx-community ONNX, whisper.cpp, Qualcomm AI Hub ([AI Hub](https://aihub.qualcomm.com/mobile/models/whisper_large_v3_turbo)) |
| distil-large-v3 / v3.5, distil-small.en | 756M / 166M [PK] | — | yes | **no (English only)** [PK] | MIT [PK] | — | none found | enc-dec (2-layer dec) | ONNX exists [PK] |
| CrisperWhisper | 1.55B [PK] | — | yes | no (EN/DE) [PK] | **CC-BY-NC-4.0** [PK] | — | none; verbatim style, which is bad for lyrics formatting | enc-dec | — |
| Lite-Whisper (efficient-speech) | turbo-based, compressed encoder [PK] | — | yes | yes in principle | not verified | — | none found | enc-dec | not verified |
| Whisper-small LoRA for lyrics (`Petercoder/autolyrics-whisper-small-lora`) | 244M + LoRA | — | yes | ? | not stated | — | singing WER 37.5→34.5%, CER 27.1→17.8%; dataset not named ([card](https://huggingface.co/Petercoder/autolyrics-whisper-small-lora)) [V via search] | enc-dec | merge to ONNX yourself |
| NVIDIA Parakeet-TDT-0.6B-v2 | 600M | ~1.2 GB fp16 [EST] | yes | **no** | CC-BY-4.0 [PK] | ~6.0 Open ASR avg ([pinggy/medium summaries](https://pinggy.io/blog/best_open_source_self_hosted_speech_to_text_models/), secondary) | **none found**. Transducer trained on speech; risk of dropping sung words (inference) | FastConformer-TDT | sherpa-onnx, istupakov/onnx-asr [PK] |
| NVIDIA Parakeet-TDT-0.6B-v3 | 600M | int8 ONNX exists (istupakov, CoderViking); fp16 WebGPU build ([striimit](https://huggingface.co/striimit/parakeet-tdt-0.6b-v3-webgpu)) [V] | yes | **yes** (25 European langs) ([2509.14128](https://arxiv.org/pdf/2509.14128)) | CC-BY-4.0 [PK] | EN short-form avg 7.04 (via [Northflank](https://northflank.com/blog/best-open-source-speech-to-text-stt-model-in-2026-benchmarks)); **PT 6.08** on Open ASR PT board ([PWC mirror](https://paperswithcode.co/benchmark/open-asr-leaderboard-portuguese)) | **none found** | FastConformer-TDT | **int8 export gives wrong results on browser WebGPU; fp16 encoder works** ([striimit card](https://huggingface.co/striimit/parakeet-tdt-0.6b-v3-webgpu)) [V]; parakeet.js WebGPU demo; pt fine-tune `yuriyvnv/parakeet-tdt-0.6b-portuguese` |
| NVIDIA Canary-1B-v2 | ~1B | ~2 GB fp16 [EST] | yes | yes | CC-BY-4.0 [PK] | 25-lang avg 8.1 vs large-v3 9.9 ([2509.14128](https://arxiv.org/pdf/2509.14128)); **PT 6.26** ([PWC](https://paperswithcode.co/benchmark/open-asr-leaderboard-portuguese)) | none found | FastConformer AED | ONNX via onnx-asr/sherpa [PK] |
| Canary-180M-flash / Canary-Qwen-2.5B | 182M / 2.5B [PK] | — | yes | **no** (180m: en/de/es/fr; Qwen: EN) [PK] | CC-BY-4.0 [PK] | — | none | AED / SALM | — |
| **Qwen3-ASR-0.6B** (Jan 29 2026) | ~0.6B | not found (GGUF exists: [lipik](https://huggingface.co/lipik/Qwen3-ASR-0.6B-gguf)) | yes | **yes** (30 langs + 22 zh dialects) | **Apache-2.0** | LS 2.11/4.55, Fleurs-en 4.39, Fleurs-12-lang 7.57 ([repo](https://github.com/qwenlm/qwen3-asr)) [V] | card claims it recognises song/singing; **no 0.6B singing numbers published** (singing table has 1.7B only) [V]. Vietnamese lyrics fine-tune of 0.6B: 14.2–18.0% WER ([sunbv56](https://huggingface.co/sunbv56/Qwen3-ASR-0.6B-Lyrics-Viet-v3)) | audio-encoder + Qwen3 LLM decoder | no official ONNX/browser export listed in the repo [V]; transformers support since Jun 26 2026 [V]; transformers.js port not found |
| **Qwen3-ASR-1.7B** | ~1.7B | not found | yes | yes | Apache-2.0 | LS 1.63/3.38; Fleurs-12 4.90 [V] | **best published small-model singing**: M4Singer 5.98, MIR-1k 6.25, Opencpop 3.08, Popcs 8.52, EntireSongs-en (with BGM) **14.60** ([repo](https://github.com/qwenlm/qwen3-asr)) [V]; independent test: **27.4%** on Demucs vocals of EU-language songs, worse than large-v3 on 11/12 songs ([lyrics-bench](https://lyrics-bench.onrender.com/papers/lyrics_transcription_paper.pdf)) | audio-LLM | none for browser found |
| Fun-ASR-MLT-Nano (Alibaba Tongyi) | ~0.8B [PK, unverified] | not found | yes | multilingual (PT not verified) | not verified | — | M4Singer 7.29, MIR-1k 8.17, Opencpop 2.98, Popcs 9.42 ([Qwen3-ASR repo](https://github.com/qwenlm/qwen3-asr)) [V] | audio-LLM | not found |
| Cohere Transcribe 03-2026 | ~2B ([card](https://huggingface.co/onnx-community/cohere-transcribe-03-2026-ONNX)) [V] | q4 used in examples; file sizes not stated [V] | yes | **yes** (14 langs incl. pt) [V] | **Apache-2.0** [V] | Open ASR avg 5.42 (reported) vs 5.84 recomputed: sources conflict ([search summary; micdrop / marktechpost](https://micdrop.dev/blog/top-open-source-speech-to-text-models)) | none found; the card recommends VAD/noise gate against **silence hallucinations** [V] | enc-dec | **official transformers.js WebGPU q4** + demo Space [V] |
| Mistral Voxtral-Mini-4B-Realtime-2602 | ~4B | browser q4f16 ≈1.5 GB, fp16 ≈8 GB (demo UI label) ([Space](https://huggingface.co/spaces/shreyask/Voxtral-Mini-Realtime-WebGPU/blob/main/index.html)); GGUF Q4_0 ≈2.5 GB ([TrevorJS](https://huggingface.co/TrevorJS/voxtral-mini-realtime-gguf)) [V via search] | yes | yes (13 langs; PT **6.22**) ([PWC](https://paperswithcode.co/benchmark/open-asr-leaderboard-portuguese)) | Apache-2.0 ([onnx-community](https://huggingface.co/onnx-community/Voxtral-Mini-4B-Realtime-2602-ONNX)) | — | none found | streaming audio-LLM | onnx-community ONNX + transformers.js WebGPU; ExecuTorch build ([mistral-experimental](https://huggingface.co/mistral-experimental/Voxtral-Mini-4B-Realtime-2602-ExecuTorch)) |
| Voxtral-Mini-3B-2507 | ~4.7B incl. LLM [PK] | — | yes | yes; **PT 4.9** ([PWC](https://paperswithcode.co/benchmark/open-asr-leaderboard-portuguese)) | Apache-2.0 [PK] | — | none found | audio-LLM | too big for phones in a browser (inference) |
| IBM Granite Speech 3.3 / 4.1-2B(-nar) | 2B | — | yes | 4.1-2b-nar listed on PT board at **6.48** ([PWC](https://paperswithcode.co/benchmark/open-asr-leaderboard-portuguese)) | Apache-2.0 [PK] | 4.1 2B: 5.33 or 5.96 Open ASR avg; secondary sources conflict | none found | speech-LLM / NAR | transformers.js support listed by third party ([micdrop](https://micdrop.dev/blog/top-open-source-speech-to-text-models)), unverified |
| Moonshine v1 / v2 streaming (Feb 2026) | tiny 34M, small 123M, medium 245M ([docs](https://moonshine-voice.readthedocs.io/en/latest/models/accuracy/)) | ~34 / 123 / 245 MB quantised | yes | **no PT model found**; separate per-language models (es, de, ja, vi, ar, zh, ko, uk) | MIT for v2 (secondary) / v1 community licence [PK] | Open ASR avg 12.00 / 7.84 / 6.65 ([docs](https://moonshine-voice.readthedocs.io/en/latest/models/accuracy/); [arXiv 2602.12241](https://arxiv.org/html/2602.12241)) | none found | enc-dec, sliding-window streaming | onnx-community moonshine-base-ONNX in transformers.js ([card](https://huggingface.co/onnx-community/moonshine-base-ONNX/blob/main/README.md)) |
| Kyutai STT 1B (en/fr) / 2.6B (en) | 1B / 2.6B [PK] | — | yes | **no** | CC-BY-4.0 [PK] | — | none | delayed-streams LM | MLX/Rust, no browser export [PK] |
| Microsoft Phi-4-multimodal | 5.6B [PK] | >3 GB at q4 [EST] | yes | yes [PK] | MIT [PK] | — | none | audio-LLM | too big |
| Google Gemma 3n E2B / E4B | ~5B / 8B raw, "2B/4B effective" [PK] | E2B q4 ONNX ~2–3 GB [PK, unverified] | yes | yes (audio multilingual) [PK] | Gemma terms (commercial-OK with use policy) [PK] | — | none | audio-LLM | onnx-community ONNX, LiteRT-LM / MediaPipe [PK] |
| Liquid LFM2-Audio-1.5B | 1.5B [PK] | — | yes | **no** [PK] | LFM Open License (revenue cap) [PK] | — | none | audio-LLM | llama.cpp [PK] |
| SenseVoice-Small / Paraformer / FireRedASR / Dolphin | 234M / 220M / 1.1B+ / 140M+ [PK] | SenseVoice int8 ~230 MB [PK] | yes (not Dolphin) | **no** (zh/en/ja/ko/yue; Dolphin covers Eastern langs) [PK] | custom FunASR licence / Apache / Apache [PK] | — | none (SenseVoice does tag BGM events [PK]) | CTC/NAR / AED | sherpa-onnx WASM [PK] |
| Meta MMS-1b-all | 1B | ~2 GB fp16 [EST] | yes | yes | **CC-BY-NC-4.0** [PK] | weak on EN vs Whisper [PK] | none | CTC | ONNX trivially [PK] |
| Meta Omnilingual ASR (Nov 2025): CTC 300M/1B/3B/7B + LLM variants | 300M–7B [PK] | 300M ≈ 600 MB fp16 / ≈ 300 MB q8 [EST] | yes | yes (1600+ langs) [PK] | Apache-2.0 [PK] | worse than Whisper on high-resource languages [PK] | none | CTC / LLM-dec | CTC exports easily to ONNX (inference) |
| wav2vec2-XLSR-53 Portuguese CTC fine-tunes (e.g. jonatasgrosman) | 315M [PK] | ~1.2 GB fp32 / ~320 MB q8 [EST] | per-model | yes | Apache-2.0 [PK] | — | none | CTC | transformers.js wav2vec2 supported [PK] |
| VocalParse (May 2026) | not stated | — | ? | ? | not stated | claims SOTA singing-voice transcription; no numbers in abstract ([arXiv 2605.04613](https://arxiv.org/abs/2605.04613)) [V] | LALM | checkpoint said to be on GitHub [V] |
| Music Flamingo (NVIDIA, arXiv 2511.10289) | ~7B+ [PK] | — | yes | ? | likely non-commercial [PK, unverified] | — | music understanding incl. lyrics (cited in [lyrics-bench](https://lyrics-bench.onrender.com/papers/lyrics_transcription_paper.pdf)) | audio-LLM | too big |
| Apple SpeechAnalyzer / SpeechTranscriber (iOS 26) | n/a | on-OS | yes | pt-BR supported [PK] | proprietary OS API | — | none | — | **native only**; would need a Capacitor/Swift wrapper |
| Chrome Web Speech API on-device (`processLocally`) | n/a | downloaded language pack | yes | not verified | proprietary | — | none | — | Chrome desktop only, mic/stream oriented; not on iOS Safari [PK, unverified] |

### Inferences
- Whisper-class model sizes on disk come out at roughly params × 2 B for fp16, × 1 B for q8 and × 0.55–0.6 B for q4 (embeddings and norms are often kept at higher precision). On that basis turbo q4 is about 500–600 MB and turbo q8 about 850 MB to 1 GB. That fits the ≤700 MB tier only at q4, or as mixed q4 plus an fp16 encoder (≈1.1 GB) [EST].
- Parakeet and Canary were trained on speech with punctuation targets. No one has published singing numbers for them. A TDT transducer that "blanks" through a melisma will delete words. This is a risk to measure, not an established result.
- Licence flags: **CC-BY-NC** applies to CrisperWhisper and MMS-1b-all. NVIDIA models are CC-BY-4.0, which allows commercial use with attribution. Whisper, Qwen3-ASR, Cohere, Voxtral, Granite and Omnilingual are MIT or Apache. Gemma and LFM have custom terms.

### Gaps
- Exact ONNX file sizes for onnx-community whisper-large-v3-turbo, Cohere Transcribe q4 and Voxtral q4f16 were not fetched; only the demo UI label was seen.
- Lite-Whisper licence, Fun-ASR-MLT-Nano licence and Portuguese coverage, and Moonshine v2 Portuguese: not verified.
- No browser (ONNX or transformers.js) export of Qwen3-ASR-0.6B was found as of 2026-12-02. A GGUF exists, but nothing showed it running in WASM.
- Tencent SongPrep, AudioShake, Musixmatch and Moises: no open-weights lyrics ASR was found. AudioShake is commercial: Jam-ALT 16.1% per [lyrics-bench](https://lyrics-bench.onrender.com/papers/lyrics_transcription_paper.pdf).

## Q2: Which models have measured singing results, and which are known to fail?

### Takeaway
Measured singing results exist only for Whisper (large-v2, large-v3, turbo, and medium in one thesis), Qwen3-ASR-1.7B, Fun-ASR-MLT-Nano and a few fine-tunes. On realistic long-form songs, open models score about 14–25% WER on vocal stems. Your 13–15% with Whisper small is therefore already near the published floor for clean stems: about 14.2% for Whisper large-v2 on MUSDB-ALT vocal stems. <5% has not been demonstrated by any open model on Western pop songs.

### Cited Findings
- Whisper large-v2 on MUSDB-ALT **clean vocal stems**: 14.19% WER (short-form) and 14.98% (long-form with RMS-VAD). On Jam-ALT it gets 20.35% long-form, and **24.73% on English** ([Syed et al., arXiv 2506.15514, ICME-W 2025](https://arxiv.org/html/2506.15514)).
- In the same paper, separation artifacts raise hallucination (IR10 1.29 vs 0.05 on the original mix for mdx_extra), and RMS-VAD segmentation reduces it ([2506.15514](https://arxiv.org/html/2506.15514)).
- Jam-ALT full mix: Whisper v2 +lang 27.9 vs v3 +lang 32.6 ([arXiv 2408.06370, ISMIR 2024](https://arxiv.org/pdf/2408.06370)). The original Jam-ALT paper found that Demucs-separated vocals generally degraded Whisper, partly through wrong language ID ([arXiv 2311.13987](https://arxiv.org/pdf/2311.13987)).
- Qwen3-ASR-1.7B singing: M4Singer 5.98, MIR-1k-vocal 6.25, Opencpop 3.08, Popcs 8.52, EntireSongs-en (with BGM) 14.60, against Whisper-large-v3 at 13.58 / 11.71 / 9.52 / 13.77. On EntireSongs-en, Gemini-2.5-Pro scores 12.18 and GPT-4o-transcribe 30.71 ([QwenLM/Qwen3-ASR](https://github.com/qwenlm/qwen3-asr), released 2026-01-29). These are vendor numbers on mostly Chinese singing sets.
- Independent check (non-peer-reviewed, Jun 10 2026, co-authored by Claude and a human, run on Apple M5 with MLX): 12 JamendoLyrics songs in EN/FR/DE/ES. Results on Demucs vocals: large-v3 22.1%, turbo 22.8%, Qwen3-ASR-1.7B 27.4%, large-v2 32.4%. `condition_on_previous_text=True` raised large-v3 to 50.2%. An LLM merge of 3 Whisper runs reached 15.9% ([lyrics-bench paper](https://lyrics-bench.onrender.com/papers/lyrics_transcription_paper.pdf)).
- BASS benchmark (Feb 2026, 14 audio LMs): models do relatively best on lyric transcription among music tasks, but the best model reaches only 26% average task performance ([arXiv 2602.04085](https://arxiv.org/pdf/2602.04085), via search snippet).
- Whisper hallucinations are most common in silent or music-only sections (user reports, [openai/whisper#1762](https://github.com/openai/whisper/discussions/1762)). Cohere Transcribe's card explicitly warns of hallucination on silence and recommends VAD ([card](https://huggingface.co/onnx-community/cohere-transcribe-03-2026-ONNX)).
- Fine-tuning evidence: Greek lyrics, Whisper-Large went from zero-shot to 30% WER (~67% relative reduction) ([UoA thesis](https://pergamos.lib.uoa.gr/uoa/dl/object/5310603/file.pdf)). A whisper-small LoRA went from 37.5 to 34.5% ([card](https://huggingface.co/Petercoder/autolyrics-whisper-small-lora)). A Vietnamese Qwen3-ASR-0.6B lyrics fine-tune reached 14–18% ([card](https://huggingface.co/sunbv56/Qwen3-ASR-0.6B-Lyrics-Viet-v3)). VietLyrics dataset paper: [arXiv 2510.22295](https://arxiv.org/pdf/2510.22295v2).

### Inferences
- No source documents Parakeet, Canary, Moonshine, Voxtral, Cohere or Granite on singing, either as a success or as a failure. They are unknowns rather than known failures. The only "known weaker" signal is Qwen3-ASR's vendor singing gains failing to transfer to European songs in one independent test.
- Song difficulty varies a lot, so 12- to 20-song test sets are noisy. Your own benchmark set should include pt-BR songs, which no published ALT set covers (Jam-ALT is EN/FR/DE/ES only, per its [dataset card](https://huggingface.co/datasets/jamendolyrics/jam-alt)).

### Gaps
- No Portuguese singing benchmark or result was found for any model.
- No published Jam-ALT or MUSDB-ALT numbers were found for Parakeet, Canary, Qwen3-ASR-0.6B, Voxtral, Cohere, Moonshine, distil-whisper or whisper-small/medium.

## Q3: What is the most accurate EN+PT model in each size tier: ≤300 MB, ≤700 MB, ≤1.5 GB?

### Takeaway
- **≤300 MB:** Whisper small q8 (≈250 MB), which is what you have now. The alternatives are worse or unproven: Omnilingual CTC-300M q8, or a pt wav2vec2 CTC.
- **≤700 MB:** Whisper large-v3-turbo at q4 (≈500–600 MB [EST]) is the best-evidenced singing candidate. Parakeet-TDT-0.6B-v3 (fp16 ≈1.2 GB, int8 ≈650 MB but broken on WebGPU) and Qwen3-ASR-0.6B (no browser port) are the unproven challengers.
- **≤1.5 GB:** turbo with an fp16 encoder plus q4/q8 decoder, Cohere Transcribe q4 (2B, Apache, official transformers.js WebGPU), Voxtral-Mini-4B-Realtime q4f16 (≈1.5 GB), and Qwen3-ASR-1.7B at q4 if someone ports it.

### Cited Findings
- Turbo on Demucs vocals is 0.7 pt behind large-v3 and far ahead of large-v2 in the one independent singing test ([lyrics-bench](https://lyrics-bench.onrender.com/papers/lyrics_transcription_paper.pdf)).
- Portuguese speech WER on the Open ASR PT board: Voxtral-Mini-3B 4.9, parakeet-v3 6.08, Voxtral-4B-Realtime 6.22, canary-1b-v2 6.26, granite-4.1-2b-nar 6.48. The snapshot is undated ([PWC mirror](https://paperswithcode.co/benchmark/open-asr-leaderboard-portuguese)).
- Qwen3-ASR-0.6B Fleurs (12 langs) 7.57 vs 1.7B 4.90 vs Whisper-large-v3 5.27, so 0.6B is notably weaker multilingually ([repo](https://github.com/qwenlm/qwen3-asr)).
- Parakeet v3 fp16 encoder runs correctly on browser WebGPU; the int8 export does not ([striimit](https://huggingface.co/striimit/parakeet-tdt-0.6b-v3-webgpu)).
- Moonshine: no Portuguese model was found, so it is excluded despite its small size ([docs](https://moonshine-voice.readthedocs.io/en/latest/models/accuracy/)).

### Inferences
- **Suggested benchmark shortlist:**
  1. whisper-large-v3-turbo, q4 decoder with fp16 or q8 encoder (onnx-community, drop-in for the current pipeline).
  2. whisper-medium q8 (≈770 MB [EST]) as an intermediate.
  3. parakeet-tdt-0.6b-v3 fp16 (sherpa-onnx or parakeet.js), to test the transducer-on-singing risk.
  4. Cohere Transcribe q4 (WebGPU only; S23 is plausible, iPhone 11 is doubtful).
  5. Qwen3-ASR-0.6B or 1.7B, first natively in Python to see if the singing advantage holds on your songs before investing in an ONNX port.
- iPhone 11 (4 GB, no WebGPU in older iOS Safari) likely caps practical models at about 300–600 MB on WASM. This belongs to the runtime researcher's area, so it is flagged rather than verified.

### Gaps
- No measured singing WER exists for any of these candidates under quantisation in a browser runtime.

## Q4: How does large-v3-turbo do on singing compared with small and with large-v3/v2?

### Takeaway
The only direct singing comparison found shows turbo almost matching large-v3: 22.8 vs 22.1% WER on Demucs vocals, mixed EU languages. The "turbo is worse on music" claim traces back to unverified reports. No turbo-vs-small singing comparison was found.

### Cited Findings
- Turbo vs large-v3 on Demucs vocals, 12 songs: 22.8 vs 22.1%. On full mix: turbo 27.1, large-v3 24.3. By language (vocals): EN turbo 26.0 vs v3 22.6, FR 27.9 vs 25.2, DE 14.0 vs 15.2, ES 23.3 vs 25.5. Turbo runs about 2.4× faster ([lyrics-bench, Jun 2026, non-peer-reviewed](https://lyrics-bench.onrender.com/papers/lyrics_transcription_paper.pdf)).
- The same paper says it "could not verify" the claim that "turbo is reported to drop vocalizations on music", and that turbo is within ~0.4 pt of v3 on speech ([same](https://lyrics-bench.onrender.com/papers/lyrics_transcription_paper.pdf)).
- Turbo is large-v3 with the decoder pruned from 32 layers to 4. The encoder is identical ([same](https://lyrics-bench.onrender.com/papers/lyrics_transcription_paper.pdf); [openai/whisper-large-v3-turbo card](https://huggingface.co/openai/whisper-large-v3-turbo)).
- large-v3 vs v2 conflict: Jam-ALT shows v3 worse (32.6 vs 27.9, [2408.06370](https://arxiv.org/pdf/2408.06370)), but the lyrics-bench paper shows v3 better by 8–10 pt once `condition_on_previous_text=False` is set.

### Inferences
- Turbo is weaker on English (+3.4 pt) in the 3-song EN subset, but n=3 is far too small to conclude anything. Turbo's weakness on some non-English languages is an OpenAI-card claim [PK]. In the singing data above it is mixed, not uniformly worse.
- Because turbo keeps the full large-v3 encoder, encoder robustness to singing should be the same as v3. Any loss would come from the 4-layer decoder's weaker language-model prior, which matters for lyrics (inference).

### Gaps
- No Portuguese singing comparison. No turbo vs small or medium singing comparison. No published turbo result on Jam-ALT or MUSDB-ALT.

## Q5: How much accuracy do q8, q4 and fp16 cost for Whisper-class models?

### Takeaway
On speech, int8 dynamic quantisation costs about 0–0.3 pt WER on clean speech and up to about 1.8 pt on noisy speech. 4-bit is similar on clean speech but loses 1.6–2.2 pt on noisy speech. Static quantisation is clearly worse. No measurements on singing were found.

### Cited Findings
- Whisper-small, LibriSpeech fp32 3.48 / 11.88 (clean/other). CPU PyTorch int8 dynamic: 3.72 / 13.67. HQQ int4: 3.52 / 14.09. GPU BNB nf4: 3.54 / 13.49. Quanto int8 static: 5.95 / 15.92. The authors say sub-8-bit formats degrade robustness on noisy speech ([arXiv 2511.08093](https://arxiv.org/html/2511.08093v1)).
- Whisper-base int8 dynamic 5.08→5.10, nf4 → 6.05 on test-clean ([2511.08093 via search](https://arxiv.org/pdf/2511.08093)).
- whisper.cpp INT4/INT5/INT8 on LibriSpeech: 45% smaller, 19% lower latency, "accuracy preserved" ([arXiv 2503.09905](https://arxiv.org/html/2503.09905v1)).
- whisper.cpp large-v3 INT4 is real-time on 8+ CPU threads, while FP16 is not (RTF 1.26 at 16 threads) ([TARQ, arXiv 2605.27808](https://arxiv.org/pdf/2605.27808), via snippet; WER not seen).
- Parakeet-v3 int8 ONNX produces incorrect output on onnxruntime-web WebGPU (a runtime bug, not a quantisation-accuracy issue) ([striimit](https://huggingface.co/striimit/parakeet-tdt-0.6b-v3-webgpu)).

### Inferences
- Singing behaves like hard or noisy speech, so expect the test-other-style penalty: about 1–2 pt absolute for q4 decoders. The usual mitigation is to keep the encoder at fp16/fp32 and quantise the decoder (q4), which is what the current setup already does.

### Gaps
- No published WER measurement of transformers.js q4/q8 ONNX Whisper or of turbo quantisation was found.

## Q6: Licences: which candidates are CC-BY-NC, research-only or restricted?

### Takeaway
Most leading candidates allow commercial use. The non-commercial ones are CrisperWhisper and MMS-1b-all, plus likely Music Flamingo; those are [PK] and should be verified.

### Cited Findings
- Apache-2.0: Qwen3-ASR ([repo](https://github.com/qwenlm/qwen3-asr)), Cohere Transcribe ([card](https://huggingface.co/onnx-community/cohere-transcribe-03-2026-ONNX)) and Voxtral-4B-Realtime ([onnx-community](https://huggingface.co/onnx-community/Voxtral-Mini-4B-Realtime-2602-ONNX)) [V].
- Whisper and distil-whisper: MIT. NVIDIA Parakeet and Canary: CC-BY-4.0. Granite: Apache. Omnilingual ASR: Apache. Moonshine v2: MIT (secondary source). Gemma: Gemma terms. LFM2: LFM Open License with a revenue threshold. All of these are [PK], not re-verified.
- CC-BY-NC-4.0: CrisperWhisper, MMS-1b-all [PK].

### Inferences
- CC-BY-4.0 NVIDIA weights are compatible with an MIT app as long as attribution is given (inference, not legal advice).

### Gaps
- Licences for Fun-ASR-MLT-Nano, Lite-Whisper, VocalParse and Music Flamingo were not verified.
