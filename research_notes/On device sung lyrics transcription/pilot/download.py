import os, shutil, json
from huggingface_hub import hf_hub_download
from songs import EN, ES, LANG
os.makedirs("data/audio", exist_ok=True); os.makedirs("data/lyrics", exist_ok=True)
meta = {}
for l in ("en", "es"):
    p = hf_hub_download("jamendolyrics/jam-alt", f"subsets/{l}/metadata.jsonl", repo_type="dataset")
    for line in open(p):
        d = json.loads(line); meta[d["name"]] = {k: v for k, v in d.items() if k != "lines"}
json.dump(meta, open("data/metadata.json", "w"), indent=1, ensure_ascii=False)
for s in EN + ES:
    a = hf_hub_download("jamendolyrics/jam-alt", f"subsets/{LANG[s]}/audio/{s}.mp3", repo_type="dataset")
    t = hf_hub_download("jamendolyrics/jam-alt", f"lyrics/{s}.txt", repo_type="dataset")
    shutil.copy(a, f"data/audio/{s}.mp3"); shutil.copy(t, f"data/lyrics/{s}.txt")
    print("ok", s)
