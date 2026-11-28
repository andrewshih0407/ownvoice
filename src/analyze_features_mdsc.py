"""
MDSC: extract voice_features for every speaker, classify dysarthric vs control, and
describe how dysarthric speech differs, feature by feature.

Design choices that keep the numbers honest:
  * Only prompts that BOTH groups read, so the classifier cannot learn sentence content.
  * The same number of clips per speaker (seeded draw), so no speaker dominates.
  * Leave-one-SPEAKER-out cross-validation: the speaker being scored was never seen in
    training. The speaker is the unit (46 of them), so the speaker-level AUC is the
    headline; the clip-level AUC is shown but overstates the evidence.
  * Group differences are tested on per-speaker means (Mann-Whitney U, Benjamini-Hochberg).
  * Severity: within the 21 dysarthric speakers, Spearman of each feature with the
    corpus' expert intelligibility score. This is the cross-sectional stand-in for
    progression tracking: MDSC has one session per speaker, so no real trajectory.

MDSC is CC BY-NC 4.0 (research only). Outputs stay under runs/ (git-ignored).

usage (from src/):
  python analyze_features_mdsc.py                    # extract (cached) + analyse
  python analyze_features_mdsc.py --per-speaker 40   # faster
"""
from __future__ import annotations

import argparse
import random
from collections import Counter
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
import pandas as pd
from scipy.stats import mannwhitneyu, spearmanr
from sklearn.ensemble import RandomForestClassifier
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import roc_auc_score
from sklearn.model_selection import LeaveOneGroupOut
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from voice_features import FEATURES, GROUPS, extract

SEED = 0


# ------------------------------------------------------------ data

def sample_clips(corpus, per_speaker: int) -> pd.DataFrame:
    dys_texts = Counter(u[2] for v in corpus.dysarthric.values() for u in v)
    ctl_texts = Counter(u[2] for v in corpus.control.values() for u in v)
    shared = set(dys_texts) & set(ctl_texts)
    rows = []
    for label, group in ((1, corpus.dysarthric), (0, corpus.control)):
        for spk, utts in group.items():
            pool = sorted(u for u in utts if u[2] in shared)
            random.Random(f"feat:{spk}:{SEED}").shuffle(pool)
            for uid, path, text in pool[:per_speaker]:
                rows.append({"speaker": spk, "dysarthric": label, "uid": uid, "path": str(path), "text": text})
    return pd.DataFrame(rows)


def _extract_row(args: tuple[str, str]) -> dict[str, float] | None:
    try:
        return extract(*args)
    except Exception as e:  # unreadable audio: report it, keep going
        print(f"  skip {args[0]}: {e}", flush=True)
        return None


def extract_all(clips: pd.DataFrame, cache: Path, workers: int) -> pd.DataFrame:
    if cache.exists():
        df = pd.read_csv(cache)
        if set(df["uid"]) >= set(clips["uid"]):
            return df[df["uid"].isin(clips["uid"])].reset_index(drop=True)
    print(f"extracting {len(clips)} clips with {workers} workers ...", flush=True)
    with ProcessPoolExecutor(workers) as ex:
        feats = list(ex.map(_extract_row, zip(clips["path"], clips["text"]), chunksize=16))
    ok = [f is not None for f in feats]
    df = pd.concat([clips[ok].reset_index(drop=True),
                    pd.DataFrame([f for f in feats if f is not None])], axis=1)
    cache.parent.mkdir(parents=True, exist_ok=True)
    df.drop(columns=["path"]).to_csv(cache, index=False, encoding="utf-8")
    return df


# ------------------------------------------------------------ classifier

def models() -> dict:
    imp = lambda: SimpleImputer(strategy="median")
    return {
        "logistic": lambda: make_pipeline(imp(), StandardScaler(), LogisticRegression(C=0.5, max_iter=2000)),
        "forest": lambda: make_pipeline(imp(), RandomForestClassifier(
            n_estimators=400, min_samples_leaf=5, random_state=SEED, n_jobs=-1)),
    }


def loso(df: pd.DataFrame, cols: list[str], make) -> tuple[np.ndarray, pd.Series]:
    """Held-out probability for every clip, leave-one-speaker-out."""
    X, y, g = df[cols].to_numpy(float), df["dysarthric"].to_numpy(), df["speaker"].to_numpy()
    prob = np.zeros(len(df))
    for tr, te in LeaveOneGroupOut().split(X, y, g):
        prob[te] = make().fit(X[tr], y[tr]).predict_proba(X[te])[:, 1]
    spk_prob = pd.Series(prob).groupby(df["speaker"]).mean()
    return prob, spk_prob


def classify(df: pd.DataFrame, spk: pd.DataFrame) -> list[str]:
    out = ["## Dysarthric vs control classifier (leave-one-speaker-out)", "",
           "| features | model | clip AUC | speaker AUC | speaker accuracy | missed patients | false alarms |",
           "|---|---|---|---|---|---|---|"]
    sets = {"all 22": FEATURES, "all but f0_median (sex)": [f for f in FEATURES if f != "f0_median_st"],
            **{f"only {k}": v for k, v in GROUPS.items()}}
    best = None
    for name, cols in sets.items():
        for mname, make in models().items():
            if name.startswith("only") and mname == "forest":
                continue
            prob, sp = loso(df, cols, make)
            truth = spk.loc[sp.index, "dysarthric"]
            pred = (sp >= 0.5).astype(int)
            miss = ", ".join(sp.index[(truth == 1) & (pred == 0)]) or "-"
            fa = ", ".join(sp.index[(truth == 0) & (pred == 1)]) or "-"
            out.append(f"| {name} | {mname} | {roc_auc_score(df['dysarthric'], prob):.3f} | "
                       f"{roc_auc_score(truth, sp):.3f} | {(pred == truth).mean():.3f} | {miss} | {fa} |")
            if name == "all 22" and mname == "logistic":
                best = sp
    dys = spk[spk["dysarthric"] == 1].dropna(subset=["intelligibility"])
    rho, p = spearmanr(best.loc[dys.index], dys["intelligibility"])
    out += ["", f"Held-out dysarthria probability (logistic, all 22) vs expert intelligibility, "
                f"21 patients: Spearman rho = {rho:.2f} (p = {p:.2g}). Negative = the classifier is "
                f"more sure for less intelligible patients, i.e. it tracks severity, not just presence.", ""]
    return out


# ------------------------------------------------------------ feature analysis

def bh(p: np.ndarray) -> np.ndarray:
    n = len(p)
    order = np.argsort(p)
    q = np.empty(n)
    q[order] = np.minimum.accumulate((p[order] * n / np.arange(1, n + 1))[::-1])[::-1]
    return np.minimum(q, 1)


def describe(spk: pd.DataFrame) -> list[str]:
    dys, ctl = spk[spk["dysarthric"] == 1], spk[spk["dysarthric"] == 0]
    rows = []
    for f in FEATURES:
        a, b = dys[f].dropna(), ctl[f].dropna()
        u, p = mannwhitneyu(a, b, alternative="two-sided")
        r = 2 * u / (len(a) * len(b)) - 1          # rank-biserial: +1 = every patient above every control
        d = dys.dropna(subset=[f, "intelligibility"])
        rho, ps = spearmanr(d[f], d["intelligibility"])
        bands = {bd: dys.loc[dys["band"] == bd, f].mean() for bd in ("mild", "moderate", "severe")}
        rows.append({"feature": f, "group": next(k for k, v in GROUPS.items() if f in v),
                     "control": b.mean(), **bands, "r": r, "p": p, "rho": rho, "p_rho": ps})
    t = pd.DataFrame(rows)
    t["q"], t["q_rho"] = bh(t["p"].to_numpy()), bh(t["p_rho"].to_numpy())
    t = t.reindex(t["r"].abs().sort_values(ascending=False).index)
    out = ["## How dysarthric speech differs (per-speaker means, 21 patients vs 25 controls)", "",
           "r = rank-biserial effect (+ = higher in patients, -1..1). q = BH-corrected p. "
           "rho = Spearman with intelligibility inside the patients (- = rises as speech gets worse).", "",
           "| feature | subsystem | control | mild | moderate | severe | r | q | rho vs intelligibility | q |",
           "|---|---|---|---|---|---|---|---|---|---|"]
    fmt = lambda x: f"{x:.3g}"
    for _, x in t.iterrows():
        star = lambda q: " *" if q < 0.05 else ""
        out.append(f"| {x.feature} | {x.group} | {fmt(x.control)} | {fmt(x.mild)} | {fmt(x.moderate)} | "
                   f"{fmt(x.severe)} | {x.r:+.2f} | {x.q:.2g}{star(x.q)} | {x.rho:+.2f} | {x.q_rho:.2g}{star(x.q_rho)} |")
    return out + [""]


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--mdsc", default="../data/mdsc")
    ap.add_argument("--out", default="../runs/features_mdsc")
    ap.add_argument("--per-speaker", type=int, default=80)
    ap.add_argument("--workers", type=int, default=8)
    a = ap.parse_args()

    from eval_mdsc import band, intelligibility
    from real_corpora import load_mdsc
    corpus = load_mdsc(Path(a.mdsc))
    scores = intelligibility(Path(a.mdsc) / "Intelligibility.xlsx")
    out = Path(a.out)
    df = extract_all(sample_clips(corpus, a.per_speaker), out / "features.csv", a.workers)

    spk = df.groupby("speaker")[FEATURES + ["dysarthric"]].mean()
    spk["intelligibility"] = [scores.get(s, np.nan) for s in spk.index]
    spk["band"] = [band(scores.get(s)) if s in scores else "control" for s in spk.index]
    spk.to_csv(out / "speaker_means.csv", encoding="utf-8")

    nan_rate = df[FEATURES].isna().mean()
    lines = [f"# MDSC voice-feature analysis", "",
             f"{len(df)} clips, {df['speaker'].nunique()} speakers "
             f"({int(spk['dysarthric'].sum())} dysarthric, {int((1 - spk['dysarthric']).sum())} control), "
             f"{a.per_speaker} shared-prompt clips per speaker, seed {SEED}.",
             "Unmeasurable values (imputed with the training median): "
             + (", ".join(f"{k} {v:.1%}" for k, v in nan_rate[nan_rate > 0].items()) or "none"), ""]
    lines += classify(df, spk) + describe(spk)
    report = "\n".join(lines)
    (out / "report.md").write_text(report, encoding="utf-8")
    print(report)


if __name__ == "__main__":
    main()
