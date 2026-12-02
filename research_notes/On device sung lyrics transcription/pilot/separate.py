"""Run Demucs htdemucs (CPU) once per song; cache 16 kHz mono vocal stem and 16 kHz mono full mix."""
import os, sys, time, json
import numpy as np, torch, librosa, soundfile as sf
from demucs.pretrained import get_model
from demucs.apply import apply_model
from songs import EN, ES
torch.set_num_threads(4)
os.makedirs("data/stems", exist_ok=True)
model = get_model("htdemucs"); model.eval()
log = json.load(open("data/stems/timing.json")) if os.path.exists("data/stems/timing.json") else {}
for s in EN + ES:
    vo, mo = f"data/stems/{s}.vocals16k.wav", f"data/stems/{s}.mix16k.wav"
    if os.path.exists(vo) and os.path.exists(mo):
        continue
    y, sr = librosa.load(f"data/audio/{s}.mp3", sr=model.samplerate, mono=False)
    if y.ndim == 1: y = np.stack([y, y])
    dur = y.shape[1] / sr
    sf.write(mo, librosa.resample(y.mean(0), orig_sr=sr, target_sr=16000), 16000)
    wav = torch.from_numpy(y).float()
    ref = wav.mean(0)
    wav_n = (wav - ref.mean()) / ref.std()
    t = time.time()
    with torch.no_grad():
        out = apply_model(model, wav_n[None], device="cpu", shifts=1, split=True, overlap=0.25, progress=False)[0]
    out = out * ref.std() + ref.mean()
    el = time.time() - t
    voc = out[model.sources.index("vocals")].mean(0).numpy()
    sf.write(vo, librosa.resample(voc, orig_sr=sr, target_sr=16000), 16000)
    log[s] = {"duration_s": dur, "demucs_s": el, "rtf": el / dur}
    json.dump(log, open("data/stems/timing.json", "w"), indent=1)
    print(s, f"{dur:.0f}s audio, {el:.0f}s demucs, RTF {el/dur:.2f}", flush=True)
