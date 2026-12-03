"""Transcribe the song sample with faster-whisper under one configuration; one JSON per song.
Modes:
  app : port of the Canta app pipeline - loudness chunks (<=28 s, silence skipped) of the input,
        each chunk RMS-normalised and decoded independently, language forced.
  fw  : faster-whisper native long-form decoding (30 s sliding windows) over the whole file.
"""
import argparse, json, os, time, sys
import numpy as np, soundfile as sf
from faster_whisper import WhisperModel
from songs import EN, ES, LANG, SUB5
from common import segment_by_loudness, normalize_rms, load_meta

ap = argparse.ArgumentParser()
ap.add_argument("--name", required=True)
ap.add_argument("--model", required=True)
ap.add_argument("--input", default="vocals", choices=["vocals", "mix"])
ap.add_argument("--mode", default="app", choices=["app", "fw"])
ap.add_argument("--beam", type=int, default=1)
ap.add_argument("--fallback", type=int, default=0, help="temperature fallback 0.2..1.0 (fw default)")
ap.add_argument("--cond", type=int, default=1)
ap.add_argument("--vad", type=int, default=0)
ap.add_argument("--prompt", default="none", choices=["none", "generic", "title"])
ap.add_argument("--compute", default="int8")
ap.add_argument("--songs", default="en")
ap.add_argument("--threads", type=int, default=4)
a = ap.parse_args()

songs = {"en": EN, "es": ES, "all": EN + ES, "sub5": SUB5}.get(a.songs) or a.songs.split(",")
meta = load_meta()
od = f"outputs/{a.name}"; os.makedirs(od, exist_ok=True)
t0 = time.time()
model = WhisperModel(a.model, device="cpu", compute_type=a.compute, cpu_threads=a.threads,
                     download_root=os.path.join(os.environ["HF_HOME"], "ct2"))
load_s = time.time() - t0
temps = [0.0, 0.2, 0.4, 0.6, 0.8, 1.0] if a.fallback else [0.0]
for s in songs:
    out = f"{od}/{s}.json"
    if os.path.exists(out): continue
    while not os.path.exists(f"data/stems/{s}.vocals16k.wav"): time.sleep(10)  # wait for separate.py
    lang = LANG.get(s, "en")
    x, sr = sf.read(f"data/stems/{s}.{'vocals' if a.input=='vocals' else 'mix'}16k.wav", dtype="float32")
    dur = len(x) / sr
    m = meta[s]
    prompt = {"none": None, "generic": "Lyrics:" if lang == "en" else "Letra:",
              "title": f"{m['artist']} - {m['title']}. Lyrics:" if lang == "en" else f"{m['artist']} - {m['title']}. Letra:"}[a.prompt]
    kw = dict(language=lang, task="transcribe", beam_size=a.beam, temperature=temps,
              condition_on_previous_text=bool(a.cond), initial_prompt=prompt, vad_filter=bool(a.vad))
    t = time.time(); chunks = []
    if a.mode == "app":
        segs = segment_by_loudness(x, sr)
        for st, en in segs:
            seg_iter, _ = model.transcribe(normalize_rms(x[st:en]), **kw)
            txt = " ".join(z.text.strip() for z in seg_iter).strip()
            chunks.append({"start": st / sr, "end": en / sr, "text": txt})
    else:
        seg_iter, _ = model.transcribe(x, **kw)
        for z in seg_iter:
            chunks.append({"start": z.start, "end": z.end, "text": z.text.strip()})
    el = time.time() - t
    text = "\n".join(c["text"] for c in chunks if c["text"])
    json.dump({"song": s, "lang": lang, "config": vars(a), "duration_s": dur, "elapsed_s": el,
               "rtf": el / dur, "load_s": load_s, "text": text, "chunks": chunks},
              open(out, "w"), indent=1, ensure_ascii=False)
    print(f"[{a.name}] {s} {dur:.0f}s audio {el:.1f}s RTF {el/dur:.3f}", flush=True)
