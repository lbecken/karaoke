# Empirical pilot: lyrics transcription WER on Jam-ALT (CPU, 2 December 2026)

A small measured pilot to check whether <5% word error rate (WER) on sung lyrics is reachable
with on-device-sized models, and which levers move WER. Everything here was run on this container
(4 vCPU Intel Xeon @ 2.1 GHz, no GPU) in about 2.5 hours. Scripts, raw outputs and per-song scores are in
`pilot/` and can be re-run (see "Reproducing").

**Short answer: no configuration came close to 5%.** The best single system on 10 English songs
measured **21.2% WER** (alt-eval) and the best 3-system combination **20.2%**. Not one song of
the 10 got under 5% with any system. The best single song was 6.3%. Even an oracle that picks the right word
whenever any of 9 systems produced it would still miss **7.4%** of reference words.

## 1. Setup

### Test set
- **Jam-ALT** (`jamendolyrics/jam-alt` on Hugging Face, revision downloaded 2026-12-02; audio from
  `subsets/<lang>/audio/*.mp3`, references from `lyrics/*.txt`). It was not gated. The CC-licensed audio is the same as JamendoLyrics.
- **English sample (10 songs, 3151 reference words by alt-eval tokenisation, 35.7 min of audio).** Rule: the first song of each genre in
  `subsets/en/metadata.jsonl` order (9 genres), plus Cortez "Feel (Stripped)" as a sparse acoustic song.

  | # | song id | genre | ref words |
  |---|---|---|---|
  | 1 | HILA_-_Give_Me_the_Same | Pop | 323 |
  | 2 | Kinematic_-_Peyote | Rock | 170 |
  | 3 | The.madpix.project_-_One_Way_Street | Electronic | 229 |
  | 4 | Wordsmith_-_The_Statement | Hip-Hop | 634 |
  | 5 | Lower_Loveday_-_Is_It_Right_ | Indie | 239 |
  | 6 | Ridgway_-_Fire_Inside | Reggae | 314 |
  | 7 | Slingshot_Miracle_-_Whistler | Blues | 172 |
  | 8 | The_Rinn_-_Voices__2017_Version_ | Metal | 211 |
  | 9 | Rxbyn_-_Bad_Side | RnB | 481 |
  | 10 | Cortez_-_Feel__Stripped_ | Pop (stripped) | 378 |

- **SUB5** = songs 1, 3, 5, 7, 9 (every other song). It was used for the slower or later runs. Rows marked "sub5" cover only these 5 songs.
- **Spanish (4 songs, 1040 words, 14.7 min)** as a proxy for Portuguese: Baila_-_Alfonso_Lugo (Pop),
  Besando_Sapos_-_Dream_Tabu (Indie), 10._Disparan_-_criatura (Rock), Esencia_-_NandoMalo_ (Folk).
  **Fewer than 5 songs. Treat as indicative only.**

### Pipeline
1. **Separation:** Demucs `htdemucs` (demucs 4.1.0, torch 2.15.0+cpu), `apply_model(shifts=1, split=True, overlap=0.25)`,
   run once per song (`separate.py`). The vocal stem and the full mix were downmixed to mono and resampled to 16 kHz.
   Measured Demucs speed on this CPU: 0.47-0.59x real time when uncontended (about 2 min per song).
2. **Transcription.** Language was always forced (en or es). Two segmentation modes:
   - **`app`**: a line-by-line Python port of the Canta app's `src/audio/segment.ts` (loudness chunks of at most 28 s,
     with silence skipped), RMS-normalised to 0.1 as in `transcribe.worker.ts`. Each chunk is decoded independently.
     For the `_mix` runs, segmentation is computed on the mix itself, as a no-separation scenario.
   - **`fw`**: faster-whisper's native long-form decoding (sequential 30 s windows) over the whole file.
   - "greedy" = `beam_size=1, temperature=0` with **no temperature fallback**. As far as I can tell, this matches what the app
     gets from transformers.js. "fallback" = faster-whisper's default temperature ladder 0.0-1.0 with
     compression-ratio/log-prob thresholds. All `fw` runs use fallback.
3. **Scoring** (`score.py`): **alt-eval 1.2.0** `compute_metrics` (Jam-ALT normalisation, case-insensitive WER)
   and **plain WER** (jiwer 4.0.0 after lowercasing, mapping `-` to a space, and stripping punctuation except intra-word apostrophes).
   Headline WER is **corpus-level** (total errors / total reference words over the songs). The 95% CI is a
   percentile bootstrap over songs (2000 resamples). For pairwise comparisons, a *paired* bootstrap over songs on the
   difference is reported. The two metrics never differed by more than about 1.5 points, so the text quotes alt-eval.

### Models and versions
faster-whisper 1.2.1 / CTranslate2 4.9.1, **int8** on CPU, 4 threads:
`Systran/faster-whisper-base`, `-small`, `-medium`, `-large-v3`, and `mobiuslabsgmbh/faster-whisper-large-v3-turbo` ("turbo").
onnx-asr 0.12.0 / onnxruntime 1.32.0, **int8**: `nemo-parakeet-tdt-0.6b-v2` (English) and `nemo-parakeet-tdt-0.6b-v3`
(multilingual), using the same `app` chunks. Python 3.12.3 venv (made with uv). The full lock file is in `pilot/requirements-lock.txt`.

### Post-filter "derep" (`postproc.py`)
A reference-free post-filter that cuts any 1-4-word n-gram repeated more than 4 times in a row down to 4 repeats.
It was added after seeing that runaway loops ("bum bum bum ...", "ha-ha-ha-...", "Woah-oh-oh-...") dominated
some songs' errors. It is cheap, could run in the browser, and needs no reference.

## 2. Results (English, 10 songs unless marked)

### 2.1 Baseline (what the app does) and full mix

| system | songs | ref words | WER alt-eval [95% CI] | WER plain | median song WER | S / D / I (% of ref words) | RTF |
|---|---|---|---|---|---|---|---|
| small, vocals, app chunks, greedy (= app baseline) | 10 | 3151 | **45.4%** [24.9, 71.9] | 45.9% | 29.9% | 20.5 / 10.5 / 14.4 | 0.19* |
| small, full mix, app chunks, greedy | 10 | 3151 | 53.2% [29.7, 85.6] | 52.3% | 42.0% | 17.6 / 13.9 / 21.6 | 0.16 |
| small, vocals, app chunks, greedy + derep | 10 | 3151 | 37.0% [23.7, 50.0] | 37.1% | 29.9% | 14.9 / 15.2 / 6.9 | 0.19* |

The app's anecdotal 13-15% on one song is consistent with this setup on its *easier* songs. HILA measured 15.2%,
Lower Loveday 10.0% and Cortez 16.7%. However, the 10-song corpus WER is 45%, because 4 songs are at
49-185%. One song (madpix) is at 185% because of a single "bum bum bum..." loop that inserted about 300 words.

*RTF = transcription wall time / song duration (excluding model load). Rows marked * ran partly in parallel with Demucs
or other jobs, which inflated them. Uncontended figures on this CPU were roughly: base 0.04, small 0.10-0.15,
turbo 0.19-0.27, Parakeet 0.05-0.06.

### 2.2 Model-size ladder (vocal stem, app chunks, greedy)

| system | songs | ref words | WER alt-eval [95% CI] | WER plain | median song WER | S / D / I | RTF |
|---|---|---|---|---|---|---|---|
| base | 10 | 3151 | 57.6% [40.7, 78.1] | 57.5% | 56.0% | 29.3 / 6.5 / 21.8 | 0.05 |
| small | 10 | 3151 | 45.4% [24.9, 71.9] | 45.9% | 29.9% | 20.5 / 10.5 / 14.4 | 0.19* |
| large-v3-turbo | 10 | 3151 | 29.2% [19.5, 40.1] | 29.9% | 28.8% | 12.8 / 6.5 / 9.9 | 0.43* |
| base + derep | 10 | 3151 | 44.8% [33.9, 54.2] | 44.3% | 45.2% | 27.1 / 9.0 / 8.8 | |
| small + derep | 10 | 3151 | 37.0% [23.7, 50.0] | 37.1% | 29.9% | 14.9 / 15.2 / 6.9 | |
| turbo + derep | 10 | 3151 | **21.2%** [13.7, 27.2] | 21.2% | 20.5% | 10.7 / 8.9 / 1.7 | |

Same ladder on SUB5 (5 songs, 1444 words), the only songs medium and large-v3 were run on. **n = 5**:

| system (sub5) | WER alt-eval [95% CI] | WER plain | median song WER | S / D / I | RTF |
|---|---|---|---|---|---|
| base | 59.2% [35.1, 86.5] | 58.3% | 65.1% | 30.3 / 3.7 / 25.1 | 0.05 |
| small | 55.4% [15.4, 113.3] | 55.8% | 31.4% | 25.9 / 4.0 / 25.5 | 0.21* |
| medium | 39.8% [11.1, 65.1] | 36.8% | 19.8% | 18.9 / 5.3 / 15.5 | 0.28 |
| large-v3-turbo | 30.6% [15.1, 51.8] | 31.4% | 27.4% | 10.1 / 5.9 / 14.6 | 0.47* |
| large-v3 | 19.7% [9.0, 29.7] | 19.7% | 11.0% | 7.7 / 10.7 / 1.3 | 0.41 |
| base + derep | 46.5% [27.1, 61.6] | 45.0% | 47.1% | 27.8 / 6.2 / 12.5 | |
| small + derep | 39.9% [15.4, 65.2] | 39.5% | 31.4% | 13.9 / 14.3 / 11.8 | |
| medium + derep | 23.6% [11.1, 33.5] | 23.5% | 19.8% | 9.1 / 12.4 / 2.1 | |
| turbo + derep | **17.1%** [9.6, 24.0] | 16.9% | 9.9% | 7.9 / 7.7 / 1.5 | |
| large-v3 + derep (no loops, so unchanged) | 19.7% [9.0, 29.7] | 19.7% | 11.0% | 7.7 / 10.7 / 1.3 | |

Per song on SUB5 (medium / large-v3 / turbo+derep): HILA 10.8 / 9.3 / 9.9, madpix 94.8 / 19.7 / 19.2, Lower Loveday 8.4 / 7.9 / 9.6,
Slingshot 19.8 / 11.0 / 9.3, Rxbyn 55.7 / 35.6 / 27.4. large-v3 did not loop on any of the 5 songs. Paired: large-v3 vs turbo + derep
+2.6 points [-0.9, +6.3]. medium + derep vs small + derep -16.3 [-38.0, -4.3], better on 5 of 5. Measured large-v3 int8 RTF was about 0.33-0.57,
or about 1.5x turbo on this CPU.

### 2.3 Decoding and segmentation variants

All 10 songs:

| system | songs | ref words | WER alt-eval [95% CI] | WER plain | median song WER | S / D / I | RTF |
|---|---|---|---|---|---|---|---|
| small, app, greedy (baseline) | 10 | 3151 | 45.4% [24.9, 71.9] | 45.9% | 29.9% | 20.5 / 10.5 / 14.4 | 0.19* |
| small, app, greedy + temperature fallback | 10 | 3151 | 37.4% [23.2, 51.6] | 38.1% | 29.4% | 15.7 / 13.0 / 8.8 | 0.25* |
| small, app, beam 5 | 10 | 3151 | 38.8% [22.0, 61.1] | 40.0% | 26.9% | 20.3 / 4.3 / 14.2 | 0.17 |
| small, app, beam 5 + derep | 10 | 3151 | 27.8% [20.0, 34.5] | 27.9% | 26.9% | 13.7 / 10.8 / 3.3 | 0.17 |
| small, fw long-form, cond_prev=1, fallback | 10 | 3151 | 28.4% [22.6, 33.1] | 28.3% | 29.4% | 13.4 / 10.0 / 5.0 | 0.22* |
| turbo, app, greedy | 10 | 3151 | 29.2% [19.5, 40.1] | 29.9% | 28.8% | 12.8 / 6.5 / 9.9 | 0.43* |
| turbo, fw long-form, cond_prev=1, fallback | 10 | 3151 | 47.3% [32.0, 67.7] | 46.8% | 43.9% | 13.1 / 24.5 / 9.6 | 0.38 |
| turbo, fw long-form, cond_prev=0, fallback | 10 | 3151 | 22.9% [16.3, 28.8] | 22.7% | 21.0% | 10.8 / 9.2 / 3.0 | 0.27 |
| turbo, fw long-form, cond_prev=0 + derep | 10 | 3151 | 22.7% [16.2, 28.6] | 22.5% | 20.1% | 10.7 / 9.3 / 2.8 | 0.27 |

On SUB5 only (5 songs, 1444 words). **These are the only songs where VAD, prompt and turbo-on-mix were run.**

| system (sub5) | WER alt-eval [95% CI] | WER plain | S / D / I | RTF |
|---|---|---|---|---|
| small, app, greedy (baseline) | 55.4% [15.4, 113.3] | 55.8% | 25.9 / 4.0 / 25.5 | 0.21* |
| small, app, greedy + fallback | 26.5% [13.5, 36.6] | 26.7% | 13.0 / 9.3 / 4.2 | 0.28* |
| small, app, beam 5 | 50.3% [14.2, 93.8] | 52.0% | 23.1 / 2.8 / 24.4 | 0.18 |
| small, app, prompt "Lyrics:" | 48.6% [16.2, 82.2] | 50.1% | 21.7 / 5.5 / 21.5 | 0.13 |
| small, fw, cond_prev=1 | 29.4% [21.8, 35.8] | 29.3% | 11.2 / 11.8 / 6.3 | 0.16 |
| small, fw, cond_prev=0 | 26.4% [19.4, 31.7] | 26.5% | 12.5 / 10.3 / 3.5 | 0.19 |
| small, fw, cond_prev=1, Silero VAD on | 30.0% [25.2, 33.6] | 30.0% | 13.1 / 13.8 / 3.1 | 0.14 |
| small, full mix, app, greedy | 28.1% [20.6, 36.9] | 28.0% | 11.1 / 13.4 / 3.5 | 0.14 |
| turbo, app, greedy | 30.6% [15.1, 51.8] | 31.4% | 10.1 / 5.9 / 14.6 | 0.47* |
| turbo, app, greedy + derep | 17.1% [9.6, 24.0] | 16.9% | 7.9 / 7.7 / 1.5 | |
| turbo, full mix, app, greedy (+derep identical) | 21.9% [15.3, 27.7] | 21.6% | 7.8 / 11.2 / 2.8 | 0.26 |
| turbo, fw, cond_prev=1 | 37.5% [25.5, 58.3] | 36.6% | 9.8 / 17.3 / 10.4 | 0.36 |
| turbo, fw, cond_prev=0 | 18.0% [12.5, 21.6] | 18.1% | 6.5 / 10.1 / 1.4 | 0.24 |

Paired differences (paired bootstrap over songs, alt-eval WER points; "better" = songs where the second system had fewer errors):

| comparison | songs | WER | difference [95% CI] | songs better |
|---|---|---|---|---|
| small beam 5 vs greedy (app) | 10 | 45.4 -> 38.8 | -6.6 [-15.3, +3.0] | 6/10 |
| small + temperature fallback vs greedy (app) | 10 | 45.4 -> 37.4 | -7.9 [-39.1, +14.6] | 5/10 |
| small fw long-form vs app chunks (both with fallback) | 10 | 37.4 -> 28.4 | -9.0 [-22.6, +3.1] | 6/10 |
| small fw cond_prev 0 vs 1 | 5 | 29.4 -> 26.4 | -3.0 [-8.7, +3.4] | 3/5 |
| small fw VAD on vs off | 5 | 29.4 -> 30.0 | +0.6 [-4.9, +7.8] | 2/5 |
| small prompt "Lyrics:" vs none (app) | 5 | 55.4 -> 48.6 | -6.8 [-34.4, +7.0] | 2/5 |
| small full mix vs vocal stem (app) | 10 | 45.4 -> 53.2 | +7.8 [-27.8, +45.4] | 3/10 |
| turbo full mix vs vocal stem (app) | 5 | 30.6 -> 21.9 | -8.7 [-26.0, +2.2] | 3/5 |
| turbo fw cond_prev 0 vs 1 | 10 | 47.3 -> 22.9 | **-24.3 [-46.4, -9.2]** | 9/10 |
| turbo vs small (app, greedy) | 10 | 45.4 -> 29.2 | -16.1 [-37.4, +1.3] | 7/10 |
| derep on turbo app | 10 | 29.2 -> 21.2 | -8.0 [-19.1, 0.0] | 3/10 (never worse) |
| derep on small app | 10 | 45.4 -> 37.0 | -8.3 [-24.5, 0.0] | 3/10 (never worse) |
| Parakeet v2 vs small (app) | 10 | 45.4 -> 26.2 | -19.2 [-45.1, -2.3] | 7/10 |
| Parakeet v3 vs v2 | 10 | 26.2 -> 40.4 | **+14.2 [+7.6, +20.8]** | 1/10 |
| turbo fw cond0 vs turbo app + derep | 10 | 21.2 -> 22.9 | +1.7 [-2.1, +5.2] | 3/10 |

Not run: the title/artist prompt and turbo with prompt, beam 5 or VAD (all cut for time; see section 5).

### 2.4 Non-Whisper models (vocal stem, app chunks)

| system | songs | ref words | WER alt-eval [95% CI] | WER plain | median song WER | S / D / I | RTF |
|---|---|---|---|---|---|---|---|
| Parakeet TDT 0.6b v2 (en), int8 | 10 | 3151 | **26.2%** [19.2, 31.5] | 26.4% | 29.5% | 12.0 / 12.7 / 1.4 | 0.06 |
| Parakeet TDT 0.6b v3 (multilingual), int8 | 10 | 3151 | 40.4% [32.3, 49.4] | 40.9% | 45.0% | 15.8 / 23.7 / 0.9 | 0.05 |

Parakeet v2 never loops: insertions are 1.4% with no post-filter, and derep changes nothing. It is about 4x faster than turbo on
CPU. Its errors are mostly deletions, so it skips words it is unsure of. v3 deletes much more and is clearly worse on
English (worse on 9 of 10 songs).

### 2.5 Combination (computed from existing outputs, `combine.py`)

| system | songs | WER alt-eval [95% CI] | WER plain | S / D / I |
|---|---|---|---|---|
| ROVER-3: turbo-app+derep (pivot), Parakeet v2, small-beam5+derep | 10 | 21.3% [13.9, 27.1] | 21.3% | 10.4 / 9.6 / 1.3 |
| ROVER-3: turbo-app+derep (pivot), Parakeet v2, small-fw+derep | 10 | 21.2% [13.8, 27.0] | 21.2% | 10.0 / 10.1 / 1.1 |
| ROVER-3: turbo-fw-cond0 (pivot), turbo-app+derep, Parakeet v2 | 10 | **20.2%** [12.7, 26.4] | 20.1% | 9.9 / 8.9 / 1.4 |

The ROVER here is simple: each hypothesis is aligned to a pivot with jiwer, then a 2-of-3 majority vote is taken per pivot slot. An insertion relative to the pivot is kept only if both other systems insert the same word.
Best vs best single (turbo app + derep): -1.0 points [-3.9, +1.4], better on 6 of 10 songs. That is not a meaningful gain.

**Oracle bound** (plain normalisation). The share of reference words that *no* system in the set got right, assuming
insertions could always be avoided. This is a lower bound for any combination or word-choice correction that uses only these outputs:

| systems in the set | oracle WER |
|---|---|
| turbo-app alone (its own S+D rate, for reference) | 19.3% |
| turbo-fw-cond0 alone | 20.0% |
| turbo-app + Parakeet v2 | 14.4% |
| turbo-app + Parakeet v2 + small-fw | 11.6% |
| turbo-fw-cond0 + turbo-app + Parakeet v2 | 12.5% |
| all 9 full-coverage systems (turbo app/fw x2, small x5 variants, base, Parakeet v2) | **7.4%** |

Per-song oracle (turbo-app + Parakeet v2 + small-beam5): from 3.7% (Lower Loveday, Slingshot) to 18.2% (Wordsmith) and 17.8% (The Rinn).

### 2.6 Per-song WER (alt-eval, %), English

| song | ref words | small app greedy (baseline) | small fw | turbo app | turbo app + derep | turbo fw cond0 | Parakeet v2 |
|---|---|---|---|---|---|---|---|
| HILA - Give Me the Same (Pop) | 323 | 15.2 | 18.0 | 9.9 | 9.9 | 18.6 | 14.2 |
| Kinematic - Peyote (Rock) | 170 | 21.8 | 31.2 | 21.8 | 21.8 | 31.8 | 37.6 |
| madpix - One Way Street (Electronic) | 229 | 185.2 | 26.6 | 57.2 | 19.2 | 21.4 | 27.9 |
| Wordsmith - The Statement (Hip-Hop) | 634 | 48.9 | 33.4 | 30.1 | 30.1 | 36.3 | 30.6 |
| Lower Loveday - Is It Right (Indie) | 239 | 10.0 | 29.7 | 9.6 | 9.6 | 10.9 | 13.0 |
| Ridgway - Fire Inside (Reggae) | 314 | 28.3 | 26.1 | 43.6 | 25.2 | 20.7 | 34.1 |
| Slingshot Miracle - Whistler (Blues) | 172 | 31.4 | 29.1 | 72.1 | 9.3 | 9.3 | 28.5 |
| The Rinn - Voices (Metal) | 211 | 61.6 | 34.6 | 42.7 | 42.7 | 33.2 | 37.4 |
| Rxbyn - Bad Side (RnB) | 481 | 51.8 | 38.3 | 27.4 | 27.4 | 22.7 | 32.2 |
| Cortez - Feel (Stripped) (Pop) | 378 | 16.7 | 13.8 | 6.3 | 6.3 | 11.4 | 9.3 |

**No song is below 5% for any system.** The closest are Cortez (sparse acoustic, 6.3%), Slingshot after the loop
filter (9.3%), and HILA and Lower Loveday (about 10%). Rap (Wordsmith), metal (The Rinn) and RnB (Rxbyn) sit at 23-43% even for the best systems.

### 2.7 Spanish (4 songs, 1040 words: indicative only, n < 5)

| system | WER alt-eval [95% CI] | WER plain | S / D / I | RTF |
|---|---|---|---|---|
| small, fw long-form, cond_prev=1 | 39.7% [36.2, 45.2] | 39.7% | 19.8 / 15.9 / 4.0 | 0.15 |
| turbo, fw long-form, cond_prev=0 | **16.8%** [9.3, 25.7] | 16.8% | 9.3 / 5.3 / 2.2 | 0.21 |
| Parakeet v3, app chunks | 53.8% [34.3, 71.9] | 53.8% | 14.2 / 38.8 / 0.8 | 0.05 |

small fw with cond_prev=0 on the same 4 Spanish songs: 36.4% [30.7, 45.2].

Per song (small fw / turbo fw cond0 / Parakeet v3): Baila 35.2 / 29.2 / 66.5. Besando Sapos 39.9 / 7.0 / 59.2.
Disparan 49.5 / 20.6 / 76.8. Esencia 37.7 / 10.8 / 26.0. The gap between small and turbo looks larger in Spanish than in English
(about 23 points vs about 6-16 points). That fits the general pattern that small multilingual Whisper degrades more outside English.

## 3. Error analysis (best system on all 10 songs: turbo, vocals, app chunks, greedy, + derep; 21.2%)

**Edit operations:** substitutions 10.7%, deletions 8.9%, insertions 1.7% of reference words. Before the derep filter,
insertions were 9.9%: **runaway repetition loops on vocalisations alone cost turbo 8.0 points and small 8.3
points** on this set. They are concentrated in 3-4 songs: "bum bum bum", "ha-ha-ha", "Woah-oh-oh" and a "Thank you." loop.

**Manual categorisation of 40 randomly sampled error regions** (`errors.py`, seed 0; an "error region" is one
contiguous non-matching alignment chunk, so a long garbled stretch counts once):

| category | count (of 40) | examples |
|---|---|---|
| real mis-hearing (wrong word or words, dropped fast word) | 27 | one word heard as a similar-sounding word; a word heard as two; two- and three-word phrases misheard (examples removed: lyrics are not committed) |
| normalisation / reference convention | 6 | "ahold" vs "a hold" (x2), "could've" vs "could have", "em" vs "them", "tryna" vs "trying to", "want a" vs "wanna" |
| backing vocal / ad-lib / vocalisation | 3 | "yeah yeah" dropped, "ha ha ha" inserted after the line |
| repeated line or phrase dropped | 3 | a phrase sung twice in a row transcribed once (examples removed) |
| hallucination (text not sung) | 1 | a repeated chorus replaced by "...thanks to everyone" |

Reading: after loops are filtered, **about two thirds of the remaining errors are genuine acoustic mis-recognitions**,
not formatting. Normalisation issues are real but small: roughly 15% of error regions, and a
handful of words each. Even a perfect normaliser would move WER by about 1-3 points, not 15. Hallucination on
instrumental parts was mostly removed by the app-style silence skipping plus derep. Without them (long-form with
`condition_on_previous_text=True`), turbo produced "Thank you." on every window over 3 whole songs (75-98% WER on those songs).

## 4. Findings (plain statements, all measured on this sample)

1. **<5% WER was not reached by anything measured.** Best single system: turbo + loop filter, 21.2% [13.7, 27.2]
   (10 songs). Best combination: 20.2%. Best single song: 6.3%. 0 of 10 songs were under 5% for any system.
2. **The app baseline (small, vocal stem, greedy, loudness chunks) scores 45.4% corpus WER on 10 songs**, with a median song of 29.9%.
   The app's 13-15% anecdote is typical of its easiest songs (HILA 15.2%, Lower Loveday 10.0%, Cortez 16.7%). It does not hold across genres.
3. **Model size matters most.** Turbo on vocals: 29.2% vs small 45.4% (app settings). With the loop filter: 21.2% vs 37.0%.
   base is worse still (57.6%). On the 5-song subset: base 59.2%, small 55.4%, medium 39.8%, turbo 30.6%, large-v3 19.7%. With the loop filter: base 46.5%, small 39.9%, medium 23.6%, turbo 17.1%, large-v3 19.7%. So **large-v3 was not better than turbo + derep** (n=5).
4. **Runaway repetition loops are the biggest cheap win.** A 20-line n-gram repetition filter cut 8 points from both
   small and turbo and never made a song worse. Temperature fallback (-7.9 points for small) and beam 5 (-6.6 points for small)
   attack the same failure. With derep applied, beam 5 small reaches 27.8%.
5. **Beam 5 vs greedy (small): -6.6 points** [-15.3, +3.0]. The gain is mostly fewer deletions. Insertions from loops remain.
6. **condition_on_previous_text is dangerous for long-form decoding:** turbo long-form with it on 47.3% vs off 22.9%
   (-24.3 points [-46.4, -9.2], better on 9 of 10 songs). For small the effect was -3.0 points (5 songs). The app's independent
   chunks already avoid this.
7. **Silero VAD (faster-whisper's vad_filter) did not help** (small, 5 songs: +0.6 points). The prompt "Lyrics:" was not
   reliably helpful (small, 5 songs: -6.8 [-34.4, +7.0], better on only 2 of 5).
8. **Separation is not a clear win for Whisper on these songs.** Small: mix 53.2% vs vocals 45.4% (10 songs, CI spans 0).
   Turbo (5 songs): mix 21.9% vs vocals 30.6% raw, but vocals + derep 17.1%. The vocal stem mainly triggers more loops. Once loops
   are filtered, the vocal stem looks equal or better. This is not resolved at n=5-10.
9. **Parakeet TDT 0.6b v2 is a strong, fast English candidate:** 26.2% at RTF 0.06 (4x faster than turbo), with no loops.
   It is better than small (-19.2 points [-45.1, -2.3]) and not significantly worse than turbo + derep. **Parakeet v3 is much worse**
   (40.4% en, 53.8% es), mostly from deletions.
10. **Combination has little headroom with simple voting:** ROVER-3 gains only 1.0 point. The oracle bound is 11.6-12.5% for
    3 systems and 7.4% for 9 systems. So even perfect word selection among all these outputs stays above 5%. Getting under
    5% would need a better acoustic model (lyrics-fine-tuned and/or larger) or knowledge of the lyrics text (alignment
    instead of transcription), not decoding tricks.
11. **Spanish (4 songs, indicative):** turbo long-form cond0 16.8% vs small 39.7%. Small Whisper looks much weaker
    on Spanish singing than on English. Portuguese will likely behave similarly. That is an inference, not a measurement.

## 5. What could not be run, and why

- **large-v3 and medium** ran only on SUB5 (5 songs), not on all 10, and only with app chunks and greedy decoding (CPU time).
- **distil-large-v3.5**: downloaded, not run (time).
- **Turbo with beam 5, prompt or VAD**, **small with the title/artist prompt**, and **turbo on the full mix for all 10 songs**: cut for time.
- **Moonshine base**: not in onnx-asr. A transformers runner was written (`hf_run.py --kind moonshine`) but not run (time).
- **Lyrics-fine-tuned checkpoints found on Hugging Face:**
  - `mrfakename/w2v-bert-2.0-music-lyrics-ctc` (MIT, 600M w2v-BERT CTC, made for full mixes). Training data is described only
    as weak supervision from whole-song lyrics, so **it is unknown whether JamendoLyrics/Jam-ALT were excluded**. It ran at
    well over real time on this CPU (more than 10 min for one song while competing with Demucs), so it was stopped under the
    15-minute rule. No WER.
  - `radiant-lyrics/sylla-600m-v1` (GPL-3.0, alignment model built on the above; its card reports results *on* JamendoLyrics,
    so it is not a fair test model). Not run.
  - `LongshenOu/whisper-alt-singstyle111en` (Whisper-small fine-tune, no model card, no licence, training data unknown).
    A runner is ready (`hf_run.py --kind whisper`). Not run (time).
  - Vietnamese-only lyrics fine-tunes (`kelvinbksoh/whisper-*-vietnamese-lyrics-transcription`) and captioning models
    (`ChristophSchuhmann/vocal-music-whisper`) are irrelevant here.
- **RTF caveat:** early runs overlapped with Demucs or with each other (marked *). Use the uncontended figures in section 2.1.

## 6. Caveats

- 10 English songs and 4 Spanish songs. CIs are wide, and many pairwise differences are not significant. Corpus WER is dominated
  by a few catastrophic songs, which is why the median song WER is also given.
- Two variables change together in the `app` vs `fw` comparison: segmentation and temperature fallback. `small_app_vocals_fallback` isolates
  the fallback effect.
- derep and ROVER outputs are scored from plain-normalised text (lowercase, no punctuation). alt-eval WER is case- and
  punctuation-insensitive, so this has negligible effect. The plain WER column confirms it.
- The app uses transformers.js ONNX exports (q4/q8) on WebGPU/WASM, not CTranslate2 int8. Quantisation differences could
  shift WER by a little, but probably not by the 10s of points seen here between configurations.

## 7. Reproducing

All in `pilot/` (run from that folder with `.venv` active and `HF_HOME=$PWD/cache/hf`):
`download.py` (fetch audio and references), `separate.py` (Demucs stems), `transcribe.py` (faster-whisper; `--mode app|fw`,
`--beam`, `--fallback`, `--cond`, `--vad`, `--prompt`, `--input vocals|mix`, `--songs en|es|sub5`), `onnxasr_run.py` (Parakeet),
`hf_run.py` (transformers models), `postproc.py` (derep), `combine.py` (ROVER and oracle), `score.py` (alt-eval and plain WER with
bootstrap), `report.py` (tables and paired differences), `errors.py` (error dump and sample). The queue scripts
`queue*.sh` record the exact run order. Raw hypotheses are in `outputs/<system>/<song>.json` (with per-chunk text and timing), derived
systems are in `derived/`, and scores are in `results/summary.json` and `results/per_song.json`.
