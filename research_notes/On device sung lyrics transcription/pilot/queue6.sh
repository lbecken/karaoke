#!/bin/bash
# Final queue after seeing that fw long-form decoding beats app-style chunks for small.
cd "$(dirname "$0")"; source .venv/bin/activate; export HF_HOME=$PWD/cache/hf
while pgrep -f "transcribe.py" > /dev/null; do sleep 5; done
T="python transcribe.py"
$T --name small_app_vocals_prompt_generic --model small --prompt generic --songs sub5
$T --name turbo_app_mix_greedy --model large-v3-turbo --input mix --songs sub5
$T --name turbo_fw_vocals_cond1 --model large-v3-turbo --mode fw --fallback 1 --cond 1
python onnxasr_run.py --name parakeet_v3_app_vocals --model nemo-parakeet-tdt-0.6b-v3 --songs all
$T --name small_fw_vocals_cond1 --model small --mode fw --fallback 1 --cond 1 --songs es
$T --name medium_app_vocals_greedy --model medium --songs sub5
$T --name turbo_fw_vocals_cond1 --model large-v3-turbo --mode fw --fallback 1 --cond 1 --songs es
$T --name large-v3_app_vocals_greedy --model large-v3 --songs sub5
$T --name turbo_app_vocals_beam5 --model large-v3-turbo --beam 5 --songs sub5
echo QUEUE6 DONE
