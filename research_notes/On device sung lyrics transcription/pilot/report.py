"""Print markdown tables from results/summary.json and results/per_song.json."""
import json, sys
from songs import EN, ES, SUB5
S = json.load(open("results/summary.json")); P = json.load(open("results/per_song.json"))

def row(name, lang="en", songs=None):
    """Corpus WER for `name` restricted to `songs` (default: all it covers)."""
    import numpy as np
    from score import boot_ci
    ps = P.get(name, {}); lst = EN if lang == "en" else ES
    ss = [s for s in (songs or lst) if s in ps]
    if not ss: return None
    ae = [ps[s]["alt_err"] for s in ss]; an = [ps[s]["alt_n"] for s in ss]
    pe = [ps[s]["pl_err"] for s in ss]; pn = [ps[s]["pl_n"] for s in ss]
    el = sum(ps[s]["el"] for s in ss); du = sum(ps[s]["dur"] for s in ss)
    ci = boot_ci(ae, an)
    return dict(n=len(ss), words=sum(an), alt=100*sum(ae)/sum(an), lo=100*ci[0], hi=100*ci[1], plain=100*sum(pe)/sum(pn),
                S=100*sum(ps[s]["S"] for s in ss)/sum(an), D=100*sum(ps[s]["D"] for s in ss)/sum(an), I=100*sum(ps[s]["I"] for s in ss)/sum(an),
                rtf=(el/du if el and du else None), med=100*float(np.median([a/b for a, b in zip(ae, an)])))

def table(names, lang="en", songs=None, title=""):
    print(f"\n{title}\n")
    print("| system | songs | ref words | WER alt-eval [95% CI] | WER plain | median song WER | S / D / I (% of ref) | RTF |")
    print("|---|---|---|---|---|---|---|---|")
    for n in names:
        r = row(n, lang, songs)
        if not r: continue
        rtf = f"{r['rtf']:.2f}" if r["rtf"] else "-"
        print(f"| {n} | {r['n']} | {r['words']} | {r['alt']:.1f}% [{r['lo']:.1f}, {r['hi']:.1f}] | {r['plain']:.1f}% | {r['med']:.1f}% | {r['S']:.1f} / {r['D']:.1f} / {r['I']:.1f} | {rtf} |")

def per_song(names, lang="en"):
    lst = EN if lang == "en" else ES
    print("\n| song | ref words | " + " | ".join(names) + " |"); print("|---" * (len(names) + 2) + "|")
    for s in lst:
        cells = []
        for n in names:
            v = P.get(n, {}).get(s); cells.append(f"{100*v['alt_err']/v['alt_n']:.1f}" if v else "-")
        nref = next((P[n][s]["alt_n"] for n in names if s in P.get(n, {})), "-")
        print(f"| {s} | {nref} | " + " | ".join(cells) + " |")


def diff(a, b, lang="en", B=2000, seed=0):
    """Paired bootstrap over common songs: corpus WER(b) - WER(a), alt-eval, in points."""
    import numpy as np
    lst = EN if lang == "en" else ES
    ss = [s for s in lst if s in P.get(a, {}) and s in P.get(b, {})]
    ea = np.array([P[a][s]["alt_err"] for s in ss]); eb = np.array([P[b][s]["alt_err"] for s in ss])
    n = np.array([P[a][s]["alt_n"] for s in ss])
    d = 100 * (eb.sum() - ea.sum()) / n.sum()
    idx = np.random.default_rng(seed).integers(0, len(ss), (B, len(ss)))
    ds = 100 * (eb[idx].sum(1) - ea[idx].sum(1)) / n[idx].sum(1)
    better = sum(1 for s in ss if P[b][s]["alt_err"] < P[a][s]["alt_err"])
    print(f"| {b} vs {a} | {len(ss)} | {100*ea.sum()/n.sum():.1f} -> {100*eb.sum()/n.sum():.1f} | {d:+.1f} [{np.percentile(ds,2.5):+.1f}, {np.percentile(ds,97.5):+.1f}] | {better}/{len(ss)} |")

if __name__ == "__main__":
    exec(sys.argv[1] if len(sys.argv) > 1 else "table(sorted(P), title='all')")
