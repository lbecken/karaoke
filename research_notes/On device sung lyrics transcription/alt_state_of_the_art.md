# Automatic Lyrics Transcription (ALT): State of the Art and Achievable WER (as of 2 Dec 2026)

Scope: accuracy landscape and benchmark evidence for transcribing sung vocals in real songs, to judge whether <5% WER is realistic for the Canta app (HTDemucs -> Whisper small -> MMS CTC alignment, on-device; measured ~13-15% WER, 15.5% on 84 words of one English song). Languages: English, Brazilian Portuguese. Research was capped at ~20 tool calls; items marked UNVERIFIED were not confirmed against a primary source.

## 1. Standard ALT benchmarks and best published WERs

### Takeaway
On real polyphonic songs, the best published, reproducible numbers sit at roughly 15-25% WER: AudioShake v3 (commercial) 16.1% on Jam-ALT (2024), and the best open system 20.35% (Whisper large-v2 + VAD segmentation, 2025). Gemini-2.5-Pro reports 12.2% on Alibaba's internal English full-song set (2026). Single-digit WERs appear only on clean or solo-singing sets (Hansen 7.85%, Mandarin a cappella 3-6%). No ALT benchmark of full mixes has a published sub-10% WER.

### Cited Findings
**Benchmark descriptions**
- **Jam-ALT** (2023-2024): a revision of JamendoLyrics MultiLang. It has 79 songs (EN 20, DE 20, ES 20, FR 19), 283 min, CC-licensed Jamendo audio, and lyrics re-annotated to industry-style guidelines. Dataset at v1.4.0 on HF; line-level timings and a "Jam-ALT Lines" set added in 2025. — [HF jamendolyrics/jam-alt](https://huggingface.co/datasets/jamendolyrics/jam-alt); [Jam-ALT site](https://audioshake.github.io/jam-alt/); [Syed et al. 2025, Table I](https://arxiv.org/html/2506.15514)
- **MUSDB-ALT** (2025): 39 of the 45 English songs in the MUSDB18 test set, 166 min, with Jam-ALT-style transcripts. Called "the first consistently annotated dataset of lyrics for long-form ALT for which vocal stems are publicly available." About 3.27% of reference words are non-lexical vocables and 4.90% are backing vocals (Jam-ALT: 4.64% / 4.66%). — [Syed, Meresman Higgs, Cífka, Sandler, arXiv 2506.15514 (ICME Workshop 2025)](https://arxiv.org/html/2506.15514)
- **Multi-Lang Jamendo + new PT and IT sets** (Interspeech 2025): 20 Portuguese and 19 Italian CC-licensed Jamendo songs, annotated by 3 trained annotators with peer review following Jam-ALT principles. Released at github.com/weAreMusicAI/alt-datasets-interspeech2025. This is the only sung-Portuguese ALT test set found. — [Huang, Sousa, Demirel, Benetos, Gadelha, Interspeech 2025](https://www.isca-archive.org/interspeech_2025/huang25_interspeech.pdf)
- **MulJam** (2023): 6,031 songs, 381.9 h, 6 languages, from MTG-Jamendo, CC BY-NC-SA, with a manually annotated 40-song test set. — [LyricWhiz, arXiv 2306.17103](https://arxiv.org/html/2306.17103v1)
- **MIREX 2026 Lyrics Transcription** task exists and ranks systems by WER/CER plus case-sensitive WER. The wiki page returned HTTP 503 when fetched; only the search snippet was seen, and no 2026 results were seen. — [MIREX wiki 2026:Lyrics_Transcription](https://www.music-ir.org/mirex/wiki/2026:Lyrics_Transcription)

**Results table: polyphonic, real songs (full mix unless noted)**

| System | Size / type | Benchmark | WER | Year | Source |
|---|---|---|---|---|---|
| AudioShake v3 | commercial, closed | Jam-ALT (all 4 langs) | **16.1** (case-sens. 20.1) | 2024 | [2408.06370](https://arxiv.org/html/2408.06370) |
| Whisper large-v2 + language given | 1.55B | Jam-ALT | 27.9 | 2024 | [2408.06370](https://arxiv.org/html/2408.06370) |
| Whisper large-v2 (no lang) | 1.55B | Jam-ALT | 37.8 | 2024 | same |
| Whisper large-v2 + HTDemucs + lang | 1.55B | Jam-ALT | 33.5 (worse than mix) | 2024 | same |
| Whisper large-v3 + lang | 1.55B | Jam-ALT | 32.6 | 2024 | same |
| Whisper large-v3 + HTDemucs + lang | 1.55B | Jam-ALT | 46.6 | 2024 | same |
| OWSM v3.1 + lang | ~1B | Jam-ALT | 69.3 | 2024 | same |
| LyricWhiz (Whisper large + GPT-4 ensemble) | large + LLM | Jam-ALT English only | 24.6 | 2024 | same |
| Whisper large-v2 (faster-whisper) + RMS-VAD segmentation, long-form | 1.55B | Jam-ALT | **20.35** (best open, no training) | 2025 | [2506.15514](https://arxiv.org/html/2506.15514) |
| same, separated vocals (Demucs) | 1.55B | Jam-ALT | 20.72 | 2025 | same |
| same, per language (mix, RMS-VAD) | 1.55B | Jam-ALT DE / EN / ES / FR | 16.12 / **24.73** / 14.28 / 24.41 | 2025 | same, Table V |
| same, separated vocals, RMS-VAD | 1.55B | MUSDB-ALT (EN) | 20.07 | 2025 | same |
| same, original mix, RMS-VAD | 1.55B | MUSDB-ALT | 22.72 | 2025 | same |
| same, ground-truth vocal STEM, RMS-VAD | 1.55B | MUSDB-ALT | **14.98** (upper bound for perfect separation) | 2025 | same |
| Short-form (line groups), ground-truth vocal stem | 1.55B | MUSDB-ALT | 14.19 | 2025 | same, Table III |
| Whisper large-v2 raw | 1.55B | Multi-Lang Jamendo EN / overall (mix) | 36.80 / 35.42 | 2025 | [Huang et al. IS2025](https://www.isca-archive.org/interspeech_2025/huang25_interspeech.pdf) |
| Whisper large-v2 on HTDemucs vocals / Music.AI SVS vocals | 1.55B | Multi-Lang Jamendo overall | 39.09 / 31.86 | 2025 | same, Table 1 |
| Whisper large-v2 LoRA fine-tuned (vocals only) | 1.55B | Multi-Lang Jamendo EN on vocals / overall on mix | 30.78 / 32.85 | 2025 | same, Table 3 |
| best consistency-loss LoRA (L2, w=1) | 1.55B | overall mix | 32.36 | 2025 | same |
| LyricWhiz | Whisper large + GPT-4 | JamendoLyrics (orig.) / Hansen / DSing | 24.25 / **7.85** / 13.78 | 2023 | [2306.17103](https://arxiv.org/html/2306.17103v1) |
| W2V2-ALT (wav2vec2 transfer) | ~300M | JamendoLyrics / Hansen / DSing | 33.13 / 18.71 / **12.99** | 2022 | same table; [2207.09747](https://arxiv.org/pdf/2207.09747) |
| MSTRE-Net | — | Jamendo / Hansen / DSing | 34.94 / 36.78 / 15.38 | 2021 | same |
| LyricWhiz, MUSDB18 utterances: mixture vs vocals (subsets a/b/c) | — | MUSDB18 | 50.9/47.0/50.7 vs 26.3/25.3/33.3 | 2023 | same, Table 4 |
| LyricWhiz on MulJam test (40 songs) | — | MulJam | 26.26 overall; EN 21.86 … IT 44.01 | 2023 | same |
| Qwen3-ASR-1.7B | 1.7B | "EntireSongs-en" (with BGM, Alibaba internal) | 14.60 | Jan 2026 | [Qwen3-ASR tech report 2601.21337, Table 7](https://arxiv.org/html/2601.21337) |
| Gemini-2.5-Pro | API | EntireSongs-en | **12.18** | Jan 2026 | same |
| GPT-4o-Transcribe | API | EntireSongs-en | 30.71 | Jan 2026 | same |
| Doubao-ASR-1.0 (ByteDance) | API | EntireSongs-en / -zh | 33.51 / 23.99 | Jan 2026 | same |
| Qwen3-ASR-1.7B / Gemini-2.5-Pro | — | EntireSongs-zh (CER-like) | 13.91 / 18.68 | Jan 2026 | same |
| Whisper-large-v3, Fun-ASR-MLT-Nano | — | EntireSongs | "N/A: does not support long-form song recognition due to the poor performance" | Jan 2026 | same |

**Results table: clean or solo singing (no accompaniment, or karaoke solo)**

| System | Benchmark | WER/CER | Source |
|---|---|---|---|
| Qwen3-ASR-1.7B | Opencpop (zh, studio a cappella) / M4Singer / MIR-1k vocal / Popcs | 3.08 / 5.98 / 6.25 / 8.52 | [2601.21337](https://arxiv.org/html/2601.21337) |
| Fun-ASR-MLT-Nano | Opencpop | **2.98** | same |
| Doubao-ASR-1.0 | Opencpop / M4Singer | 3.80 / 7.88 | same |
| Whisper-large-v3 | Opencpop / MIR-1k vocal / M4Singer | 9.52 / 11.71 / 13.58 | same |
| GPT-4o-Transcribe | Opencpop / M4Singer / Popcs | 7.93 / 16.77 / 32.84 | same |
| Gemini-2.5-Pro | Opencpop / MIR-1k vocal | 6.49 / 9.85 | same |
| W2V2-ALT / LyricWhiz | DSing (solo amateur karaoke, EN) | 12.99 / 13.78 | [2306.17103](https://arxiv.org/html/2306.17103v1) |
| LyricWhiz | Hansen (10 pop songs, small) | 7.85 | same |

**Other languages (2025-2026), all fine-tuned Whisper**
- Greek songs, 19.65 h of segments: zero-shot Whisper small / medium / large-v3 = 92.3 / 65.1 / 53.6% WER. Best fine-tuned (2-stage) = 36.6 / 30.1 / 27.2%. — [arXiv 2609.11302 (Sep 2026)](https://arxiv.org/html/2609.11302v1)
- Vietnamese (VietLyrics): best Whisper-large-v2 24.61% WER, 17.14% CER. Fine-tuned whisper-small 34.91%, medium 26.42%; checkpoints released on HF. Seen in search snippet only; table not fetched. — [arXiv 2510.22295](https://arxiv.org/pdf/2510.22295)

### Inferences
- The best documented systems on full-mix commercial-style songs land at ~12-16% WER (AudioShake v3 at 16.1% on Jam-ALT; Gemini-2.5-Pro at 12.2% on an internal English set). That is roughly where Canta's ~13-15% already is. Canta's figure comes from one easy-ish song with a non-Jam-ALT reference, so it is not directly comparable.
- Even with a perfect vocal stem, Whisper large-v2 is ~15% on MUSDB-ALT. The bottleneck is the singing-ASR model, not separation.
- On English, the Jam-ALT EN subset is harder (24.7%) than DE/ES (~13-16%). Benchmark song selection matters as much as model choice.

### Gaps
- No Jam-ALT or MUSDB-ALT numbers were found for Gemini 2.5/3, GPT-4o-transcribe, Qwen3-ASR, Voxtral, Parakeet/Canary, SeedASR, FireRedASR, Step-Audio or Musixmatch. "EntireSongs" is an Alibaba internal set with unknown size and normalisation.
- No newer AudioShake version (post-v3) result was found on Jam-ALT, and no public leaderboard page exists. The Jam-ALT site and HF card carry no results table.
- DALI-test, MIR-ST500 and SingMOS ALT numbers were not retrieved.
- MIREX 2026 results could not be read (site 503).
- The Qwen3-Omni lyric-ASR numbers (Opencpop, MIR-1K) were not retrieved.

## 2. Off-the-shelf Whisper by size, full mix vs separated vocals

### Takeaway
Only Whisper large-v2/v3 have published numbers on Western ALT benchmarks, at ~20-38% WER depending on segmentation and language hints. Results for smaller sizes on lyrics were found only in non-English studies, where small is far worse than large zero-shot. HTDemucs separation before Whisper was neutral to harmful in three independent studies. It helps only with a better separator, or when its output is used as a VAD to choose segment boundaries.

### Cited Findings
- On Jam-ALT, HTDemucs separation raised Whisper WER: v2+lang 27.9 -> 33.5, v3+lang 32.6 -> 46.6. Large-v3 was not better than large-v2 on lyrics. — [Cífka et al., ISMIR 2024, arXiv 2408.06370](https://arxiv.org/html/2408.06370)
- On Multi-Lang Jamendo, Whisper large-v2 scored 35.42% on the mix, 39.09% on HTDemucs vocals, and 31.86% on Music.AI's internal separator. Separator quality decides whether separation helps. — [Huang et al., Interspeech 2025, Table 1](https://www.isca-archive.org/interspeech_2025/huang25_interspeech.pdf)
- Syed et al. 2025 ran short-form on Jam-ALT: mix 20.99 vs Demucs mdx 21.17 vs mdx_extra 21.08 (essentially unchanged). Long-form with native Whisper: mix 23.02 vs separated 22.87. Using separation as a VAD (RMS-VAD) for segment boundaries gave the best result, 20.35 on the mix. Separated audio sometimes increased hallucinated insertions (IR10 up to 1.80-2.63%). — [arXiv 2506.15514](https://arxiv.org/html/2506.15514)
- Error breakdown for Whisper large-v2 on Jam-ALT (long-form, mix, RMS-VAD): substitutions 9.94%, deletions 8.74%, insertions 1.67%. Deleted non-lexical vocables account for 3.25% and deleted backing vocals 3.05%, i.e. about 6.3 points of the 20.35% WER. — [arXiv 2506.15514, Table IV](https://arxiv.org/html/2506.15514)
- Whisper small zero-shot was 92.3% vs large-v3 53.6% on Greek songs. Fine-tuning closes most of the gap (small 33.6-36.6% vs large-v3 27.2%). — [arXiv 2609.11302](https://arxiv.org/html/2609.11302v1)
- On Schubert's *Winterreise*, Whisper scored 0.56 WER on sung recordings vs 0.14 on spoken recordings of the same text. — [arXiv 2408.06370 (via search excerpt)](https://arxiv.org/html/2408.06370v1)
- Whisper-large-v3 was judged unable to do long-form full-song recognition on Alibaba's EntireSongs set ("N/A … due to the poor performance"). — [Qwen3-ASR report](https://arxiv.org/html/2601.21337)

### Inferences
- Canta's ~13-15% with Whisper small on an HTDemucs stem is better than published large-v2 Jam-ALT averages. This most likely reflects an easy song (clear English pop vocal), a lenient reference/normalisation, and the 84-word sample, not that small beats large. Expect small to score clearly worse than large-v2 on a representative test set.
- Language forcing (`language="en"`/`"pt"`) is worth ~3-10 WER points on Jam-ALT for large-v2 (37.8 -> 27.9). Canta should always pass the language.
- Feeding HTDemucs vocals to Whisper is not a free win. Canta should A/B the mix against the stem on its own test set, and consider using the stem only for VAD/segmentation.

### Gaps
- No published tiny/base/small/medium/turbo/distil-Whisper WERs on Jam-ALT, MUSDB-ALT or JamendoLyrics were found. Canta would need to measure these itself, e.g. with `alt-eval` on Jam-ALT EN.

## 3. Has anything reached <5% WER on real polyphonic songs?

### Takeaway
No. No primary source found shows <5% WER on a real polyphonic (full-mix) song benchmark in any language. Sub-5% appears only for Mandarin studio a cappella singing (Opencpop, ~3% CER-style for Qwen3-ASR-1.7B and Fun-ASR-MLT-Nano). The next-lowest figure is ~7.85% on the small Hansen set. The best full-mix numbers are 12-16%.

### Cited Findings
- Lowest full-mix WERs found: Gemini-2.5-Pro 12.18% (EntireSongs-en, internal), Qwen3-ASR-1.7B 14.60% (EN) and 13.91% (ZH), AudioShake v3 16.1% (Jam-ALT). — [Qwen3-ASR report](https://arxiv.org/html/2601.21337); [2408.06370](https://arxiv.org/html/2408.06370)
- Sub-5%: Fun-ASR-MLT-Nano 2.98% and Qwen3-ASR-1.7B 3.08% on Opencpop (professional Mandarin solo singing, no accompaniment). — [Qwen3-ASR report](https://arxiv.org/html/2601.21337)
- Even a ground-truth isolated vocal stem with Whisper large-v2 gives ~14-15% on MUSDB-ALT. — [2506.15514](https://arxiv.org/html/2506.15514)
- A dev.to article claims "Song Recognition <8% WER" for Qwen3-ASR without naming a dataset. Treat it as UNVERIFIED. — [dev.to](https://dev.to/czmilo/qwen3-asr-complete-evaluation-guide-in-depth-analysis-of-the-latest-speech-recognition-technology-4i12)

### Inferences
- <5% WER on arbitrary songs is beyond the published state of the art for any model size, cloud included. For a phone-sized model it is not a realistic target as of Dec 2026.
- <5% may be reachable per song for easy material: slow, clearly enunciated solo pop or ballads in the model's strong language, with a correct reference and lenient normalisation (ignoring vocables and backing vocals). It is not reachable as an average over a representative catalogue.
- A realistic on-device target is to match large-v2-class quality (~15-20% on Jam-ALT-style data) with a small model. Most remaining accuracy gains for karaoke come from the alignment stage, which can use known lyrics.

### Gaps
- Commercial lyric-transcription vendors (Musixmatch, LALAL, Moises, newer AudioShake models) publish no benchmark WERs on public sets that were found.
- No 2026 ICASSP, Interspeech or ISMIR paper reporting a new Jam-ALT SOTA was found. Search coverage was limited, so a newer result may exist.

## 4. The WER floor: reference noise, normalisation, human disagreement

### Takeaway
Reference conventions alone move WER by ~11 points. JamendoLyrics' original lyrics vs the corrected Jam-ALT revision differ by 11.1% WER (29.6% case-sensitive), and ~11% of word tokens changed (~15% for English and Spanish). Vocables and backing vocals make up ~8-10% of reference words and cause ~6 points of Whisper's deletions. A large share of a measured 13-15% could therefore be reference or normalisation mismatch, not recognition error.

### Cited Findings
- Scoring the original JamendoLyrics text against the revised Jam-ALT reference gives WER 11.1% and case-sensitive WER 29.6%. Jam-ALT differs from JamendoLyrics by about 11% of word tokens (~15% for EN and ES). Many corrections involve low-intelligibility singing or backing vocals. Revising references lowered system WER by 1.7 points on average, and Spanish by 4.7 points (missing accents in the original). — [Cífka et al. 2024](https://arxiv.org/html/2408.06370)
- Original JamendoLyrics lyrics "do not always match the audio": missing diacritics, misspellings, misplaced breaks, "sometimes inaccurate or incomplete." — [same](https://arxiv.org/html/2408.06370)
- LyricWhiz authors removed benchmark data with "incorrect lyric annotations and excessively short song segments." They call DALI, Hansen and DAMP-MVP "noisy" and note backing harmony is often missing from references. — [2306.17103](https://arxiv.org/html/2306.17103v1)
- Interspeech 2025 authors found label noise in DALI/MulJam "non-negligible" (over-repeated vowels, bad timestamps, wrong language tags) and had to realign and relabel. Their PT/IT test sets needed manual fixes for "missing/repeated song sections or typos." — [Huang et al. 2025](https://www.isca-archive.org/interspeech_2025/huang25_interspeech.pdf)
- Jam-ALT guidelines:
  - contractions and elisions get apostrophes;
  - non-standard spellings only when pronunciation is clearly non-standard, using commonly accepted spellings;
  - vocables are transcribed when they contribute to content, hyphen-joined (e.g. "la-la-la");
  - backing vocals go in parentheses;
  - repetitions are written out in full, with no "x2" shorthand;
  - truly unintelligible vocals are omitted.

  — [GUIDELINES.md](https://huggingface.co/datasets/audioshake/jam-alt/blob/main/GUIDELINES.md); [2408.06370](https://arxiv.org/html/2408.06370)
- `alt-eval`:
  - tokenises with sacremoses and normalises punctuation;
  - treats apostrophes as part of words;
  - is designed for "non-standard spellings common in song lyrics";
  - reports WER and case-sensitive WER, plus P/R/F for punctuation, parentheses (backing vocals) and line/section breaks;
  - offers an optional `normalize_lyrics()`.

  It is not documented whether parenthesised backing vocals are removed before WER. Treat them as included (Syed et al. count deleted backing vocals as errors). — [github.com/audioshake/alt-eval](https://github.com/audioshake/alt-eval); [2506.15514](https://arxiv.org/html/2506.15514)
- Non-lexical vocables are 4.64% (Jam-ALT) and 3.27% (MUSDB-ALT) of reference words. Backing vocals are 4.66% and 4.90%. Whisper large-v2 deletion rates on these categories are ~3.3% and ~3.0% of WER on Jam-ALT. — [2506.15514, Tables I and IV](https://arxiv.org/html/2506.15514)

### Inferences
- If Canta's reference came from LRCLIB or Genius, it likely carries JamendoLyrics-like noise: missing repeats, "x2" shorthand, omitted ad-libs and backing vocals, and spelling variants such as "gonna" vs "going to". Error-rate differences of ~10% between unverified site lyrics and the audio are plausible (Jam-ALT measured 11% for a curated source).
- A rough estimate of Canta's 13-15%: perhaps 3-6 points from vocables and backing vocals (if the reference includes them), a few points from normalisation (contractions, numbers, hyphenation), and the rest real substitutions. This must be checked by hand on the actual error list. The split is an estimate, not a measured number.
- Practical step: score Canta two ways. (a) "Lexical-core" WER: strip parenthesised backing vocals and vocables from both sides, and normalise contractions and numbers. (b) Strict Jam-ALT WER with alt-eval. Report both.

### Gaps
- No formal human inter-annotator WER study for lyrics was found. The 11.1% JamendoLyrics-vs-Jam-ALT gap is the closest proxy (curated vs revised, not two independent annotators).
- No quantified LRCLIB or Genius vs audio error rate was found.

## 5. Variation by genre and language; Portuguese

### Takeaway
WER varies by roughly 2x across languages and much more across genres. Only one sung-Portuguese benchmark exists (20 Jamendo songs, Interspeech 2025), where Whisper large-v2 scored ~32.7-35.5%, about the same as English on that set.

### Cited Findings
- Jam-ALT per-language results, Whisper large-v2 long-form on the mix: DE 16.12, EN 24.73, ES 14.28, FR 24.41. — [2506.15514 Table V](https://arxiv.org/html/2506.15514)
- MulJam per-language LyricWhiz results range from EN 21.86% to IT 44.01%. — [2306.17103](https://arxiv.org/html/2306.17103v1)
- **Portuguese (Multi-Lang Jamendo PT, 20 songs), Interspeech 2025:**
  - raw Whisper large-v2: 35.53% on mix, 32.68% on separated vocals;
  - LoRA fine-tuned on vocals: 33.09% mix, 31.21% vocals;
  - best PT vocals: 32.32% (L2 consistency, w=10).
  - PT was only 0.27% of the training data.

  Normalisation was lowercase, punctuation removed and whitespace collapsed. On the same set, EN raw was 36.80% mix and 35.80% vocals. — [Huang et al. 2025, Table 3](https://www.isca-archive.org/interspeech_2025/huang25_interspeech.pdf)
- Genre: the Interspeech authors suspect "genre-dependent biases" from language-genre correlations. Older work used genre-informed acoustic models (Hansen 39.0%, Jamendo 50.64%). — [Huang et al. 2025](https://www.isca-archive.org/interspeech_2025/huang25_interspeech.pdf); [2306.17103](https://arxiv.org/html/2306.17103v1)
- Low-resource languages are far worse zero-shot (Greek large-v3 53.6%, small 92.3%). — [2609.11302](https://arxiv.org/html/2609.11302v1)

### Inferences
- Portuguese ALT with Whisper is not worse than English on the one existing test set. Brazilian pop, sertanejo and MPB (clear lead vocal) are probably easier than Jamendo indie material, while funk carioca or rap are probably harder. These genre claims are untested.
- That PT set is Jamendo (likely mixed European/Brazilian and indie). Its value as a proxy for commercial pt-BR karaoke repertoire is unknown.

### Gaps
- No published per-genre WER breakdown (pop vs metal vs hip-hop) for modern Whisper-class ALT was found.
- No pt-BR-specific sung benchmark, and no pt-BR result for any audio-LLM or commercial system, was found.

## 6. Statistical meaning of an 84-word measurement and test-set design

### Takeaway
15.5% on 84 words (~13 errors) has a 95% CI of roughly 9-25% even under an independence assumption, which is too wide to distinguish 10% from 20%. To track progress toward 5% with ±1-1.5 points precision, use about 4,000-8,000 reference words per language (~15-30 full songs), score whole songs, and bootstrap over songs.

### Cited Findings
- The published benchmarks use 39-79 full songs (MUSDB-ALT 39 songs/166 min; Jam-ALT 79 songs/283 min, ~20 songs per language; PT and IT sets 20 and 19 songs). — [2506.15514](https://arxiv.org/html/2506.15514); [Huang et al. 2025](https://www.isca-archive.org/interspeech_2025/huang25_interspeech.pdf)
- WER varies "greatly across songs and versions" (Winterreise study). — [2408.06370](https://arxiv.org/html/2408.06370v1)
- Licence-clean evaluation audio and lyrics:
  - Jam-ALT EN subset: 20 songs, CC BY / BY-SA / BY-NC / BY-ND variants per song.
  - MUSDB-ALT: 39 EN songs, MUSDB18 licence is research-only, includes stems.
  - Multi-Lang Jamendo PT: 20 songs, CC-licensed, annotations at github.com/weAreMusicAI/alt-datasets-interspeech2025.

  — [HF jam-alt](https://huggingface.co/datasets/jamendolyrics/jam-alt); [2506.15514](https://arxiv.org/html/2506.15514); [Huang et al. 2025](https://www.isca-archive.org/interspeech_2025/huang25_interspeech.pdf)

### Inferences (calculations by this researcher)
- **Wilson 95% interval** for 13/84 = 15.5%: about 9.3%-24.7%. Errors cluster within lines and songs, so the true interval is wider.
- **Words needed for ±1 point at WER ≈ 5%** (independent errors): n ≈ 1.96² × 0.05 × 0.95 / 0.01² ≈ 1,825 words.
- **Effect of between-song variance:** a design effect of ~2-4 is typical, giving roughly 4,000-7,000 words. At ~250-400 words per song, that is about 15-25 full songs per language.
- **Comparing two pipeline versions:** score the same songs and use a paired bootstrap over songs. Paired designs detect 1-2 point differences with far fewer songs.

**Recommended design:**
1. **English:** Jam-ALT EN (20 songs) plus MUSDB-ALT (39 songs).
2. **pt-BR:** the 20-song Interspeech-2025 PT set, plus 10-20 in-house pt-BR songs from the app's actual karaoke catalogue (sertanejo, pop, MPB, funk), with references hand-corrected to Jam-ALT guidelines.
3. **Scoring:** report strict WER via alt-eval and a lexical-core WER (vocables and backing vocals stripped).
4. **Per-song reporting:** report each song's WER and the median, not just the pooled number.
5. **Statistics:** bootstrap CIs over songs; stratify by genre.

### Gaps
- No published estimate of the between-song design effect for ALT WER was found. The 2-4 figure is a researcher assumption.

## 7. Open fine-tuned lyrics checkpoints with published WER

### Takeaway
Few exist and none is near 5%. Published fine-tunes cover Vietnamese (whisper-small/medium, 26-35% WER) and Greek (27-37%). LoRA fine-tuning of large-v2 on DALI+MulJam gained only ~2-5 points on Multi-Lang Jamendo. No public English or Portuguese lyrics-tuned Whisper checkpoint with a Jam-ALT score was found.

### Cited Findings
- VietLyrics: fine-tuned whisper-small 34.91%, medium 26.42%, large-v2 24.61%; checkpoints released on HF. From search snippet; not fetched directly. — [arXiv 2510.22295](https://arxiv.org/pdf/2510.22295)
- Greek ALT: fine-tuned small, medium and large-v3 reach 33.6 / 30.1 / 27.2% best. Checkpoint availability not verified. — [2609.11302](https://arxiv.org/html/2609.11302v1)
- Music.AI LoRA (rank 8) on Whisper large-v2: overall mix 35.42 -> 32.36; EN vocals 35.80 -> 30.78. The paper releases annotations, not a model checkpoint (only the data repo is stated). — [Huang et al. 2025](https://www.isca-archive.org/interspeech_2025/huang25_interspeech.pdf)
- Community HF "whisper lyrics" fine-tunes were not evaluated here (UNVERIFIED; most lack Jam-ALT scores).

### Inferences
- Published fine-tuning gains on Western ALT are modest (a few WER points), limited by noisy training labels (DALI, MulJam). For a small on-device model, the best lever is likely a strong teacher (large-v2/v3, or Qwen3-ASR-class, possibly with an LLM corrector as in LyricWhiz), distilled on cleaned lyric data. This is an inference for the techniques researcher to weigh.

### Gaps
- No HF model card was found reporting Jam-ALT or MUSDB-ALT WER for a public lyrics checkpoint, and no Portuguese lyrics checkpoint was found.
