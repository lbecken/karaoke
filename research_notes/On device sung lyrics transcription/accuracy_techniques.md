# Techniques that reduce sung-lyrics WER beyond a bigger model (as of 2026-12-02)

Scope: techniques only. The ALT benchmark landscape, the model catalogue and phone/browser runtime limits are covered by other researchers.

Notes on the evidence:
- **[M-lyrics]** means measured on sung lyrics.
- **[M-speech]** means measured only on speech.
- **[Est]** is my own estimate.
- **[Unverified]** means it comes from prior knowledge and was not re-fetched in this session.

The research budget was about 15 tool calls. Many questions have thin evidence, and the Gaps sections say so.

Baseline in the repo (read 2026-12-02):
- `src/workers/transcribe.worker.ts` runs transformers.js Whisper (`_timestamped` export) on the HTDemucs vocal stem.
- It cuts the stem at silences into chunks of at most 28 s (`src/audio/segment.ts`) and RMS-normalises each chunk.
- The language is forced. Decoding is greedy with no prompt, and there are no confidence scores yet (DECISIONS.md D7).
- DECISIONS.md D15 (2026-11-29) dropped transcription from v1 because Whisper small gave 15.5% WER on "Sailing". It added an in-app LRCLIB search.

## 1. Fine-tuning for singing (Whisper / wav2vec2 / Parakeet), datasets, distillation

### Takeaway
Supervised fine-tuning is the only technique with measured relative WER cuts of 40-60% on singing.

- In the clearest 2026 study, a fine-tuned Whisper Small beat zero-shot Large-v3 by a wide margin: 33.6% vs 53.6% WER on Greek songs.
- That study used under 20 h of singing, trained on Demucs-separated vocals. The gain is largest for low-resource languages, where zero-shot is bad.
- For English and Portuguese, zero-shot Whisper is already far better. The headroom is smaller, and no English or Portuguese fine-tune result was found with a Jam-ALT-comparable number.

### Cited Findings
- **Greek ALT (arXiv 2609.11302, 2026-09-10)** [M-lyrics]:
  - Zero-shot WER: Small 92.3%, Medium 65.1%, Large-v3 53.6%.
  - Best fine-tuned WER: Small 33.6% (2:1 transcribe/translate task mix), Medium 30.1%, Large-v3 27.2% (two-stage: Common Voice speech first, then singing).
  - That is a 49-64% relative reduction.
  - Data: 19.65 h of aligned singing segments (GAD-ALT) plus about 37.5 h of Common Voice Greek.
  - Method: full fine-tuning (Seq2SeqTrainer, AdamW). Stage 1 updates the decoder only. LoRA was not tested. GPU hours were not reported (A100 nodes).
  - Training on HTDemucs-separated vocals was "the most reliable configuration". Raw polyphonic mixes gave 33.4% for the best small setup, which is worse.
  - Fine-tuned Small beats zero-shot Large-v3. — [arXiv 2609.11302](https://arxiv.org/html/2609.11302)
- **VietLyrics (arXiv 2510.22295, 2025)** [M-lyrics]:
  - Best fine-tuned Whisper-large-v2: 24.61% case-sensitive WER, 20.52% lowercase.
  - Source separation added only 1.3 points (medium) and 0.5 points (large-v2). — [VietLyrics](https://arxiv.org/html/2510.22295v2)
- **wav2vec2 transfer learning for ALT (Ou et al., ISMIR 2022)** [M-lyrics]:
  - "W2V2-ALT" reached 12.99% WER on DSing (utterance-level, solo karaoke singing) and 33.13% on full-song Jamendo, as reported in LyricWhiz Table 3.
  - Fine-tuned CTC is strong on clean solo singing but weak on full polyphonic songs. — [LyricWhiz](https://arxiv.org/html/2306.17103v4); [wav2vec2 ALT](https://arxiv.org/pdf/2207.09747)
- **Datasets:**
  - MulJam (LyricWhiz): 6,031 songs, 182,429 lines, 381.9 h, multilingual, licence CC BY-NC-SA. — [LyricWhiz](https://arxiv.org/html/2306.17103v4)
  - DALI: about 5,358 songs with note/word/line alignments. Audio comes via YouTube links, and the annotations are noisy. [Unverified]
  - DSing (from Smule Sing!300x30x2): about 150 h of English solo karaoke vocals, research-only licence. [Unverified]
  - Jam-ALT and JamendoLyrics are test sets of CC-licensed Jamendo songs. They are for evaluation, not training. [Unverified]
- **Synthetic or AI-generated songs as ALT training data** (Suno, Udio, YuE, ACE-Step, DiffRhythm, SongGen, SVS): no paper reporting WER gains was found in this session. Searches returned only news about Suno's own training-data leak (2026-07). — [Variety](https://variety.com/2026/music/news/suno-hack-youtube-music-deezer-genius-data-trained-ai-music-1236811772/)
- **LoRA on large-v3:** for speech only [M-speech]. One single-speaker study went from 30.4% to 12.4% WER. A Swiss German study found full fine-tuning beat LoRA by about 2.96 points. — [search summary pointing to arXiv 2611.11327 / 2606.07608](https://arxiv.org/pdf/2606.07608)
- **Distil-Whisper (Gandhi et al., 2023):**
  - Recipe: pseudo-label with large-v2, filter by WER against weak labels, keep the full encoder and 2 decoder layers.
  - Result: about 5.8x faster and within 1% WER of the teacher on out-of-distribution speech. [Unverified, M-speech]
  - No published application to songs was found.

### Inferences
- [Est] A realistic gain for Canta is a 20-40% relative reduction. This assumes fine-tuning whisper-small or turbo on about 50-400 h of English and Portuguese singing (separated vocals, line-level targets from MulJam/DALI-style data plus LRCLIB-aligned pseudo-labels).
  - Example: 14% falls to about 9-11%.
  - That alone is unlikely to reach 5%.
  - It is lower than the Greek paper's 50-60% because English and Portuguese start from a much better zero-shot point.
- [Est] A cheap route to training data: run the app's own pipeline on CC-licensed songs (Jamendo/MulJam), use the MMS aligner to keep only lines whose LRCLIB text aligns with high confidence, then train. This is a distil-whisper-style filter that uses an aligner instead of WER.
  - Licensing: MulJam is NC-SA, and DALI and DSing are research-only. A shipped fine-tune trained on them inherits NC or research restrictions. Check this before release.
- [Est] Export path: the optimum `export onnx --task automatic-speech-recognition-with-past` route, then the transformers.js conversion scripts with `--output_attentions` for the `_timestamped` cross-attention variant, then q4/q8 quantisation. A 1-2 h job. Small or turbo fine-tunes fit in tens of A100-hours at most [Est].

### Gaps
- No English or Portuguese Whisper lyrics fine-tune with a Jam-ALT/JamendoLyrics WER was found in this session.
- Hugging Face model cards for lyrics fine-tunes were not checked.
- No Parakeet singing fine-tune was found.
- No Portuguese singing corpus was found.
- No synthetic-song ALT paper was found.
- GPU-hour costs are unreported.

## 2. Input preparation (separation, segmentation, normalisation)

### Takeaway
Segmentation matters more than separation.

- An RMS-based VAD on the separated vocals (what Canta already does) beat Whisper's native long-form decoding in every condition: 7-15% relative.
- Separation quality matters on some data (MUSDB-ALT) and not on others (Jam-ALT).
- Neither fixes deleted backing vocals or vocables, which cost about 3-6% of words on their own.
- Canta's existing chunking is already the paper's best practice.

### Cited Findings
Source for this group: **arXiv 2506.15514 (Syed, Meresman Higgs, Cífka, Sandler, 2025-06)**, Whisper large-v2 via faster-whisper, beam 5, language given, mean of 5 runs [M-lyrics]. — [arXiv 2506.15514](https://arxiv.org/html/2506.15514v1)

- **Long-form WER on Jam-ALT / MUSDB-ALT:**

  | Audio | Native long-form | RMS-VAD |
  |---|---|---|
  | Original mix | 23.02 / 25.82 | 20.35 / 22.72 |
  | Separated vocals (mdx_extra) | 22.87 / 21.90 | 20.72 / 20.07 |
  | True vocal stem (MUSDB-ALT only) | 17.51 | 14.98 |

- **Short-form "groups" (20-30 s) on MUSDB-ALT:** mix 23.59, mdx 23.98, mdx_extra 20.00, true stem 14.19.
  - A better separator helped: mdx (vocal SDR 7.97 dB) vs mdx_extra (8.76 dB).
  - The perfect stem gave a further 29% relative gain.
- **Jam-ALT:** separation barely moved WER (20.99 vs 21.08). mdx_extra introduced some hallucinations.
- **Per language (Jam-ALT EN, long-form):** mix native 26.92, mix RMS-VAD 24.73, separated RMS-VAD 24.73. LyricWhiz scored 23.70.
- **Merged single lines** (short inputs) were much worse than 20-30 s groups: about 28-30 vs about 21 on Jam-ALT. Whisper needs context, so do not cut too finely.
- **Deletion rates:** non-lexical vocables 1.5-3.5% of reference words and backing vocals 2.7-3.3%. Unchanged even with true stems.
- **VietLyrics:** separation gave only 0.5-1.3 points. — [VietLyrics](https://arxiv.org/html/2510.22295v2)
- **LyricWhiz on MUSDB18 (utterance-level):** WER fell from about 47-51% on mixtures to about 25-33% on (true) vocals. — [LyricWhiz](https://arxiv.org/html/2306.17103v4)
- No measured lyric-WER evidence was found for:
  - de-reverb before ASR,
  - lead-vs-backing separation (e.g. Mel-Band RoFormer karaoke models) before ASR,
  - tempo-slowing of rap,
  - BS-RoFormer vs HTDemucs specifically for ALT.

### Inferences
- [Est] Gains in this area are already mostly banked by Canta's design.
- Remaining levers:
  - Make the separator closer to a true stem. RoFormer-class models have about 2-4 dB higher vocal SDR than HTDemucs. Expect a few percent relative improvement, bounded by the 20.07 → 14.98 stem gap above.
  - Merge short chunks into about 15-28 s groups rather than single lines.
- [Est] Lead-only separation would lower "WER vs official lyrics" if the reference excludes backing vocals. It would raise it if the reference includes them (Jam-ALT includes backing vocals in parentheses).
  - Decide the reference convention first. Canta's karaoke target probably wants the lead plus important backing lines.

### Gaps
- No follow-up to 2506.15514 with smaller Whisper sizes was found. The question of mix vs separated vocals for small and turbo is unanswered.
- No data on overlap or stitching for chunked decoding of songs.

## 3. Decoding settings

### Takeaway
Two documented levers exist on lyrics:

- **A plain "lyrics:"-style prompt** cut WER on full songs by about 27% relative in LyricWhiz (33.21 → 24.25 on Jamendo).
- **Beam search with temperature fallback** is standard in the strongest results: beam 5 in 2506.15514.

There are caveats:

- The prompt slightly hurt on short solo utterances (DSing).
- No lyrics-specific ablation of beam vs greedy was found.
- Whether transformers.js applies `num_beams` > 1 on the Whisper path is unconfirmed. Treat it as unsupported until tested.

### Cited Findings
- **LyricWhiz ablation** [M-lyrics]: removing the Whisper prompt raised WER on Jamendo from 24.25 to 33.21 and on Hansen from 7.85 to 8.75. On DSing it went from 13.78 to 13.40, a slight improvement without the prompt. — [LyricWhiz](https://arxiv.org/html/2306.17103v4)
- The best open-source Jam-ALT result in 2506.15514 used beam 5 with the language forced. There is no greedy comparison. — [arXiv 2506.15514](https://arxiv.org/html/2506.15514v1)
- **transformers.js v4.2.0:** the ASR pipeline routes Whisper through `_call_whisper`, and its default config has `num_beams: 5` commented out. Beam support on this path is unconfirmed. — [unpkg transformers.js 4.2.0 pipeline source](https://app.unpkg.com/@huggingface/transformers@4.2.0/files/src/pipelines/automatic-speech-recognition.js)
- **openai/whisper defaults** [Unverified, M-speech]:
  - temperature fallback (0, 0.2, …, 1.0) triggered by compression ratio > 2.4 or avg logprob < -1.0,
  - no_speech threshold 0.6,
  - `condition_on_previous_text=True`, which is a known hallucination/loop risk.
- **Hallucination work** [Unverified, M-speech]:
  - Calm-Whisper (2025, arXiv 2505.12969) fine-tunes a few "hallucinatory" heads and cuts non-speech hallucination by about 80% with negligible speech WER change.
  - "Bag of Hallucinations" (2025, arXiv 2501.11378) removes frequent hallucinated phrases by post-filter.
- **Repetition loops:** one project reports that large-v3 hallucinates repeated sentences on unclear vocals. It added a filter that drops segments that are more than 60% identical. — [search summary of GitHub project notes](https://github.com/JavaDerek/music-video-pipeline/issues/105)

### Inferences
- [Est] Cheap browser changes:
  - a prompt of the form "Lyrics: <title> by <artist>." (the title often appears in the chorus),
  - a compression-ratio and repetition check per chunk, with re-decode at temperature 0.2-0.4 or a shifted chunk boundary,
  - suppression of non-lexical tokens such as "♪" and "[Music]",
  - gating chunks with too little vocal energy (already done).
- [Est] Expected gain is 5-15% relative. Example: 14% falls to about 12-13%.
- [Est] If transformers.js beams are unavailable, sampling 3-5 decodes at low temperature plus voting (§5) is an alternative. It costs 3-5x compute.
- Do not use previous-chunk text as a prompt without a loop guard.

### Gaps
- No lyrics measurement of beam vs greedy, or of each threshold, was found.
- No test was found of prompts containing the title/artist or the previous lyric line on lyrics.
- transformers.js support for `prompt_ids`, beams and fallback in the Whisper path needs a code-level check.

## 4. Exploiting song structure (repeated choruses)

### Takeaway
The idea is old and published: McVicar, Ellis and Goto, ICASSP 2014, "Leveraging repetition for improved automatic lyric transcription". It compared three ways to combine repeated sections:

- averaging features over the repeats,
- picking the repeat with the highest likelihood,
- ROVER across the repeats.

It reported more consistent and more accurate transcripts. The numbers were not retrieved, and no modern Whisper-era replication was found. Repeated hallucinations can masquerade as agreement.

### Cited Findings
- McVicar et al. 2014: consensus over repeated chorus instances using feature averaging, max-likelihood selection and ROVER, with gains reported. Exact numbers were not retrieved. — [ResearchGate](https://www.researchgate.net/publication/269295504_Leveraging_repetition_for_improved_automatic_lyric_transcription_in_popular_music); [IEEE](https://ieeexplore.ieee.org/document/6854174/similar)
- **Chorus detection (RefraiD, Goto)**: correct chorus sections in 80 of 100 songs. — [search summary](https://www.researchgate.net/publication/269295504_Leveraging_repetition_for_improved_automatic_lyric_transcription_in_popular_music)
- **Repeated hooks break alignment:** one aligner project reports that a hook repeated 4 times produced line-time errors of ±4-6 s, while every non-repeated line stayed within 0.5 s. — [lyric-align on PyPI](https://pypi.org/project/lyric-align/)

### Inferences
- [Est] Text-only consensus is cheap in the browser and needs no extra model:
  1. Find near-duplicate lines in the transcript (normalised edit distance below about 0.3).
  2. Align them word by word.
  3. Majority-vote each word, weighting by aligner or Whisper confidence.
- [Est] Choruses are often 30-50% of pop lyrics, so fixing errors that are not repeated across instances could plausibly remove 10-25% of errors on pop songs. This is not measured.
- Risk: it homogenises lines that genuinely vary (for example, the last chorus changes a word). Only override a word when the target word's aligner confidence is low.

### Gaps
- No quantified modern result (Whisper era) was found.
- No measure was found of how often chorus repeats differ in their lyrics.

## 5. System combination (ROVER, multi-run, multi-model)

### Takeaway
LyricWhiz's multi-run plus LLM selection is the best-documented case on lyrics:

- Removing the ensemble raised Jamendo WER from 24.25% to 28.18%, about 14% relative.
- Hansen moved from 7.85% to 8.07%, and DSing from 13.78% to 15.22%.

The "ensemble" was 3-5 Whisper large runs merged by ChatGPT, not classic ROVER.

### Cited Findings
- LyricWhiz Table 3 [M-lyrics]:

  | System | Jamendo | Hansen | DSing |
  |---|---|---|---|
  | Full LyricWhiz | 24.25 | 7.85 | 13.78 |
  | Without ChatGPT ensemble | 28.18 | 8.07 | 15.22 |

  - Multiple predictions per song (the text renders as "33 to 55", probably 3 to 5).
  - The paper says GPT-4 was noticeably better than GPT-3.5, without numbers. — [LyricWhiz](https://arxiv.org/html/2306.17103v4)
- 2506.15514 averaged 5 runs for reporting but did not combine them. — [arXiv 2506.15514](https://arxiv.org/html/2506.15514v1)

### Inferences
- [Est] For Canta, a practical option is ROVER-style word voting across:
  1. greedy decoding of the vocal stem,
  2. decoding with chunk boundaries shifted by about 3-5 s,
  3. a decode of the mix or a different model, for example a CTC model where one fits the budget.

  Expect a 5-15% relative gain at 2-3x transcription compute. This is consistent with the 14% from LyricWhiz's ensemble, which also included LLM editing.
- The MMS forced aligner can act as a judge: align each candidate word sequence and keep the candidate with the higher per-word alignment score. That is cheap compared with extra decodes.

### Gaps
- No lyrics result for a classic ROVER across heterogeneous models (Whisper + Parakeet/wav2vec2) was found.

## 6. Text-only LLM post-correction

### Takeaway
On lyrics, the evidence for LLM correction comes from LyricWhiz with a large cloud LLM: about 14% relative. Fixing sung lyrics with a text-only LLM risks hallucinating "better-sounding" lyrics, and no on-device-LLM lyrics study was found.

General N-best generative error correction (GER) works on speech, but published methods use 7B models or fine-tuned correctors and warn about "modality laziness" (ignoring the audio).

### Cited Findings
- LyricWhiz ChatGPT ensemble: 28.18 → 24.25 on Jamendo [M-lyrics]. — [LyricWhiz](https://arxiv.org/html/2306.17103v4)
- Generative error correction on speech [M-speech]:
  - Whispering LLaMA (2023) fuses the Whisper encoder with n-best text in LLaMA. — [arXiv 2310.06434](https://arxiv.org/pdf/2310.06434v2)
  - "Can generative LLMs perform ASR error correction?" (2023). — [arXiv 2307.04172](https://arxiv.org/html/2307.04172.pdf)
  - Dysarthric GER with a LoRA-tuned FlanT5 on a diverse 5-best list. — [pith summary of 2505.20163](https://pith.science/paper/2505.20163)
  - Warped-LM ASR correction: 6.95% relative for ASR 1-best. — [arXiv 2103.14580](https://arxiv.org/pdf/2103.14580)
- HyPoradise (NeurIPS 2023, arXiv 2309.15701) is a benchmark of N-best GER. Its gains were large in-domain, but zero-shot GER by frozen LLMs often failed to beat 1-best on clean speech [Unverified].

### Inferences
- [Est] A 1-4B on-device LLM used blindly will probably *raise* the error rate on correct-but-unusual lyrics (slang, Portuguese regionalisms, poetic word order).
- If used at all, restrict it to choosing among audio-derived candidates (N-best, multi-run, repeats). Then verify each choice by forced-alignment score. Never let it write free text.
- The browser cost is a 0.5-2.5 GB download. On iPhone 11 this is probably out of budget (see the runtime researcher's notes).

### Gaps
- No lyrics measurements were found for small LLMs (Gemma 3/3n, Qwen3, Phi-4-mini, SmolLM3, LFM2).
- No lyrics measurement was found for rhyme- or metre-aware rescoring.

## 7. Confidence and verification with existing tools

### Takeaway
No published measurement on lyrics was found of how well MMS CTC alignment scores or Whisper token probabilities predict transcription errors. This is a gap.

The mechanism still fits Canta well. Both signals are already computable on device: the alignment score, and per-token probabilities through the LogitsProcessor plan in D7.

### Cited Findings
- No evidence found (lyrics-specific) on confidence-error correlation.
- DECISIONS.md D7 already plans per-token Whisper probabilities via a custom LogitsProcessor. — repo file `/home/user/karaoke/DECISIONS.md`

### Inferences
- [Est] The useful design is "flag → re-decode → re-align":
  1. Words with low aligner posterior, or low Whisper probability, or where the two sources disagree, get their span (±1 s) re-decoded. Use a different temperature, prompt or chunk boundary, or a second model.
  2. Keep the candidate with the best alignment score.
- [Est] On speech, token-confidence error detection typically reaches AUC 0.7-0.85 [Unverified]. Expect lower on singing, because melisma stretches phones and the CTC aligner trained on speech is less calibrated.
- Calibrate on a small held-out set of songs, around 20, before trusting thresholds.

### Gaps
- Measured precision and recall of MMS alignment confidence as an error detector on sung vocals.

## 8. Hybrid audio + lyrics-database approaches (audio stays the source of truth)

### Takeaway
This is the single most promising route to below 5% for mainstream songs, because a correct database text has about 0% WER.

The research gap is detecting where the database text differs from the recording. Examples are version edits, missing repeats, live ad-libs and "(x2)" shorthand.

Published support for "use ASR to correct and check published lyrics" exists:

- Gupta et al., ISMIR 2018, semi-supervised alignment: the ASR gives timing, and the published lyrics correct the hypothesis.
- One 2026 open-source pipeline reports detecting a deliberately deleted chorus repeat with ASR-vs-lyrics diffing.

No benchmark of effective WER for "database as a prior checked against audio" was found.

### Cited Findings
- Gupta et al., ISMIR 2018: ASR provides time alignment of hypothesised lyrics, and non-aligned published lyrics correct the hypothesis. — [ISMIR 2018 paper](http://ismir2018.ircam.fr/doc/pdfs/30_Paper.pdf)
- **music-video-pipeline issue #105:** proposes the ASR transcript as a "second witness" against the aligner. It would give a mismatch report: sung material with no lyric line, and lines that nothing sang. A deliberately deleted chorus repeat was detected. Self-reported, one project. — [GitHub issue](https://github.com/JavaDerek/music-video-pipeline/issues/105)
- **Known open problem:** alignment lacks robustness to "severe duration mismatches between audio and lyrics representation". — [arXiv 2102.09202](https://arxiv.org/pdf/2102.09202)
- **Repo context:** D15 notes that some LRCLIB entries are badly off for a given release (a "Sailing" entry starts 32 s early). LRC times are therefore hints only. — `/home/user/karaoke/DECISIONS.md`
- Whisper prompt conditioning works as a weak bias. The LyricWhiz prompt result in §3 shows that prompts move lyric WER substantially.
- No lyrics paper was found on contextual biasing with candidate lyrics in Whisper (prompting with database text, or constrained decoding). [No evidence found]

### Inferences
[Est] Recommended pipeline:

1. Transcribe first (audio-only draft).
2. Fetch LRCLIB candidates (title, artist, duration). Score each by WER against the draft. A candidate under about 25-30% WER against a 13% draft is very likely the same song.
3. Word-align the draft to the candidate (Levenshtein).
   - Where they agree, accept.
   - Where they disagree, run the MMS aligner on both alternatives over that audio span and take the one with the higher alignment likelihood. This is a two-hypothesis forced-alignment test, which uses the audio as arbiter.
   - Where the candidate has lines with no sung counterpart, or vice versa (repeats, "x2", ad-libs), mark them as insertions or deletions.
4. Optionally re-decode the disputed spans with the candidate line as the Whisper prompt.

- Expected effective WER [Est]: 1-3% on studio pop/rock/MPB where a matching entry exists.
- If no entry exists, the audio-only path's WER applies.
- Main risk: Whisper or the aligner "agreeing" with a wrong database word on unclear audio. That is acceptable for karaoke, and visible in the UI as unverified.

### Gaps
- No published effective-WER number was found for any database-prior-with-audio-verification system.
- No Musixmatch, Spotify or Deezer publication was found in this session.

## 9. Human-in-the-loop correction

### Takeaway
At 300 words, 13% WER is about 39 word errors per song and 5% is about 15. Insertions count, so WER is not exactly "words to fix".

No measured accuracy of confidence highlighting on lyrics was found.

### Cited Findings
- Arithmetic: 250-350 words × 13% = 33-46 edits; × 5% = 13-18 edits. — [Est] (definition of WER)
- No evidence found on correction-UI speed for lyrics, or on highlighting precision.

### Inferences
- [Est] UI patterns:
  - Tap a word to see the alternatives (database word, other decode, repeat instance) and play its aligned audio snippet.
  - "Fix once, apply to all chorus repeats".
  - Highlight only the lowest-confidence 10-15% of words.
  - Combined with the database-verification path in §8, correction should take 1-3 minutes per song.

### Gaps
- No user-study data was found.

## 10. Most likely combination for below 5%, and residual error by genre

### Takeaway
Audio-only on-device transcription is unlikely to reach below 5% WER on full songs with current evidence.

- The best open-source zero-shot large-v2 system scores about 20% on Jam-ALT and about 25% on English.
- Even a perfect vocal stem gives about 15% on MUSDB-ALT.
- The app's measured 13-15% on easy material is already near what the literature shows.

Below 5% realistically needs the audio-verified lyrics-database path (§8), with the audio-only path improved for songs that have no entry.

### Cited Findings
- Jam-ALT best open source, large-v2 with RMS-VAD: 20.35% overall, 24.73% English. MUSDB-ALT true vocal stem: 14.98%. — [arXiv 2506.15514](https://arxiv.org/html/2506.15514v1)
- LyricWhiz reaches 7.85% on Hansen (clean pop) but 24.25% on Jamendo. This shows huge variance across corpora. — [LyricWhiz](https://arxiv.org/html/2306.17103v4)
- Deletion of backing vocals and vocables puts a floor of several percent under any audio-only system scored against references that include them. — [arXiv 2506.15514](https://arxiv.org/html/2506.15514v1)

### Inferences
Ranked plan [Est]:

| Rank | Technique | Expected gain | Cost | Browser complexity |
|---|---|---|---|---|
| 1 | Audio-verified LRCLIB merge | To about 1-3% when an entry exists | Negligible | Medium |
| 2 | Fine-tuned small/turbo on separated-vocal singing data | 20-40% rel. | One-off tens of GPU-hours, same runtime | Low (export) |
| 3 | Confidence-gated re-decode + MMS arbitration | 10-20% rel. | +20-50% compute | Medium |
| 4 | Chorus consensus | 10-25% rel. of errors on repetitive pop | Negligible | Low |
| 5 | Prompt ("Lyrics:", title) + fallback/loop guards + non-lexical suppression | 5-15% rel.; up to 27% in LyricWhiz | Free | Low |
| 6 | Multi-decode ROVER | 5-15% rel. | 2-3x | Medium |
| 7 | Better separator (RoFormer) | Up to about 25% rel. if near-stem quality | Higher memory | Medium |
| 8 | On-device LLM correction | Doubtful | Large download | High, risky |

- Stacking ranks 2-6 on the audio-only path might take about 14% to about 6-9% on clean pop. That is a compounded estimate, not measured.
- Residual errors for hard material, for the audio-only path: rap 15-30%, metal or screamed vocals 30-60%+, heavy backing vocals or live recordings 15-30%.
  - These figures extrapolate the Jam-ALT/Jamendo spread and LyricWhiz's MUSDB-mixture results. They are not measured per genre.

### Gaps
- No per-genre ALT numbers were found for small models.
- No Portuguese (pt-BR) singing WER at all was found.
- No measurement of stacked techniques was found.
