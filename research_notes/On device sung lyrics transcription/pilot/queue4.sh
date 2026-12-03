#!/bin/bash
# Extra candidates, run after queue3 if time allows.
cd "$(dirname "$0")"; source .venv/bin/activate; export HF_HOME=$PWD/cache/hf
while pgrep -f queue3.sh > /dev/null; do sleep 20; done
python hf_run.py --name moonshine-base_app_vocals --kind moonshine --model UsefulSensors/moonshine-base --songs sub5
python hf_run.py --name whisper-alt-singstyle111en_app_vocals --kind whisper --model LongshenOu/whisper-alt-singstyle111en --processor openai/whisper-small --songs sub5
echo QUEUE4 DONE
