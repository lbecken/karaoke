"""Transcribe with onnx-asr models (Parakeet TDT v2/v3, Canary) on the app-style loudness chunks."""
import argparse, json, os, time
import numpy as np, soundfile as sf, onnxruntime as ort
import onnx_asr
from songs import EN, ES, LANG, SUB5
from common import segment_by_loudness, normalize_rms

ap = argparse.ArgumentParser()
ap.add_argument("--name", required=True); ap.add_argument("--model", required=True)
ap.add_argument("--quant", default="int8"); ap.add_argument("--input", default="vocals")
ap.add_argument("--songs", default="en")
a = ap.parse_args()
songs = {"en": EN, "es": ES, "all": EN + ES, "sub5": SUB5}.get(a.songs) or a.songs.split(",")
so = ort.SessionOptions(); so.intra_op_num_threads = 4
t0 = time.time()
model = onnx_asr.load_model(a.model, quantization=a.quant or None, sess_options=so)
load_s = time.time() - t0
od = f"outputs/{a.name}"; os.makedirs(od, exist_ok=True)
for s in songs:
    out = f"{od}/{s}.json"
    if os.path.exists(out) or not os.path.exists(f"data/stems/{s}.vocals16k.wav"): continue
    x, sr = sf.read(f"data/stems/{s}.{'vocals' if a.input=='vocals' else 'mix'}16k.wav", dtype="float32")
    dur = len(x) / sr; t = time.time(); chunks = []
    for st, en in segment_by_loudness(x, sr):
        kw = {"language": LANG[s]} if "canary" in a.model else {}
        txt = model.recognize(normalize_rms(x[st:en]), sample_rate=sr, **kw)
        chunks.append({"start": st / sr, "end": en / sr, "text": txt.strip()})
    el = time.time() - t
    json.dump({"song": s, "lang": LANG[s], "config": vars(a), "duration_s": dur, "elapsed_s": el, "rtf": el / dur,
               "load_s": load_s, "text": "\n".join(c["text"] for c in chunks if c["text"]), "chunks": chunks},
              open(out, "w"), indent=1, ensure_ascii=False)
    print(f"[{a.name}] {s} RTF {el/dur:.3f}", flush=True)
