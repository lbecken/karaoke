import json, re, os
import numpy as np

def load_meta():
    return json.load(open("data/metadata.json"))

def reference(song):
    return open(f"data/lyrics/{song}.txt", encoding="utf-8").read()

# ---- Port of the app's src/audio/segment.ts (segmentByLoudness, defaults) ----
D = dict(hop=0.02, window=0.04, absoluteFloorDb=-50, relativeDb=28, loudPercentile=0.95,
         minSilence=0.35, minVoiced=0.15, pad=0.2, maxMergeGap=1.5, maxChunk=28)

def frame_db(x, sr, hop, window):
    hs = max(1, round(hop * sr)); ws = max(1, round(window * sr))
    n = int(np.ceil(len(x) / hs)); out = np.empty(n, dtype=np.float32)
    x2 = np.concatenate([[0.0], np.cumsum(x.astype(np.float64) ** 2)])
    for f in range(n):
        c = f * hs + (hs >> 1); s = max(0, c - (ws >> 1)); e = min(len(x), s + ws)
        ms = (x2[e] - x2[s]) / (e - s) if e > s else 0
        out[f] = 10 * np.log10(ms) if ms > 1e-12 else -120
    return out

def segment_by_loudness(x, sr=16000, **kw):
    o = {**D, **kw}
    db = frame_db(x, sr, o["hop"], o["window"])
    if len(db) == 0: return []
    hs = max(1, round(o["hop"] * sr))
    srt = np.sort(db); loud = srt[min(len(srt) - 1, int(np.floor(o["loudPercentile"] * len(srt))))]
    thr = max(o["absoluteFloorDb"], loud - o["relativeDb"])
    voiced = db > thr
    runs, st = [], -1
    for i in range(len(voiced) + 1):
        on = i < len(voiced) and voiced[i]
        if on and st < 0: st = i
        if not on and st >= 0: runs.append([st, i]); st = -1
    mg = round(o["minSilence"] / o["hop"]); br = []
    for r in runs:
        if br and r[0] - br[-1][1] < mg: br[-1][1] = r[1]
        else: br.append(list(r))
    mv = round(o["minVoiced"] / o["hop"]); br = [r for r in br if r[1] - r[0] >= mv]
    pad = round(o["pad"] * sr)
    regs = []
    for s, e in br:
        a, b = max(0, s * hs - pad), min(len(x), e * hs + pad)
        if regs and a <= regs[-1][1]: regs[-1][1] = max(regs[-1][1], b)
        else: regs.append([a, b])
    mx = round(o["maxChunk"] * sr); split = []
    for a, b in regs:
        start = a
        while b - start > mx:
            lo = int((start + mx * 0.5) // hs); hi = min(len(db) - 1, int((start + mx) // hs) - 1)
            best = hi
            for f in range(lo, hi + 1):
                if db[f] < db[best]: best = f
            cut = max(start + 1, min(best * hs, start + mx)); split.append([start, cut]); start = cut
        split.append([start, b])
    gap = round(o["maxMergeGap"] * sr); merged = []
    for s, e in split:
        if merged and s - merged[-1][1] <= gap and e - merged[-1][0] <= mx: merged[-1][1] = e
        else: merged.append([s, e])
    return merged

def normalize_rms(x, target=0.1):
    r = np.sqrt(np.mean(x.astype(np.float64) ** 2))
    return (x * (target / r)).astype(np.float32) if r > 1e-9 else x.astype(np.float32)

# ---- scoring ----
def plain_norm(t):
    t = t.lower().replace("’", "'").replace("-", " ")
    t = re.sub(r"[^\w\s']", " ", t)
    t = re.sub(r"(?<!\w)'|'(?!\w)", " ", t)
    return " ".join(t.split())
