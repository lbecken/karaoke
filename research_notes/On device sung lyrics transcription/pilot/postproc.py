"""Derived system: collapse runaway repetition loops in a hypothesis (a cheap, reference-free post-filter).
Any n-gram (n=1..4) repeated consecutively more than MAXREP times is cut to MAXREP repeats.
Usage: python postproc.py SYSTEM [MAXREP=4]  -> derived/SYSTEM+derep/"""
import sys, json, os, glob
from common import plain_norm
sysname = sys.argv[1]; MAXREP = int(sys.argv[2]) if len(sys.argv) > 2 else 4


def derep_simple(w):
    for n in range(1, 5):
        out = []; i = 0
        while i < len(w):
            g = w[i:i + n]; k = 1
            while len(g) == n and w[i + k * n:i + (k + 1) * n] == g: k += 1
            if k > MAXREP:
                out.extend(g * MAXREP); i += k * n
            else:
                out.append(w[i]); i += 1
        w = out
    return w

od = f"derived/{sysname}+derep"; os.makedirs(od, exist_ok=True)
for f in glob.glob(f"outputs/{sysname}/*.json"):
    j = json.load(open(f))
    j["text"] = " ".join(derep_simple(plain_norm(j["text"]).split()))
    j["config"] = {"derep_of": sysname, "maxrep": MAXREP}
    json.dump(j, open(f"{od}/{os.path.basename(f)}", "w"), ensure_ascii=False)
print("wrote", od)
