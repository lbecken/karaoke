#!/bin/bash
# Last queue: after turbo long-form (cond=1) collapsed into "Thank you." loops on 3 songs.
cd "$(dirname "$0")"; source .venv/bin/activate; export HF_HOME=$PWD/cache/hf
while pgrep -f "transcribe.py|onnxasr_run.py" > /dev/null; do sleep 5; done
T="python transcribe.py"
python onnxasr_run.py --name parakeet_v3_app_vocals --model nemo-parakeet-tdt-0.6b-v3 --songs all
$T --name turbo_fw_vocals_cond0 --model large-v3-turbo --mode fw --fallback 1 --cond 0 --songs sub5
$T --name small_fw_vocals_cond1 --model small --mode fw --fallback 1 --cond 1 --songs es
$T --name turbo_app_vocals_greedy --model large-v3-turbo --songs es
$T --name medium_app_vocals_greedy --model medium --songs sub5
$T --name turbo_fw_vocals_vad_cond1 --model large-v3-turbo --mode fw --fallback 1 --cond 1 --vad 1 --songs sub5
$T --name large-v3_app_vocals_greedy --model large-v3 --songs sub5
echo QUEUE7 DONE
