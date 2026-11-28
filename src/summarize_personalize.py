"""Report runs/personalize/preds.jsonl: the pre-registered analysis in personalize.py.

Per patient, each condition's score is the mean over its test clips, averaged over seeds.
Tests are paired Wilcoxon signed-rank across HEADLINE patients (tuning patients excluded).

usage: python summarize_personalize.py ../runs/personalize/preds.jsonl
"""
from __future__ import annotations

import json
import sys
from collections import defaultdict
from pathlib import Path

import numpy as np
from scipy.stats import wilcoxon


def holm(ps: list[float | None]) -> list[float | None]:
    idx = sorted((p, i) for i, p in enumerate(ps) if p is not None)
    out: list[float | None] = [None] * len(ps)
    running = 0.0
    for rank, (p, i) in enumerate(idx):
        running = max(running, min(1.0, p * (len(idx) - rank)))
        out[i] = running
    return out


def per_patient(rows: list[dict], lr_of: dict) -> dict[str, dict[str, dict[str, float]]]:
    """patient -> condition -> {cer, ster}, seeds averaged. Uses the chosen lr for trained runs."""
    acc: dict = defaultdict(lambda: defaultdict(lambda: defaultdict(list)))
    for r in rows:
        if r["k"] and r["lr"] != lr_of.get(r["patient"], r["lr"]):
            continue
        acc[r["patient"]][r["condition"]][r["seed"]].append((r["cer"], r["ster"]))
    out = {}
    for p, conds in acc.items():
        out[p] = {c: {"cer": float(np.mean([np.mean([x[0] for x in v]) for v in seeds.values()])),
                      "ster": float(np.mean([np.mean([x[1] for x in v]) for v in seeds.values()]))}
                  for c, seeds in conds.items()}
    return out


def compare(pp: dict, patients: list[str], a: str, b: str, metric: str) -> dict:
    ps = [p for p in patients if a in pp[p] and b in pp[p]]
    x = np.array([pp[p][a][metric] for p in ps]); y = np.array([pp[p][b][metric] for p in ps])
    return {"n": len(ps), a: float(x.mean()) if len(ps) else None, b: float(y.mean()) if len(ps) else None,
            "rel_cut": float((x.mean() - y.mean()) / x.mean()) if len(ps) and x.mean() else None,
            "better": int((y < x).sum()), "worse": int((y > x).sum()),
            "p": float(wilcoxon(x, y).pvalue) if len(ps) >= 5 and np.any(x != y) else None}


def summarize(path: Path) -> dict:
    rows = [json.loads(l) for l in path.open(encoding="utf-8")]
    trained_lrs = sorted({r["lr"] for r in rows if r["k"]})
    # Most common lr among non-tuning runs = the chosen one (tuning patients also ran the other lr).
    main_lrs = [r["lr"] for r in rows if r["k"] and r["role"] == "headline"]
    lr = max(set(main_lrs), key=main_lrs.count) if main_lrs else (trained_lrs[0] if trained_lrs else 0.0)
    pp = per_patient(rows, defaultdict(lambda: lr))
    band = {r["patient"]: r["band"] for r in rows}
    head = sorted(p for p in pp if any(r["patient"] == p and r["role"] == "headline" for r in rows))
    conds = sorted({c for v in pp.values() for c in v}, key=lambda c: (c.startswith("other"), int("".join(filter(str.isdigit, c)) or 0)))
    print(f"lr {lr:g}; {len(head)} headline patients, seeds {sorted({r['seed'] for r in rows})}\n")

    print("| condition | patients | mean CER | mean STER |\n|---|---|---|---|")
    for c in conds:
        ps = [p for p in head if c in pp[p]]
        print(f"| {c} | {len(ps)} | {np.mean([pp[p][c]['cer'] for p in ps]):.3f} | {np.mean([pp[p][c]['ster'] for p in ps]):.3f} |")

    h_cer = compare(pp, head, "k0", "own40", "cer")
    h_ster = compare(pp, head, "k0", "own40", "ster")
    h_cer["p_holm"], h_ster["p_holm"] = holm([h_cer["p"], h_ster["p"]])
    ctrl = compare(pp, head, "other40", "own40", "cer")
    ctrl_base = compare(pp, head, "k0", "other40", "cer")
    fp = lambda p: f"{p:.2g}" if p is not None else "n/a"
    print("\n| test | patients | before | after | relative cut | better / worse | p | Holm p |\n|---|---|---|---|---|---|---|---|")
    for name, d, a, b in [("CER: own K40 vs K0 (headline)", h_cer, "k0", "own40"),
                          ("STER: own K40 vs K0 (headline)", h_ster, "k0", "own40"),
                          ("CER: own K40 vs other-patient K40 (control)", ctrl, "other40", "own40"),
                          ("CER: other-patient K40 vs K0", ctrl_base, "k0", "other40")]:
        if d["n"]:
            print(f"| {name} | {d['n']} | {d[a]:.3f} | {d[b]:.3f} | {d['rel_cut'] * 100:+.0f}% | "
                  f"{d['better']} / {d['worse']} | {fp(d['p'])} | {fp(d.get('p_holm'))} |")

    print("\nby band (exploratory), mean CER:\n| band | patients | " + " | ".join(conds) + " |\n|---|---|" + "---|" * len(conds))
    for bnd in ("mild", "moderate", "severe"):
        ps = [p for p in head if band[p] == bnd]
        if ps:
            cells = [f"{np.mean([pp[p][c]['cer'] for p in ps if c in pp[p]]):.3f}" if any(c in pp[p] for p in ps) else "-" for c in conds]
            print(f"| {bnd} | {len(ps)} | " + " | ".join(cells) + " |")

    report = {"lr": lr, "headline_patients": head, "per_patient": pp,
              "headline_cer": h_cer, "headline_ster": h_ster, "control": ctrl, "control_vs_k0": ctrl_base}
    (path.parent / "summary.json").write_text(json.dumps(report, indent=1), encoding="utf-8")
    return report


if __name__ == "__main__":
    summarize(Path(sys.argv[1] if len(sys.argv) > 1 else "../runs/personalize/preds.jsonl"))
