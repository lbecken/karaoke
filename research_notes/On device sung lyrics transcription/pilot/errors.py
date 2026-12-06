"""Dump word errors of one system (plain-normalised alignment) with context, and a fixed random sample of 40.
Usage: python errors.py SYSTEM [N=40]"""
import sys, json, random, os
import jiwer
from songs import EN
from common import reference, plain_norm
sysname = sys.argv[1]; N = int(sys.argv[2]) if len(sys.argv) > 2 else 40
errs = []
for s in EN:
    p = f"outputs/{sysname}/{s}.json"
    if not os.path.exists(p): p = f"derived/{sysname}/{s}.json"
    if not os.path.exists(p): continue
    ref = plain_norm(reference(s)).split(); hyp = plain_norm(json.load(open(p))["text"]).split()
    o = jiwer.process_words(" ".join(ref), " ".join(hyp))
    for ch in o.alignments[0]:
        if ch.type == "equal": continue
        r = ref[ch.ref_start_idx:ch.ref_end_idx]; h = hyp[ch.hyp_start_idx:ch.hyp_end_idx]
        ctx = " ".join(ref[max(0, ch.ref_start_idx - 6):ch.ref_start_idx]) + " [[" + " ".join(r) + "]] " + " ".join(ref[ch.ref_end_idx:ch.ref_end_idx + 6])
        hctx = " ".join(hyp[max(0, ch.hyp_start_idx - 6):ch.hyp_start_idx]) + " [[" + " ".join(h) + "]] " + " ".join(hyp[ch.hyp_end_idx:ch.hyp_end_idx + 6])
        errs.append({"song": s, "type": ch.type, "n_words": max(len(r), len(h)), "ref": " ".join(r), "hyp": " ".join(h), "ref_ctx": ctx, "hyp_ctx": hctx})
# Lyrics are never committed (docs/BRIEF.md §11): results/ keeps only song, type and size; the full
# errors with their words go to derived/, which .gitignore keeps out of the repository.
os.makedirs("results", exist_ok=True); os.makedirs("derived", exist_ok=True)
json.dump([{k: e[k] for k in ("song", "type", "n_words")} for e in errs], open(f"results/errors_{sysname}.json", "w"), indent=1)
json.dump(errs, open(f"derived/errors_{sysname}.json", "w"), indent=1, ensure_ascii=False)
random.seed(0); samp = random.sample(errs, min(N, len(errs)))
for i, e in enumerate(samp):
    print(f"#{i} {e['song'][:22]} {e['type']}({e['n_words']}) REF: {e['ref_ctx']}\n      HYP: {e['hyp_ctx']}")
print("total error chunks:", len(errs), "by type:", {t: sum(e['n_words'] for e in errs if e['type']==t) for t in ('substitute','delete','insert')})
