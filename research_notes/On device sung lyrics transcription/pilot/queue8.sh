#!/bin/bash
# Final queue: extend the best configuration (turbo long-form, cond=0) to all songs.
cd "$(dirname "$0")"; source .venv/bin/activate; export HF_HOME=$PWD/cache/hf
while pgrep -f "transcribe.py|onnxasr_run.py" > /dev/null; do sleep 5; done
T="python transcribe.py"
$T --name turbo_fw_vocals_cond0 --model large-v3-turbo --mode fw --fallback 1 --cond 0 --songs all
$T --name small_fw_vocals_cond0 --model small --mode fw --fallback 1 --cond 0 --songs es
$T --name medium_app_vocals_greedy --model medium --songs sub5
$T --name large-v3_app_vocals_greedy --model large-v3 --songs sub5
echo QUEUE8 DONE
