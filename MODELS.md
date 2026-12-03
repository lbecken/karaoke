# Models

Every model Canta may download, with its source and licence. The machine-readable list, with
pinned revisions, file sizes and SHA-256 checksums, is [models.json](models.json). Models are
never stored in this repository; they are fetched at runtime from Hugging Face at a pinned
revision, verified, and cached on the user's device.

> **Non-commercial notice.** The forced-alignment model (MMS, by Meta) is licensed
> **CC-BY-NC 4.0**. Canta may only be used non-commercially while it ships this aligner. The
> aligner sits behind an interface so a commercially usable model can replace it (candidates
> below).

## Vocal separation

| id | Source (Hugging Face) | Size | Licence | Notes |
|---|---|---|---|---|
| `demucs-chain-fp16` | [monteslu/htdemucs-web-onnx](https://huggingface.co/monteslu/htdemucs-web-onnx) | 126 MB | MIT | HTDemucs v4, mixed fp16, split into 21 graphs. Used in production by loukai. WebGPU with `shader-f16` only |
| `demucs-fp16` | [kreiners/htdemucs-fp16-web-onnx](https://huggingface.co/kreiners/htdemucs-fp16-web-onnx) | 92 MB | MIT | Same graph as `demucs-fp32` in mixed fp16. Published 2026-11-25; single source for its claims. WebGPU with `shader-f16` only |
| `demucs-fp32` | [timcsy/demucs-web-onnx](https://huggingface.co/timcsy/demucs-web-onnx) | 181 MB | MIT | The original browser export. WebGPU or WASM |

HTDemucs: Alexandre Défossez, Simon Rouard, Meta AI. Rouard, Massa and Défossez, *Hybrid
Transformers for Music Source Separation*, ICASSP 2023. Weights MIT.

## Transcription (Whisper, by OpenAI; weights MIT)

All are `onnx-community/whisper-*_timestamped` exports, the only ones whose decoder returns the
cross-attentions that word timestamps need.

| id | Repo | Size | dtype (encoder / decoder) |
|---|---|---|---|
| `whisper-tiny-q8` | [whisper-tiny_timestamped](https://huggingface.co/onnx-community/whisper-tiny_timestamped) | 44 MB | q8 / q8 |
| `whisper-base-q8` | [whisper-base_timestamped](https://huggingface.co/onnx-community/whisper-base_timestamped) | 80 MB | q8 / q8 |
| `whisper-base-fp32-q4` | same | 209 MB | fp32 / q4 |
| `whisper-small-q8` | [whisper-small_timestamped](https://huggingface.co/onnx-community/whisper-small_timestamped) | 252 MB | q8 / q8 |
| `whisper-small-fp32-q4` | same | 589 MB | fp32 / q4 |
| `whisper-small-fp16-q4f16` | same | 325 MB | fp16 / q4f16 |
| `whisper-turbo-q4f16` | [whisper-large-v3-turbo_timestamped](https://huggingface.co/onnx-community/whisper-large-v3-turbo_timestamped) | 566 MB | q4f16 / q4f16 |
| `whisper-turbo-fp16-q4` | same | 1.61 GB | fp16 / q4 |

The app's optional lyrics check (docs/LYRICS-CHECK.md) picks `whisper-turbo-q4f16` (WebGPU with
f16), `whisper-small-fp32-q4` (WebGPU without f16), `whisper-small-q8` (desktop CPU) or
`whisper-base-q8` (iOS and other phones, WASM) automatically; Settings can choose any of them.

## Forced alignment

| id | Repo | Size | Licence |
|---|---|---|---|
| `mms-fa-q4` | [onnx-community/mms-300m-1130-forced-aligner-ONNX](https://huggingface.co/onnx-community/mms-300m-1130-forced-aligner-ONNX) | 241 MB | **CC-BY-NC 4.0** |
| `mms-fa-q4f16` | same | 197 MB | **CC-BY-NC 4.0** |
| `mms-fa-int8` | same | 317 MB | **CC-BY-NC 4.0** |

MMS: Pratap et al., *Scaling Speech Technology to 1,000+ Languages*, Meta AI, 2023. The ONNX
export derives from MahmoudAshraf's Hugging Face conversion of torchaudio's `MMS_FA` weights.
Romanisation follows uroman's behaviour for Latin script (uroman: Ulf Hermjakob, USC ISI).

The app uses `mms-fa-q4` for every song language: each language pack names its aligner
(`src/languages/<code>/index.ts`, DECISIONS.md D38), so a language can switch to another model,
such as the commercially usable candidates below.

## Which models a device downloads

| Device tier | Separation | Alignment | Total |
|---|---|---|---|
| `high` (WebGPU with `shader-f16`) | `demucs-chain-fp16`, 126 MB | `mms-fa-q4`, 241 MB | 367 MB |
| `standard` (WebGPU) and `cpu` (desktop WASM) | `demucs-fp32`, 181 MB | `mms-fa-q4`, 241 MB | 422 MB |
| `lyrics-only` | none | `mms-fa-q4`, 241 MB | 241 MB |

They download the first time a stage needs them, or ahead from Settings → Use offline (D39). The
speech model for the optional lyrics check comes on top, only when the check is used or
downloaded ahead.

## Candidates not yet in the manifest

| Model | Licence | Why it is interesting |
|---|---|---|
| [musetric/mel-band-roformer-duality-kara2-student-onnx](https://huggingface.co/musetric/mel-band-roformer-duality-kara2-student-onnx) | Apache-2.0 | Separates instrumental, lead vocal and backing vocals in one pass, so backing vocals can stay in the karaoke track. 242 MB, WebGPU, about 1.2 GB of GPU buffers per window on desktop |
| [Xenova/wav2vec2-base-960h](https://huggingface.co/Xenova/wav2vec2-base-960h) | Apache-2.0 | English CTC aligner, commercially usable |
| [onnx-community/wav2vec2-large-xlsr-53-portuguese-ONNX](https://huggingface.co/onnx-community/wav2vec2-large-xlsr-53-portuguese-ONNX) | Apache-2.0 | Portuguese CTC aligner (WhisperX default), commercially usable |
