"""Transcribe with transformers models on app-style loudness chunks (segmentation computed on the input signal).
  --kind moonshine  : UsefulSensors/moonshine-base (English only)
  --kind ctc        : Wav2Vec2BertForCTC lyrics model, greedy CTC
  --kind whisper    : any transformers Whisper checkpoint, greedy, language forced
"""
import argparse, json, os, time
import numpy as np, soundfile as sf, torch
from songs import EN, ES, LANG, SUB5
from common import segment_by_loudness, normalize_rms
torch.set_num_threads(4)
ap = argparse.ArgumentParser()
ap.add_argument("--name", required=True); ap.add_argument("--model", required=True)
ap.add_argument("--kind", required=True, choices=["moonshine", "ctc", "whisper"])
ap.add_argument("--input", default="vocals"); ap.add_argument("--songs", default="en")
ap.add_argument("--processor", default=None)
a = ap.parse_args()
songs = {"en": EN, "es": ES, "all": EN + ES, "sub5": SUB5}.get(a.songs) or a.songs.split(",")
t0 = time.time()
if a.kind == "moonshine":
    from transformers import AutoProcessor, MoonshineForConditionalGeneration
    proc = AutoProcessor.from_pretrained(a.model); model = MoonshineForConditionalGeneration.from_pretrained(a.model).eval()
elif a.kind == "ctc":
    from transformers import Wav2Vec2BertForCTC, Wav2Vec2BertProcessor
    proc = Wav2Vec2BertProcessor.from_pretrained(a.model); model = Wav2Vec2BertForCTC.from_pretrained(a.model).eval()
else:
    from transformers import WhisperForConditionalGeneration, WhisperProcessor
    proc = WhisperProcessor.from_pretrained(a.processor or a.model); model = WhisperForConditionalGeneration.from_pretrained(a.model).eval()
load_s = time.time() - t0

def run(x, lang):
    if a.kind == "moonshine":
        inp = proc(x, sampling_rate=16000, return_tensors="pt")
        mx = int(len(x) / 16000 * 6.5) + 10
        ids = model.generate(**inp, max_new_tokens=mx)
        return proc.batch_decode(ids, skip_special_tokens=True)[0]
    if a.kind == "ctc":
        inp = proc(x, sampling_rate=16000, return_tensors="pt")
        logits = model(**inp).logits
        return proc.batch_decode(logits.argmax(-1))[0]
    inp = proc(x, sampling_rate=16000, return_tensors="pt")
    ids = model.generate(inp.input_features, language=lang, task="transcribe", num_beams=1, max_new_tokens=440)
    return proc.batch_decode(ids, skip_special_tokens=True)[0]

od = f"outputs/{a.name}"; os.makedirs(od, exist_ok=True)
for s in songs:
    out = f"{od}/{s}.json"
    if os.path.exists(out): continue
    while not os.path.exists(f"data/stems/{s}.vocals16k.wav"): time.sleep(10)
    x, sr = sf.read(f"data/stems/{s}.{'vocals' if a.input=='vocals' else 'mix'}16k.wav", dtype="float32")
    dur = len(x) / sr; t = time.time(); chunks = []
    with torch.inference_mode():
        for st, en in segment_by_loudness(x, sr):
            chunks.append({"start": st / sr, "end": en / sr, "text": run(normalize_rms(x[st:en]), LANG[s]).strip()})
    el = time.time() - t
    json.dump({"song": s, "lang": LANG[s], "config": vars(a), "duration_s": dur, "elapsed_s": el, "rtf": el / dur,
               "load_s": load_s, "text": "\n".join(c["text"] for c in chunks if c["text"]), "chunks": chunks},
              open(out, "w"), indent=1, ensure_ascii=False)
    print(f"[{a.name}] {s} RTF {el/dur:.3f}", flush=True)
