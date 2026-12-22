"""
Longer-speech evaluation: does OwnVoice still help on sentences, not just short commands?

Every clip is scored with the cross-validation fold model that never heard its speaker
(runs/cv_mdsc_base/foldN/model, the run behind the site's numbers) and with stock
openai/whisper-small. Speaker-held-out by construction; this script also asserts it
against each fold's train_rows.jsonl.

Text is NOT held out: TORGO and MDSC speakers read shared prompt lists, so a fold model
may have heard a sentence from another speaker. Each clip carries `text_seen` (its
normalised transcript is in the fold's training rows) and the report splits on it.

Reported per corpus subset and system, each with a 95% speaker-cluster bootstrap CI:
  cer            mean per-clip character error rate
  wer            mean per-clip word error rate (English)
  ins_per_100    inserted units (words for English, characters for Chinese) per 100 reference units
  invented_clips share of clips with an invented phrase: a run of >= INVENTED_RUN inserted units
  loop_clips     share of clips whose output repeats an n-gram (n <= 4) >= LOOP_REPEATS times
                 back to back when the reference does not
Paired: cv minus stock, same clips, same bootstrap.

Subsets (built from local data only; no spontaneous speech exists locally):
  torgo-sentences  TORGO read sentences, >= 5 words (8 dysarthric speakers)
  mdsc-long        MDSC's longest commands, >= 12 characters, up to 20 per speaker

usage (from src/, Python with torch + transformers):
  python eval_long.py                    # transcribe (resumable) and summarise
  python eval_long.py --summarize        # report only
"""
from __future__ import annotations

import argparse
import json
import random
from pathlib import Path

import numpy as np

INVENTED_RUN = 3     # consecutive inserted units that count as an invented phrase
LOOP_REPEATS = 3     # back-to-back repeats that count as a repetition loop
LOOP_MAX_N = 4
BOOT = 2000
TORGO_MIN_WORDS, MDSC_MIN_CHARS, MDSC_PER_SPEAKER = 5, 12, 20


# ------------------------------------------------------------ metrics (model-free, tested)

def units(text: str, lang: str) -> list[str]:
    """Scoring units of an already-normalised transcript: characters for Chinese, words otherwise."""
    return [c for c in text if not c.isspace()] if lang == "zh" else text.split()


def has_loop(u: list[str], repeats: int = LOOP_REPEATS, max_n: int = LOOP_MAX_N) -> bool:
    """True when some n-gram (n <= max_n) occurs `repeats` times back to back."""
    for n in range(1, max_n + 1):
        for i in range(len(u) - n * repeats + 1):
            gram = u[i:i + n]
            if all(u[i + k * n:i + (k + 1) * n] == gram for k in range(1, repeats)):
                return True
    return False


def clip_metrics(ref: str, hyp: str, lang: str) -> dict:
    """Error counts of one clip. ref and hyp must already be normalised with the scoring normaliser."""
    import jiwer
    r, h = units(ref, lang), units(hyp, lang)
    if not r:
        return {"ref_units": 0, "ins": len(h), "invented": len(h) >= INVENTED_RUN, "loop": has_loop(h)}
    if not h:
        return {"ref_units": len(r), "ins": 0, "invented": False, "loop": False}
    o = jiwer.process_words(" ".join(r), " ".join(h))
    runs = [c.hyp_end_idx - c.hyp_start_idx for c in o.alignments[0] if c.type == "insert"]
    return {"ref_units": len(r), "ins": o.insertions, "invented": max(runs, default=0) >= INVENTED_RUN,
            "loop": has_loop(h) and not has_loop(r)}


def cluster_boot(by_spk: dict[str, list], stat, reps: int = BOOT, seed: int = 0) -> tuple[float, float, float]:
    """Point estimate and 95% CI of stat(values), resampling speakers with replacement (clips stay together)."""
    spks = sorted(by_spk)
    point = stat([v for s in spks for v in by_spk[s]])
    rng = np.random.default_rng(seed)
    draws = [stat([v for i in rng.integers(0, len(spks), len(spks)) for v in by_spk[spks[i]]]) for _ in range(reps)]
    lo, hi = np.percentile(draws, [2.5, 97.5])
    return float(point), float(lo), float(hi)


# ------------------------------------------------------------ data

def fold_of(cv: Path) -> dict[str, int]:
    folds = json.loads((cv / "folds.json").read_text(encoding="utf-8"))
    return {s: i for i, f in enumerate(folds) for s in f}


def fold_training(cv: Path, i: int) -> tuple[set[str], set[tuple[str, str]]]:
    """Speakers and (language, normalised text) pairs in fold i's training rows."""
    from train_asr import normalize
    spk, texts = set(), set()
    for line in (cv / f"fold{i}" / "train_rows.jsonl").open(encoding="utf-8"):
        r = json.loads(line)
        spk.add(r["speaker"])
        texts.add((r["language"], normalize(r["text"], r["language"])))
    return spk, texts


def build_clips(a) -> list[dict]:
    from real_corpora import load_mdsc, load_torgo
    from real_cv import key
    from train_asr import normalize
    fo = fold_of(Path(a.cv))
    train = {i: fold_training(Path(a.cv), i) for i in set(fo.values())}
    clips = []

    def add(subset, corpus, spk, utts):
        sk = key(corpus, spk)
        spks, texts = train[fo[sk]]
        assert sk not in spks, f"{sk} is in its own fold's training rows"
        for uid, wav, text in utts:
            clips.append({"clip": f"{corpus.name}:{uid}", "subset": subset, "corpus": corpus.name, "speaker": sk,
                          "fold": fo[sk], "language": corpus.language, "audio_path": str(wav), "ref": text,
                          "text_seen": (corpus.language, normalize(text, corpus.language)) in texts})

    if a.torgo:
        t = load_torgo(Path(a.torgo))
        for spk, utts in sorted(t.dysarthric.items()):
            add("torgo-sentences", t, spk, [u for u in utts if len(u[2].split()) >= TORGO_MIN_WORDS])
    if a.mdsc:
        m = load_mdsc(Path(a.mdsc))
        for spk, utts in sorted(m.dysarthric.items()):
            long = sorted(u for u in utts if len(normalize(u[2], "zh")) >= MDSC_MIN_CHARS)
            add("mdsc-long", m, spk, random.Random(f"long:{spk}").sample(long, min(MDSC_PER_SPEAKER, len(long))))
    return clips


# ------------------------------------------------------------ report

def summarize(out: Path) -> dict:
    from train_asr import normalize
    preds: dict[str, dict] = {}
    for f in (out / "preds").glob("*.jsonl"):
        sysname = "cv" if f.stem.startswith("fold") else f.stem
        for line in f.open(encoding="utf-8"):
            r = json.loads(line)
            preds.setdefault(r["clip"], {})[sysname] = r
    rows = [v for v in preds.values() if {"stock", "cv"} <= v.keys()]
    for v in rows:
        for r in v.values():
            lang = r["language"]
            r |= clip_metrics(normalize(r["ref"], lang), normalize(r["hyp"], lang), lang)
    mean = lambda xs: float(np.mean(xs)) if xs else float("nan")
    ins_rate = lambda pairs: sum(p[0] for p in pairs) / max(1, sum(p[1] for p in pairs))
    report = {}
    for subset in sorted({v["cv"]["subset"] for v in rows}):
        for seen in ("all", "unseen-text", "seen-text"):
            rs = [v for v in rows if v["cv"]["subset"] == subset
                  and (seen == "all" or v["cv"]["text_seen"] == (seen == "seen-text"))]
            if not rs:
                continue
            spks = sorted({v["cv"]["speaker"] for v in rs})
            by = lambda f: {s: [f(v) for v in rs if v["cv"]["speaker"] == s] for s in spks}
            entry = {"clips": len(rs), "speakers": len(spks)}
            for sysname in ("stock", "cv"):
                g = lambda m: by(lambda v: v[sysname][m])
                entry[sysname] = {
                    "cer": cluster_boot(g("cer"), mean),
                    "ins_per_unit": cluster_boot(by(lambda v: (v[sysname]["ins"], v[sysname]["ref_units"])), ins_rate),
                    "invented_clips": cluster_boot(g("invented"), mean),
                    "loop_clips": cluster_boot(g("loop"), mean),
                    "invented_n": int(sum(v[sysname]["invented"] for v in rs)),
                    "loop_n": int(sum(v[sysname]["loop"] for v in rs))}
                if rs[0]["cv"]["language"] == "en":
                    entry[sysname]["wer"] = cluster_boot(g("wer"), mean)
            entry["cer_cv_minus_stock"] = cluster_boot(by(lambda v: v["cv"]["cer"] - v["stock"]["cer"]), mean)
            report[f"{subset}/{seen}"] = entry
    (out / "summary.json").write_text(json.dumps(report, indent=1), encoding="utf-8")
    write_markdown(report, out / "summary.md")
    print((out / "summary.md").read_text(encoding="utf-8"))
    return report


def write_markdown(report: dict, path: Path) -> None:
    ci = lambda t: f"{t[0] * 100:.1f} [{t[1] * 100:.1f}, {t[2] * 100:.1f}]"
    lines = ["# Longer-speech evaluation (speaker-held-out)", "",
             "Generated by `src/eval_long.py`. Values: point estimate [95% speaker-cluster bootstrap CI], in %.",
             "`OwnVoice` = the cross-validation fold model that never heard the speaker (runs/cv_mdsc_base);",
             "`stock` = openai/whisper-small. Decoding as in the app (no_repeat_ngram_size=4, repetition_penalty=1.15).",
             "Inserted = extra words (English) or characters (Chinese) per 100 reference units.", "",
             "| subset | text | clips | spk | stock CER | OwnVoice CER | OwnVoice - stock | stock inserted | OwnVoice inserted "
             "| invented-phrase clips (stock / OwnVoice) | loop clips (stock / OwnVoice) |",
             "|---|---|---|---|---|---|---|---|---|---|---|"]
    for name, e in report.items():
        subset, seen = name.split("/")
        s, c = e["stock"], e["cv"]
        lines.append(f"| {subset} | {seen} | {e['clips']} | {e['speakers']} | {ci(s['cer'])} | {ci(c['cer'])} | "
                     f"{ci(e['cer_cv_minus_stock'])} | {ci(s['ins_per_unit'])} | {ci(c['ins_per_unit'])} | "
                     f"{s['invented_n']} / {c['invented_n']} | {s['loop_n']} / {c['loop_n']} |")
    wer = [(n, e) for n, e in report.items() if "wer" in e["cv"]]
    if wer:
        lines += ["", "English WER:", ""] + [f"- {n}: stock {ci(e['stock']['wer'])}, OwnVoice {ci(e['cv']['wer'])}"
                                             for n, e in wer]
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--torgo", default="../data/torgo")
    ap.add_argument("--mdsc", default="../data/mdsc")
    ap.add_argument("--cv", default="../runs/cv_mdsc_base", help="CV run: folds.json, fold*/model, fold*/train_rows.jsonl")
    ap.add_argument("--base", default="openai/whisper-small")
    ap.add_argument("--out", default="../runs/eval_long")
    ap.add_argument("--summarize", action="store_true")
    a = ap.parse_args()
    out = Path(a.out)
    if not a.summarize:
        from train_real_cv import transcribe
        clips = build_clips(a)
        out.mkdir(parents=True, exist_ok=True)
        print(f"{len(clips)} clips: " + ", ".join(f"{s} {sum(c['subset'] == s for c in clips)}"
                                                 for s in sorted({c['subset'] for c in clips})), flush=True)
        transcribe(a.base, clips, out / "preds" / "stock.jsonl")
        for i in sorted({c["fold"] for c in clips}):
            transcribe(str(Path(a.cv) / f"fold{i}" / "model"), [c for c in clips if c["fold"] == i],
                       out / "preds" / f"fold{i}.jsonl")
    summarize(out)


if __name__ == "__main__":
    main()
