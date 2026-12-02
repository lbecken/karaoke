#!/bin/bash
# Main run queue, in priority order. Each command skips songs already done, so it can be re-run.
cd "$(dirname "$0")"; source .venv/bin/activate; export HF_HOME=$PWD/cache/hf
T="python transcribe.py"
$T --name small_app_vocals_greedy --model small
$T --name turbo_app_vocals_greedy --model large-v3-turbo
$T --name small_app_mix_greedy --model small --input mix
python onnxasr_run.py --name parakeet_v2_app_vocals --model nemo-parakeet-tdt-0.6b-v2
$T --name base_app_vocals_greedy --model base
$T --name small_app_vocals_beam5 --model small --beam 5
$T --name small_fw_vocals_cond1 --model small --mode fw --fallback 1 --cond 1
$T --name small_fw_vocals_cond0 --model small --mode fw --fallback 1 --cond 0
$T --name small_fw_vocals_vad_cond1 --model small --mode fw --fallback 1 --cond 1 --vad 1
$T --name small_app_vocals_prompt_generic --model small --prompt generic
$T --name small_app_vocals_prompt_title --model small --prompt title
$T --name turbo_app_mix_greedy --model large-v3-turbo --input mix
$T --name medium_app_vocals_greedy --model medium
python onnxasr_run.py --name parakeet_v3_app_vocals --model nemo-parakeet-tdt-0.6b-v3
$T --name turbo_app_vocals_beam5 --model large-v3-turbo --beam 5 --songs sub5
$T --name turbo_fw_vocals_cond1 --model large-v3-turbo --mode fw --fallback 1 --cond 1 --songs sub5
$T --name turbo_app_vocals_prompt_title --model large-v3-turbo --prompt title --songs sub5
$T --name large-v3_app_vocals_greedy --model large-v3 --songs sub5
echo QUEUE2 DONE
