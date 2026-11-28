"""
MDSC acoustic tone analysis: which tones does each patient produce, and which need repair?

1. Parcellate (tone_parcellate.py) the same shared-prompt clips for all 46 speakers.
2. Train a 4-way tone classifier (tones 1-4) on HEALTHY CONTROL syllables only. Its
   accuracy on held-out control speakers (5-fold by speaker) is the healthy baseline:
   no patient number means anything without it.
3. Label every patient syllable by comparing the tone the text intends (sandhi applied)
   with what the classifier hears:
     intact        heard as the intended tone, probability >= 0.5
     degraded      heard as the intended tone, but weakly (probability < 0.5)
     confused      heard as a different tone (e.g. intended 2, heard 3)
     unmeasurable  too little voicing to read a pitch contour
     unaligned     forced-alignment probability below the controls' 5th percentile
     neutral       tone 5 (neutral) is context-bound and not scored
   The same labels are given to control syllables out-of-fold, so every patient rate has
   a healthy reference.
4. Per patient: tone accuracy, per-tone accuracy, most frequent confusion; group test
   vs controls; Spearman with expert intelligibility; a sandhi-free sensitivity check.

Caveats: "correct" means "matches healthy MDSC speakers", not a human tone judgment; the
aligner is less reliable on severe speech (hence 'unaligned'); intended tones come from
the prompt text, which an app would take from the caption.

usage (from src/):  python analyze_tones_mdsc.py [--per-speaker 40]
"""
from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np
import pandas as pd
import soundfile as sf
from scipy.stats import mannwhitneyu, spearmanr
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.model_selection import GroupKFold

from analyze_features_mdsc import sample_clips
from tone_parcellate import CONTOUR, SHAPE, SR, Aligner, f0_track, parcellate, speaker_median_hz

FEATS = CONTOUR + SHAPE
TONES = [1, 2, 3, 4]
P_INTACT = 0.5


# ------------------------------------------------------------ extraction

def _read(path: str) -> np.ndarray:
    y, sr = sf.read(path, dtype="float32", always_2d=True)
    if sr != SR:
        raise ValueError(f"{path}: {sr} Hz, expected {SR}")
    return y.mean(axis=1)


def extract(clips: pd.DataFrame, cache: Path) -> pd.DataFrame:
    if cache.exists():
        df = pd.read_csv(cache)
        if set(clips["uid"]) <= set(df["uid"]):
            return df[df["uid"].isin(clips["uid"])].reset_index(drop=True)
    aligner = Aligner.load()
    rows = []
    for spk, g in clips.groupby("speaker"):
        audio = {r.uid: _read(r.path) for r in g.itertuples()}
        f0 = {u: f0_track(y) for u, y in audio.items()}
        med = speaker_median_hz([hz for _, hz in f0.values()])
        n0 = len(rows)
        for r in g.itertuples():
            try:
                sylls = parcellate(audio[r.uid], r.text, aligner, f0[r.uid], med)
            except Exception as e:  # alignment can fail on very short or noisy clips: report, go on
                print(f"  skip {r.uid}: {e}", flush=True)
                continue
            for s in sylls or []:
                rows.append({"speaker": spk, "dysarthric": r.dysarthric, "uid": r.uid, **s})
        print(f"  {spk}: {len(rows) - n0} syllables (median F0 {med:.0f} Hz)", flush=True)
    df = pd.DataFrame(rows)
    cache.parent.mkdir(parents=True, exist_ok=True)
    df.to_csv(cache, index=False, encoding="utf-8")
    return df


# ------------------------------------------------------------ classification and labels

def model() -> HistGradientBoostingClassifier:
    return HistGradientBoostingClassifier(max_iter=300, learning_rate=0.08, l2_regularization=1.0,
                                          random_state=0)


def label(df: pd.DataFrame, align_floor: float) -> pd.DataFrame:
    """Out-of-fold for controls, fit-on-all-controls for patients; adds pred, p_int, status."""
    df = df.copy()
    scored = df["measurable"] & df["tone"].isin(TONES) & (df["align_p"] >= align_floor)
    ctl = scored & (df["dysarthric"] == 0)
    proba = np.full((len(df), 4), np.nan)
    X, y, g = df[FEATS].to_numpy(float), df["tone"].to_numpy(), df["speaker"].to_numpy()
    idx_c = np.flatnonzero(ctl)
    for tr, te in GroupKFold(5).split(idx_c, groups=g[idx_c]):
        m = model().fit(X[idx_c[tr]], y[idx_c[tr]])
        proba[idx_c[te]] = m.predict_proba(X[idx_c[te]])
    idx_p = np.flatnonzero(scored & (df["dysarthric"] == 1))
    proba[idx_p] = model().fit(X[idx_c], y[idx_c]).predict_proba(X[idx_p])

    df["pred"] = np.where(scored, np.array(TONES)[np.nan_to_num(proba).argmax(1)], 0)
    df["p_int"] = [proba[i, t - 1] if s else np.nan for i, (t, s) in enumerate(zip(df["tone"], scored))]
    status = np.select(
        [df["tone"] == 5, ~df["measurable"], df["align_p"] < align_floor,
         df["pred"] != df["tone"], df["p_int"] < P_INTACT],
        ["neutral", "unmeasurable", "unaligned", "confused", "degraded"], "intact")
    df["status"] = status
    return df


# ------------------------------------------------------------ reporting

def per_speaker(df: pd.DataFrame) -> pd.DataFrame:
    out = []
    for spk, g in df.groupby("speaker"):
        sc = g[g["status"].isin(["intact", "degraded", "confused"])]
        row = {"speaker": spk, "dysarthric": int(g["dysarthric"].iloc[0]), "syllables": len(g),
               "scored": len(sc), "tone_acc": (sc["pred"] == sc["tone"]).mean(),
               "tone_acc_no_sandhi": (sc[~sc["sandhi"]]["pred"] == sc[~sc["sandhi"]]["tone"]).mean()}
        for st in ("intact", "degraded", "confused", "unmeasurable", "unaligned"):
            row[st] = (g["status"] == st).mean()
        for t in TONES:
            st_ = sc[sc["tone"] == t]
            row[f"acc_T{t}"] = (st_["pred"] == t).mean() if len(st_) else np.nan
        conf = sc[sc["pred"] != sc["tone"]]
        top = conf.groupby(["tone", "pred"]).size().sort_values(ascending=False)
        row["top_confusion"] = (f"T{top.index[0][0]}->T{top.index[0][1]} ({top.iloc[0]})" if len(top) else "-")
        out.append(row)
    return pd.DataFrame(out).set_index("speaker")


def confusion(df: pd.DataFrame, dys: int) -> list[str]:
    sc = df[(df["dysarthric"] == dys) & df["status"].isin(["intact", "degraded", "confused"])]
    m = pd.crosstab(sc["tone"], sc["pred"], normalize="index").reindex(index=TONES, columns=TONES, fill_value=0)
    lines = ["| intended \\ heard | T1 | T2 | T3 | T4 | n |", "|---|---|---|---|---|---|"]
    for t in TONES:
        lines.append(f"| T{t} | " + " | ".join(f"{m.loc[t, p]:.2f}" for p in TONES)
                     + f" | {(sc['tone'] == t).sum()} |")
    return lines


def report(df: pd.DataFrame, spk: pd.DataFrame, align_floor: float) -> str:
    dys, ctl = spk[spk["dysarthric"] == 1], spk[spk["dysarthric"] == 0]
    u, p = mannwhitneyu(dys["tone_acc"], ctl["tone_acc"])
    d = dys.dropna(subset=["intelligibility"])
    rho, prho = spearmanr(d["tone_acc"], d["intelligibility"])
    rate = lambda s, c: f"{s[c].mean():.1%}"
    L = ["# MDSC acoustic tone analysis", "",
         f"{len(df)} syllables from {df['uid'].nunique()} clips, {len(spk)} speakers. Classifier trained on "
         f"control syllables only (tones 1-4); control numbers are out-of-fold (5-fold by speaker). "
         f"Alignment floor (controls' 5th percentile): {align_floor:.3f}.", "",
         "## Groups", "",
         "| | tone accuracy | intact | degraded | confused | unmeasurable | unaligned |",
         "|---|---|---|---|---|---|---|"]
    for name, s in (("controls (healthy baseline)", ctl), ("patients", dys),
                    *((f"patients: {b}", dys[dys["band"] == b]) for b in ("mild", "moderate", "severe"))):
        L.append(f"| {name} ({len(s)}) | {s['tone_acc'].mean():.1%} | " +
                 " | ".join(rate(s, c) for c in ("intact", "degraded", "confused", "unmeasurable", "unaligned")) + " |")
    L += ["", f"Tone accuracy, patients vs controls (per-speaker): Mann-Whitney p = {p:.2g}. "
              f"Within patients vs expert intelligibility: Spearman rho = {rho:+.2f} (p = {prho:.2g}, n = {len(d)}).",
          f"Sandhi check (run-rule syllables dropped): controls {ctl['tone_acc_no_sandhi'].mean():.1%}, "
          f"patients {dys['tone_acc_no_sandhi'].mean():.1%}.", "",
          "Per-tone accuracy: " + ", ".join(
              f"T{t} controls {ctl[f'acc_T{t}'].mean():.0%} / patients {dys[f'acc_T{t}'].mean():.0%}" for t in TONES), "",
          "## Confusions (row = intended tone, share heard as each tone)", "", "Controls:", ""]
    L += confusion(df, 0) + ["", "Patients:", ""] + confusion(df, 1)
    L += ["", "## Per patient (sorted by intelligibility)", "",
          "| patient | band | intelligibility | tone acc | T1 | T2 | T3 | T4 | confused | unmeasurable | unaligned | top confusion |",
          "|---|---|---|---|---|---|---|---|---|---|---|---|"]
    for s, r in dys.sort_values("intelligibility").iterrows():
        L.append(f"| {s} | {r['band']} | {r['intelligibility']:.0f} | {r['tone_acc']:.0%} | " +
                 " | ".join(f"{r[f'acc_T{t}']:.0%}" for t in TONES) +
                 f" | {r['confused']:.0%} | {r['unmeasurable']:.0%} | {r['unaligned']:.0%} | {r['top_confusion']} |")
    return "\n".join(L) + "\n"


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--mdsc", default="../data/mdsc")
    ap.add_argument("--out", default="../runs/tones_mdsc")
    ap.add_argument("--per-speaker", type=int, default=40)
    a = ap.parse_args()

    from eval_mdsc import band, intelligibility
    from real_corpora import load_mdsc
    corpus = load_mdsc(Path(a.mdsc))
    scores = intelligibility(Path(a.mdsc) / "Intelligibility.xlsx")
    out = Path(a.out)
    df = extract(sample_clips(corpus, a.per_speaker), out / "syllables.csv")
    df["measurable"] = df["measurable"].astype(bool)
    df["sandhi"] = df["sandhi"].astype(bool)

    align_floor = float(df.loc[df["dysarthric"] == 0, "align_p"].quantile(0.05))
    df = label(df, align_floor)
    df.to_csv(out / "syllables_labelled.csv", index=False, encoding="utf-8")
    spk = per_speaker(df)
    spk["intelligibility"] = [scores.get(s, np.nan) for s in spk.index]
    spk["band"] = [band(scores.get(s)) if s in scores else "control" for s in spk.index]
    spk.to_csv(out / "speakers.csv", encoding="utf-8")
    text = report(df, spk, align_floor)
    (out / "report.md").write_text(text, encoding="utf-8")
    print(text)


if __name__ == "__main__":
    main()
