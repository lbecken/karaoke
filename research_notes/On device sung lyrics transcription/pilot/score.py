"""Score every system in outputs/ (or hyps/ for derived systems) with alt-eval and plain jiwer WER.
Writes results/summary.json, results/per_song.json and prints a table.
Headline WER = corpus-level (total errors / total ref words) over the songs the system covers.
CI = percentile bootstrap over songs (2000 resamples, seed 0)."""
import glob, json, os, sys, hashlib
import numpy as np, jiwer
from alt_eval import compute_metrics
from songs import EN, ES, LANG
from common import reference, plain_norm

def load_system(d):
    hyps = {}
    for f in glob.glob(f"{d}/*.json"):
        j = json.load(open(f)); hyps[j["song"]] = j
    return hyps

def song_scores(song, text):
    lang = LANG[song]; ref = reference(song)
    m = compute_metrics([ref], [text], languages=lang, include_other=False)
    n_alt = m["hits"] + m["substitutions"] + m["deletions"]
    r, h = plain_norm(ref), plain_norm(text)
    o = jiwer.process_words(r, h if h else "")
    n_pl = o.hits + o.substitutions + o.deletions
    return {"alt_err": m["substitutions"] + m["deletions"] + m["insertions"], "alt_n": n_alt,
            "S": m["substitutions"], "D": m["deletions"], "I": m["insertions"],
            "pl_err": o.substitutions + o.deletions + o.insertions, "pl_n": n_pl}

def boot_ci(errs, ns, B=2000, seed=0):
    rng = np.random.default_rng(seed); errs, ns = np.array(errs), np.array(ns)
    idx = rng.integers(0, len(errs), (B, len(errs)))
    w = errs[idx].sum(1) / ns[idx].sum(1)
    return float(np.percentile(w, 2.5)), float(np.percentile(w, 97.5))

def main():
    os.makedirs("results", exist_ok=True)
    cache = json.load(open("results/per_song.json")) if os.path.exists("results/per_song.json") else {}
    summary = {}
    dirs = sorted(glob.glob("outputs/*")) + sorted(glob.glob("derived/*"))
    for d in dirs:
        name = os.path.basename(d); hyps = load_system(d)
        if not hyps: continue
        ps = cache.setdefault(name, {})
        for s, j in hyps.items():
            key = hashlib.md5(j["text"].encode()).hexdigest()
            if ps.get(s, {}).get("key") != key or "S" not in ps.get(s, {}):
                ps[s] = {**song_scores(s, j["text"]), "key": key,
                         "dur": j.get("duration_s", 0), "el": j.get("elapsed_s", 0)}
        for lang_set, lst in (("en", EN), ("es", ES)):
            ss = [s for s in lst if s in ps and s in hyps]
            if not ss: continue
            ae = [ps[s]["alt_err"] for s in ss]; an = [ps[s]["alt_n"] for s in ss]
            pe = [ps[s]["pl_err"] for s in ss]; pn = [ps[s]["pl_n"] for s in ss]
            dur = sum(ps[s]["dur"] for s in ss); el = sum(ps[s]["el"] for s in ss)
            cfg = next(iter(hyps.values())).get("config", {})
            summary[f"{name}|{lang_set}"] = {
                "system": name, "lang": lang_set, "n_songs": len(ss), "ref_words": sum(an),
                "wer_alt": sum(ae) / sum(an), "ci_alt": boot_ci(ae, an),
                "wer_plain": sum(pe) / sum(pn), "ci_plain": boot_ci(pe, pn),
                "S": sum(ps[s]["S"] for s in ss) / sum(an), "D": sum(ps[s]["D"] for s in ss) / sum(an),
                "I": sum(ps[s]["I"] for s in ss) / sum(an),
                "audio_s": dur, "elapsed_s": el, "rtf": el / dur if dur and el else None,
                "config": cfg, "songs": ss}
    json.dump(cache, open("results/per_song.json", "w"), indent=1)
    json.dump(summary, open("results/summary.json", "w"), indent=1)
    print(f"{'system':42s} {'lg':2s} {'n':>2s} {'words':>5s} {'altWER':>7s} {'95%CI':>13s} {'plain':>6s}  {'S':>5s} {'D':>5s} {'I':>5s} {'RTF':>6s}")
    for k, v in summary.items():
        ci = v["ci_alt"]; rtf = f"{v['rtf']:.3f}" if v["rtf"] else "  -"
        print(f"{v['system']:42s} {v['lang']:2s} {v['n_songs']:2d} {v['ref_words']:5d} {100*v['wer_alt']:6.1f}% "
              f"[{100*ci[0]:4.1f},{100*ci[1]:5.1f}] {100*v['wer_plain']:5.1f}%  {100*v['S']:5.1f} {100*v['D']:5.1f} {100*v['I']:5.1f} {rtf:>6s}")

if __name__ == "__main__":
    main()
