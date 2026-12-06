"""
Speaker personalization: does a few minutes of ONE patient's speech help beyond the general model?

For each MDSC patient, start from the cross-validation fold model that never heard them
(runs/cv_mdsc_base/foldN/model), fine-tune it on K of that patient's own clips ("enrollment"),
and transcribe the same 20 held-out clips the CV result was scored on. The CV transcripts in
preds/foldN.jsonl are the baseline, so the comparison is paired, clip for clip.

Enrollment never contains a scored clip, and never a sentence the scored clips say
(text-disjoint, like the CV), so any gain is the model learning the VOICE, not the words.
Smaller K is a prefix of larger K, so the curve is nested.

usage:
  python personalize_full.py --mdsc ../data/mdsc --k 10 40
  python personalize_full.py --summarize
"""
from __future__ import annotations

import argparse
import json
import random
import shutil
from pathlib import Path
from types import SimpleNamespace

import numpy as np

from real_corpora import LOADERS, Corpus, Utt
from real_cv import _row, key
from train_asr import normalize
from train_real_cv import _compare, held_out_clips, score, train_fold, transcribe


def enrollment(utts: list[Utt], eval_ids: set[str], eval_texts: set[str], k: int, seed: int) -> list[Utt]:
    """K of one speaker's clips that are neither scored clips nor say a scored sentence.

    Shuffled once per (speaker, seed), so enrollment(k=10) is the first 10 of enrollment(k=40).
    """
    pool = sorted(u for u in utts if u[0] not in eval_ids and normalize(u[2], "zh") not in eval_texts)
    random.Random(seed).shuffle(pool)
    return pool[:k]


def run_speaker(corpus: Corpus, spk: str, fold: int, k: int, a) -> None:
    sk = key(corpus, spk)
    out = Path(a.out) / "preds" / f"K{k}.jsonl"
    clips = [c for c in held_out_clips([corpus], [sk], a.eval_per_speaker, a.seed) if c["speaker"] == sk]
    done = {json.loads(l)["clip"] for l in out.open(encoding="utf-8")} if out.exists() else set()
    if all(c["clip"] in done for c in clips):
        return
    texts = {normalize(c["ref"], "zh") for c in clips}
    enr = enrollment(corpus.dysarthric[spk], {c["clip"].split(":", 1)[1] for c in clips}, texts, k, a.seed)
    if len(enr) < k:
        print(f"  {sk}: only {len(enr)} enrollment clips for K={k}, skipped")
        return
    rows = [_row(u, corpus, spk, "dysarthric") for u in enr]
    tmp = Path(a.out) / "_tmp"  # one 1 GB checkpoint at a time, overwritten per speaker
    shutil.rmtree(tmp, ignore_errors=True)
    targs = SimpleNamespace(batch_size=a.batch_size, grad_accum=1, lr=a.lr, epochs=a.epochs, max_steps=-1,
                            seed=a.seed, workers=0, optim="adamw_torch", tone_weight=0.0)
    print(f"  {sk} (fold {fold}): K={k} enrollment clips, {a.epochs} epochs")
    train_fold(rows, str(Path(a.cv) / f"fold{fold}" / "model"), tmp, targs)
    transcribe(str(tmp / "model"), clips, out)


def summarize(a) -> None:
    out, cv = Path(a.out), Path(a.cv)
    base = {r["clip"]: r for f in (cv / "preds").glob("fold*.jsonl")
            for l in f.open(encoding="utf-8") for r in [json.loads(l)] if r["corpus"] == "mdsc"}
    report = {}
    for f in sorted((out / "preds").glob("K*.jsonl")):
        pers = {r["clip"]: r for l in f.open(encoding="utf-8") for r in [json.loads(l)]}
        # rescore both sides: stored STER in older preds predates the Traditional-heteronym fix
        rs = [{t: {**r, **score(r["ref"], r["hyp"], "zh")} for t, r in (("cv", base[c]), ("pers", p))}
              for c, p in pers.items() if c in base]
        if not rs:
            continue
        mean = lambda t, m: float(np.mean([r[t][m] for r in rs]))
        report[f.stem] = {"clips": len(rs), "speakers": len({r["cv"]["speaker"] for r in rs}),
                          "cer": {"cv": mean("cv", "cer"), "personalized": mean("pers", "cer")},
                          "ster": {"cv": mean("cv", "ster"), "personalized": mean("pers", "ster")},
                          "cer_vs_cv": _compare(rs, "cv", "pers"), "ster_vs_cv": _compare(rs, "cv", "pers", "ster")}
        r = report[f.stem]
        print(f"{f.stem}: {r['clips']} clips / {r['speakers']} speakers  CER {r['cer']['cv']:.3f} -> "
              f"{r['cer']['personalized']:.3f} ({r['cer_vs_cv']['cut'] * -100:+.0f}%, p={r['cer_vs_cv']['p']})  "
              f"STER {r['ster']['cv']:.4f} -> {r['ster']['personalized']:.4f}  speakers better/worse "
              f"{r['cer_vs_cv']['speakers_better']}/{r['cer_vs_cv']['speakers_worse']}")
    (out / "summary.json").write_text(json.dumps(report, indent=1), encoding="utf-8")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--mdsc", default="../data/mdsc")
    ap.add_argument("--cv", default="../runs/cv_mdsc_base", help="CV run whose fold models and preds are the baseline")
    ap.add_argument("--out", default="../runs/personalize_full")
    ap.add_argument("--k", type=int, nargs="+", default=[10, 40])
    ap.add_argument("--speakers", nargs="*", default=None, help="MDSC speaker ids, e.g. DF0004; default all")
    ap.add_argument("--eval-per-speaker", type=int, default=20)  # must match the CV run
    ap.add_argument("--seed", type=int, default=0)  # must match the CV run (same scored clips)
    ap.add_argument("--epochs", type=float, default=5.0)
    ap.add_argument("--batch-size", type=int, default=4)
    ap.add_argument("--lr", type=float, default=1e-5)
    ap.add_argument("--summarize", action="store_true")
    a = ap.parse_args()
    if a.summarize:
        summarize(a)
        return
    corpus = LOADERS["mdsc"](Path(a.mdsc))
    folds = json.loads((Path(a.cv) / "folds.json").read_text(encoding="utf-8"))
    fold_of = {s: i for i, f in enumerate(folds) for s in f}
    for k in sorted(a.k):
        print(f"== K={k}")
        for spk in sorted(corpus.dysarthric):
            if a.speakers and spk not in a.speakers:
                continue
            if key(corpus, spk) in fold_of:
                run_speaker(corpus, spk, fold_of[key(corpus, spk)], k, a)
    shutil.rmtree(Path(a.out) / "_tmp", ignore_errors=True)
    summarize(a)


if __name__ == "__main__":
    main()
