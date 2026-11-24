"""
Compare cross-validation runs clip by clip: stock Whisper, the published model, and each run.

Reads the per-clip predictions train_real_cv.py writes (preds/stock.jsonl, preds/init.jsonl,
preds/fold*.jsonl) and prints, per corpus and per MDSC severity band, mean CER and STER
(Mandarin) or CER and WER (English), with paired Wilcoxon tests on the same clips.

usage (from src/):
  python compare_cv.py --runs A=../runs/cv_mdsc_base B=../runs/cv_mdsc_tone --xlsx ../data/mdsc/Intelligibility.xlsx
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

BANDS = ("mild", "moderate", "severe", "all")


def _load(paths: list[Path]) -> dict[str, dict]:
    out = {}
    for p in paths:
        for line in p.open(encoding="utf-8"):
            r = json.loads(line)
            out[r["clip"]] = r
    return out


def load_runs(runs: dict[str, Path]) -> dict[str, dict[str, dict]]:
    """{model tag: {clip: prediction}} for stock, init (from the first run) and every run's fold models."""
    first = next(iter(runs.values()))
    models = {"stock": _load([first / "preds" / "stock.jsonl"]), "init": _load([first / "preds" / "init.jsonl"])}
    for tag, d in runs.items():
        models[tag] = _load(sorted((d / "preds").glob("fold*.jsonl")))
    return models


def _wilcoxon(x: np.ndarray, y: np.ndarray) -> float | None:
    from scipy.stats import wilcoxon
    return float(wilcoxon(x, y).pvalue) if len(x) >= 10 and np.any(x != y) else None


def table(models: dict[str, dict[str, dict]], clips: list[str], metric: str, pairs: list[tuple[str, str]]) -> dict:
    """Mean `metric` per model on `clips`, and for each (a, b) pair the relative cut of b vs a and its p."""
    vals = {t: np.array([m[c][metric] for c in clips]) for t, m in models.items()}
    out = {"n": len(clips), "mean": {t: float(v.mean()) for t, v in vals.items()}}
    for a, b in pairs:
        x, y = vals[a], vals[b]
        out[f"{b}_vs_{a}"] = {"cut": float((x.mean() - y.mean()) / x.mean()) if x.mean() else 0.0,
                              "p": _wilcoxon(x, y), "better": int((y < x).sum()), "worse": int((y > x).sum())}
    return out


def speakers_better(models: dict[str, dict[str, dict]], clips: list[str], metric: str, a: str, b: str) -> tuple[int, int]:
    per: dict[str, list[float]] = {}
    for c in clips:
        per.setdefault(models[b][c]["speaker"], []).append(models[a][c][metric] - models[b][c][metric])
    return int(sum(np.mean(v) > 0 for v in per.values())), int(sum(np.mean(v) < 0 for v in per.values()))


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--runs", nargs="+", required=True, help="TAG=run_dir, in order")
    ap.add_argument("--xlsx", default="../data/mdsc/Intelligibility.xlsx")
    ap.add_argument("--out", default=None, help="write the report as JSON here")
    a = ap.parse_args()
    runs = {s.split("=", 1)[0]: Path(s.split("=", 1)[1]) for s in a.runs}
    models = load_runs(runs)
    common = sorted(set.intersection(*(set(m) for m in models.values())))
    tags = list(runs)
    pairs = [("stock", t) for t in tags] + [("init", t) for t in tags] + list(zip(tags, tags[1:]))

    from eval_mdsc import band, intelligibility
    sev = {f"mdsc:{s}": band(v) for s, v in intelligibility(Path(a.xlsx)).items()} if Path(a.xlsx).is_file() else {}

    report = {}
    for corpus in sorted({models["stock"][c]["corpus"] for c in common}):
        cc = [c for c in common if models["stock"][c]["corpus"] == corpus]
        metrics = ("cer", "ster") if models["stock"][cc[0]]["language"] == "zh" else ("cer", "wer")
        groups = {"all": cc}
        if corpus == "mdsc":
            for b in BANDS[:-1]:
                groups[b] = [c for c in cc if sev.get(models["stock"][c]["speaker"]) == b]
        for g, gc in groups.items():
            if not gc:
                continue
            for metric in metrics:
                t = table(models, gc, metric, pairs)
                t["speakers_better_worse"] = {f"{b}_vs_{x}": speakers_better(models, gc, metric, x, b) for x, b in pairs}
                report[f"{corpus}/{g}/{metric}"] = t
                means = " | ".join(f"{k} {v:.3f}" for k, v in t["mean"].items())
                tests = " | ".join(f"{k} {v['cut'] * 100:+.0f}% p={v['p']:.2g}" if v["p"] is not None else f"{k} n/a"
                                   for k, v in t.items() if "_vs_" in k)
                print(f"{corpus:5} {g:8} {metric:4} n={t['n']:3}  {means}\n      {tests}")
    if a.out:
        Path(a.out).write_text(json.dumps(report, indent=1), encoding="utf-8")


if __name__ == "__main__":
    main()
