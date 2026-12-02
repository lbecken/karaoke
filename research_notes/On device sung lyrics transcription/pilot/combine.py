"""Combination tricks from existing outputs:
  ROVER-style 3-way word voting (pivot = first system), and oracle bound over a set of systems.
Usage: python combine.py rover NAME SYS_PIVOT SYS2 SYS3
       python combine.py oracle SYS1 SYS2 ...   (prints oracle WER over the songs all systems cover)
Words are compared after plain normalisation (lowercase, punctuation stripped)."""
import sys, json, os, glob
import jiwer
from collections import Counter
from songs import EN, ES, LANG
from common import reference, plain_norm

def words(sysname, song):
    p = f"outputs/{sysname}/{song}.json"
    if not os.path.exists(p): p = f"derived/{sysname}/{song}.json"
    if not os.path.exists(p): return None
    return plain_norm(json.load(open(p))["text"]).split()

def align_to(pivot, other):
    """For each pivot index: word from other (or '' if deleted); plus insertions before each pivot index (and at end)."""
    o = jiwer.process_words(" ".join(pivot) or "x", " ".join(other) or "x")
    slot = [""] * len(pivot); ins = [[] for _ in range(len(pivot) + 1)]
    for ch in o.alignments[0]:
        if ch.type in ("equal", "substitute"):
            for k in range(ch.ref_end_idx - ch.ref_start_idx):
                slot[ch.ref_start_idx + k] = other[ch.hyp_start_idx + k]
        elif ch.type == "insert":
            ins[ch.ref_start_idx].extend(other[ch.hyp_start_idx:ch.hyp_end_idx])
    return slot, ins

def rover(p, a, b):
    sa, ia = align_to(p, a); sb, ib = align_to(p, b); out = []
    for i in range(len(p) + 1):
        # insertion relative to pivot kept only if the other two agree on it
        common = [w for w in ia[i] if w in ib[i]]
        out.extend(common)
        if i == len(p): break
        votes = Counter([p[i], sa[i], sb[i]])
        w, c = votes.most_common(1)[0]
        if c >= 2: 
            if w: out.append(w)
        else: out.append(p[i])
    return out

def oracle(systems, songs):
    miss = n = 0; per = {}
    for s in songs:
        ref = plain_norm(reference(s)).split()
        hit = [False] * len(ref)
        for sy in systems:
            h = words(sy, s)
            o = jiwer.process_words(" ".join(ref), " ".join(h) or "x")
            for ch in o.alignments[0]:
                if ch.type == "equal":
                    for k in range(ch.ref_start_idx, ch.ref_end_idx): hit[k] = True
        per[s] = 1 - sum(hit) / len(ref)
        miss += len(ref) - sum(hit); n += len(ref)
    return miss / n, per

if __name__ == "__main__":
    cmd = sys.argv[1]
    if cmd == "rover":
        name, sp, s2, s3 = sys.argv[2:6]
        os.makedirs(f"derived/{name}", exist_ok=True)
        for s in EN + ES:
            ws = [words(x, s) for x in (sp, s2, s3)]
            if any(w is None for w in ws): continue
            json.dump({"song": s, "lang": LANG[s], "config": {"rover": [sp, s2, s3]}, "text": " ".join(rover(*ws))},
                      open(f"derived/{name}/{s}.json", "w"), ensure_ascii=False)
        print("wrote", name)
    elif cmd == "oracle":
        systems = sys.argv[2:]
        for lst, lg in ((EN, "en"), (ES, "es")):
            songs = [s for s in lst if all(words(x, s) is not None for x in systems)]
            if not songs: continue
            w, per = oracle(systems, songs)
            print(f"oracle {lg} n={len(songs)} {'+'.join(systems)}: plain-norm oracle WER (deletion/substitution only) = {100*w:.1f}%")
            for s in songs: print(f"   {s:40s} {100*per[s]:.1f}%")
