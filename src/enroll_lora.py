"""
Per-patient enrollment: N recordings of one speaker -> a LoRA adapter on top of the shared model,
with an automatic fallback to the shared model when the adapter does not help.

Pipeline (enroll()), two fallback rules:
  holdout   (default) hold back max(MIN_VAL, VAL_FRAC * N) recordings, train LoRA on the rest
            (personalize.train_adapter: r=32 on q/k/v/out_proj, encoder and decoder), keep the adapter only if
            its CER on the held-back clips is strictly lower than the shared model's.
  crossfit  split the N recordings into CROSSFIT_FOLDS parts; for each part train on the others and transcribe
            that part, so every recording is judged once (N judged clips instead of ~20% of N). Keep the adapter
            only if the pooled cross-fitted CER is strictly lower; the saved adapter is then trained on all N.
            Costs CROSSFIT_FOLDS + 1 trainings.
  Without the adapter, enrollment.json says use_adapter=false and load_personal() returns the shared model.
  The adapter and enrollment.json are written to a local folder. Nothing leaves the machine.

Modes:
  enroll   one speaker's recordings from a manifest (JSONL: {"audio_path": ..., "text": ...})
           python enroll_lora.py enroll --base ../runs/final_small/final/model \
               --manifest my_clips.jsonl --language zh --out ../runs/adapters/patient01 [--fallback crossfit]
  curve    the study: every dysarthric speaker of --corpus, N in --ns, base = the CV fold model that never
           heard them (runs/cv_mdsc_base), test = the published 20 held-out clips per speaker (real_cv.eval_sample,
           seed 0); for TORGO also up to TORGO_SENTENCES of the speaker's sentences (>= 5 words), flagged.
           Enrollment never contains a test clip or says a test text; draws are nested (N=10 inside N=20...).
           python enroll_lora.py curve                                       # MDSC, holdout (2026-12-22 study)
           python enroll_lora.py curve --corpus torgo --out ../runs/enroll_lora_torgo
           python enroll_lora.py curve --fallback crossfit --tune-lrs 2e-4 5e-4 --ns 10 20 50 \
               --out ../runs/enroll_lora_crossfit
           python enroll_lora.py curve --summarize --out DIR
  --tune-lrs: the 3 tuning patients (personalize.tuning_patients, one per severity band, Random(2026)) are run
  at the smallest two N with each lr; the lr with the lowest mean CER-with-fallback is used for everyone, and
  the report excludes the tuning patients (they shaped the choice).

Settings fixed before any result was seen (2026-12-22): holdout study lr 5e-4 (not tuned), 10 epochs,
20..250 steps, batch 8, rank 32, greedy decode, seed 0. Crossfit study (planned 2026-12-22, after the holdout
results showed N=10 hurts): lr chosen from {2e-4, 5e-4} on the tuning patients as above, N 10/20/50, headline on
the other 18 patients vs the holdout rule on the same patients. Patient audio and adapters stay under runs/
(gitignored); only aggregates are reported.
"""
from __future__ import annotations

import argparse
import json
import random
import time
from pathlib import Path
from types import SimpleNamespace

import numpy as np

MIN_VAL, VAL_FRAC = 2, 0.2
CROSSFIT_FOLDS = 3
TRAIN = SimpleNamespace(rank=32, batch_size=8, epochs=10, min_steps=20, step_cap=250, max_steps=0)
LR = 5e-4
TEST_PER_SPEAKER, TEST_SEED = 20, 0
TORGO_SENTENCES, SENTENCE_WORDS = 30, 5


# ------------------------------------------------------------ decisions and splits (model-free, tested)

def split_val(items: list, seed: int = 0) -> tuple[list, list]:
    """(train, val): a seeded shuffle, the last max(MIN_VAL, VAL_FRAC * N) items held out for validation."""
    order = list(items)
    random.Random(f"val:{seed}").shuffle(order)
    n_val = max(MIN_VAL, round(VAL_FRAC * len(order)))
    if len(order) - n_val < 1:
        raise ValueError(f"need at least {MIN_VAL + 1} recordings to enroll, got {len(order)}")
    return order[:-n_val], order[-n_val:]


def crossfit_parts(items: list, seed: int = 0, k: int = CROSSFIT_FOLDS) -> list[list]:
    """k disjoint parts covering every item once, from a seeded shuffle."""
    if len(items) < k:
        raise ValueError(f"need at least {k} recordings for cross-fitting, got {len(items)}")
    order = list(items)
    random.Random(f"crossfit:{seed}").shuffle(order)
    return [order[i::k] for i in range(k)]


def keep_adapter(val_cer_base: float, val_cer_adapter: float) -> bool:
    """Fallback rule: keep the adapter only when it is strictly better on the speaker's held-back clips."""
    return val_cer_adapter < val_cer_base


def enrollment_pool(utts: list, test: list, language: str) -> list:
    """A speaker's clips that are not test clips and do not say a test text (same rule as personalize.py)."""
    from train_asr import normalize
    ids, texts = {u[0] for u in test}, {normalize(u[2], language) for u in test}
    return [u for u in utts if u[0] not in ids and normalize(u[2], language) not in texts]


def test_clips(corpus, spk: str, published: list) -> list[tuple]:
    """(utt, is_sentence): the published clips, plus for TORGO up to TORGO_SENTENCES more of the speaker's sentences."""
    out = [(u, len(u[2].split()) >= SENTENCE_WORDS and corpus.language == "en") for u in published]
    if corpus.name == "torgo":
        ids = {u[0] for u in published}
        more = sorted(u for u in corpus.dysarthric[spk] if u[0] not in ids and len(u[2].split()) >= SENTENCE_WORDS)
        out += [(u, True) for u in random.Random(f"sent:{spk}").sample(more, min(TORGO_SENTENCES, len(more)))]
    return out


# ------------------------------------------------------------ model

def load_base(path: str, device: str):
    from transformers import WhisperForConditionalGeneration, WhisperProcessor
    processor = WhisperProcessor.from_pretrained(path)
    model = WhisperForConditionalGeneration.from_pretrained(path)
    model.config.forced_decoder_ids = None
    model.generation_config.forced_decoder_ids = None
    return model.to(device).eval(), processor


def features(processor, paths: list[str]) -> list[np.ndarray]:
    from train_real_cv import SR, load_audio
    return [processor.feature_extractor(load_audio(p), sampling_rate=SR).input_features[0] for p in paths]


def clip_cers(refs: list[str], hyps: list[str], lang: str) -> list[float]:
    from train_real_cv import score
    return [score(r, h, lang)["cer"] for r, h in zip(refs, hyps)]


def mean_cer(refs: list[str], hyps: list[str], lang: str) -> float:
    return float(np.mean(clip_cers(refs, hyps, lang)))


def enroll(base, processor, clips: list[dict], out: Path, language: str, device: str, base_path: str,
           lr: float = LR, seed: int = 0, fallback: str = "holdout"):
    """Train, validate and save one speaker's adapter. clips: [{"audio_path", "text"}]. Returns (info, merged model)."""
    from personalize import train_adapter, transcribe
    t0 = time.time()
    out.mkdir(parents=True, exist_ok=True)
    rows = lambda cs: [{"audio_path": c["audio_path"], "text": c["text"], "language": language} for c in cs]
    decode = lambda m, cs: transcribe(m, processor, features(processor, [c["audio_path"] for c in cs]), device,
                                      language=language)
    if fallback == "holdout":
        train, judged = split_val(clips, seed)
        merged, steps, loss = train_adapter(base, processor, rows(train), lr, seed, TRAIN, device, save_to=out)
        hyp_adapter = decode(merged, judged)
    elif fallback == "crossfit":
        parts = crossfit_parts(clips, seed)
        judged, hyp_adapter = [], []
        for i, part in enumerate(parts):
            rest = [c for j, p in enumerate(parts) if j != i for c in p]
            m, _, _ = train_adapter(base, processor, rows(rest), lr, seed, TRAIN, device)
            judged += part
            hyp_adapter += decode(m, part)
            del m
        train = clips
        merged, steps, loss = train_adapter(base, processor, rows(clips), lr, seed, TRAIN, device, save_to=out)
    else:
        raise ValueError(f"unknown fallback {fallback!r}")
    refs = [c["text"] for c in judged]
    cb, ca = mean_cer(refs, decode(base, judged), language), mean_cer(refs, hyp_adapter, language)
    info = {"base": str(Path(base_path).resolve()) if Path(base_path).exists() else base_path, "language": language,
            "fallback": fallback, "n_enroll": len(clips), "n_train": len(train), "n_val": len(judged),
            "val_cer_base": cb, "val_cer_adapter": ca, "use_adapter": keep_adapter(cb, ca),
            "lr": lr, "rank": TRAIN.rank, "steps": steps, "final_loss": loss, "seconds": round(time.time() - t0, 1),
            "created": time.strftime("%Y-%m-%d %H:%M:%S")}
    (out / "enrollment.json").write_text(json.dumps(info, indent=1), encoding="utf-8")
    return info, merged


def load_personal(adapter_dir: str, device: str = "cpu"):
    """The model to serve one enrolled speaker: base + adapter, or the base alone when enrollment fell back."""
    info = json.loads((Path(adapter_dir) / "enrollment.json").read_text(encoding="utf-8"))
    model, processor = load_base(info["base"], device)
    if info["use_adapter"]:
        from peft import PeftModel
        model = PeftModel.from_pretrained(model, adapter_dir).merge_and_unload().eval()
    return model, processor, info


# ------------------------------------------------------------ the N curve

def fold_bases(cv: Path, corpus_name: str) -> dict[str, str]:
    """speaker -> the fold model that never heard them."""
    folds = json.loads((cv / "folds.json").read_text(encoding="utf-8"))
    return {k.split(":", 1)[1]: str(cv / f"fold{i}" / "model")
            for i, fold in enumerate(folds) for k in fold if k.startswith(f"{corpus_name}:")}


def run_curve(a, patients: list[str], lr: float, out: Path) -> None:
    import torch
    from personalize import draw, transcribe
    from real_corpora import LOADERS
    from real_cv import eval_sample
    from train_real_cv import score
    device = "cuda" if torch.cuda.is_available() else "cpu"
    corpus = LOADERS[a.corpus](Path(a.data or f"../data/{a.corpus}"))
    lang = corpus.language
    published = eval_sample(corpus, TEST_PER_SPEAKER, TEST_SEED)
    bases = fold_bases(Path(a.cv), corpus.name)
    out.mkdir(parents=True, exist_ok=True)
    runs_f, preds_f = out / "runs.jsonl", out / "preds.jsonl"
    done = {(r["patient"], r["n"]) for r in map(json.loads, runs_f.open(encoding="utf-8"))} if runs_f.exists() else set()
    loaded = None
    for spk in patients:
        todo = [n for n in a.ns if (spk, n) not in done]
        if not todo:
            continue
        if loaded != bases[spk]:
            base, processor = load_base(bases[spk], device)
            loaded = bases[spk]
        test = test_clips(corpus, spk, published[spk])
        tf, refs = features(processor, [str(u[1]) for u, _ in test]), [u[2] for u, _ in test]
        base_hyps = transcribe(base, processor, tf, device, language=lang)
        pool = enrollment_pool(corpus.dysarthric[spk], [u for u, _ in test], lang)
        for n in todo:
            if n > len(pool):
                print(f"  {spk}: only {len(pool)} enrollment clips, skipping N={n}", flush=True)
                continue
            clips = [{"audio_path": str(u[1]), "text": u[2]} for u in draw(pool, n, spk, a.seed)]
            info, merged = enroll(base, processor, clips, out / "_adapter", lang, device, bases[spk], lr=lr,
                                  seed=a.seed, fallback=a.fallback)
            hyps = transcribe(merged, processor, tf, device, language=lang)
            del merged
            torch.cuda.empty_cache()
            with preds_f.open("a", encoding="utf-8") as fh:
                for (u, sent), hb, ha in zip(test, base_hyps, hyps):
                    fh.write(json.dumps({"patient": spk, "n": n, "clip": u[0], "sentence": sent, "ref": u[2],
                                         "hyp_base": hb, "hyp_adapter": ha, "cer_base": score(u[2], hb, lang)["cer"],
                                         "cer_adapter": score(u[2], ha, lang)["cer"]}, ensure_ascii=False) + "\n")
            pub = [i for i, (u, _) in enumerate(test) if i < len(published[spk])]
            pick = lambda xs, idx: [xs[i] for i in idx]
            rec = {"patient": spk, "band": corpus.severity.get(spk, "unknown"), "n": n, **info,
                   "test_cer_base": mean_cer(pick(refs, pub), pick(base_hyps, pub), lang),
                   "test_cer_adapter": mean_cer(pick(refs, pub), pick(hyps, pub), lang)}
            sent = [i for i, (_, s) in enumerate(test) if s]
            if sent:
                rec |= {"sent_cer_base": mean_cer(pick(refs, sent), pick(base_hyps, sent), lang),
                        "sent_cer_adapter": mean_cer(pick(refs, sent), pick(hyps, sent), lang), "n_sent": len(sent)}
            with runs_f.open("a", encoding="utf-8") as fh:
                fh.write(json.dumps(rec) + "\n")
            print(f"  {spk} N={n}: test CER base {rec['test_cer_base']:.3f} adapter {rec['test_cer_adapter']:.3f} "
                  f"| val {info['val_cer_base']:.3f}->{info['val_cer_adapter']:.3f} keep={info['use_adapter']} "
                  f"({info['seconds']:.0f}s)", flush=True)


def with_fallback(r: dict, key: str) -> float:
    return r[f"{key}_adapter"] if r["use_adapter"] else r[f"{key}_base"]


def choose_lr(out: Path, lrs: list[float]) -> float:
    """Lowest mean test CER-with-fallback on the tuning patients."""
    means = {}
    for lr in lrs:
        rs = [json.loads(l) for l in (out / f"tune_lr{lr:g}" / "runs.jsonl").open(encoding="utf-8")]
        means[lr] = float(np.mean([with_fallback(r, "test_cer") for r in rs]))
    best = min(means, key=means.get)
    (out / "chosen_lr.json").write_text(json.dumps({"means": {f"{k:g}": v for k, v in means.items()}, "lr": best}),
                                        encoding="utf-8")
    print("tuning: " + ", ".join(f"lr {k:g} CER {v:.3f}" for k, v in means.items()) + f" -> lr {best:g}", flush=True)
    return best


def curve(a) -> None:
    from real_corpora import LOADERS
    corpus = LOADERS[a.corpus](Path(a.data or f"../data/{a.corpus}"))
    patients = a.patients or sorted(corpus.dysarthric)
    out, lr = Path(a.out), a.lr
    if a.tune_lrs:
        from personalize import tuning_patients
        tune = tuning_patients(corpus)
        tune_ns = sorted(a.ns)[:2]
        ns, a.ns = a.ns, tune_ns
        for t_lr in a.tune_lrs:
            run_curve(a, tune, t_lr, out / f"tune_lr{t_lr:g}")
        a.ns = ns
        lr = choose_lr(out, a.tune_lrs)
        patients = [p for p in patients if p not in tune]
        (out / "excluded.json").write_text(json.dumps(tune), encoding="utf-8")
    run_curve(a, patients, lr, out)
    summarize(out)


def summarize(out: Path) -> None:
    from scipy.stats import wilcoxon
    runs = [json.loads(l) for l in (out / "runs.jsonl").open(encoding="utf-8")]
    excluded = json.loads((out / "excluded.json").read_text()) if (out / "excluded.json").exists() else []
    runs = [r for r in runs if r["patient"] not in excluded]
    lines = ["# Per-speaker LoRA enrollment: CER vs amount of enrollment data", "",
             f"Generated by `src/enroll_lora.py curve`. Fallback rule: {runs[0].get('fallback', 'holdout')}, "
             f"lr {runs[0]['lr']:g}. Each speaker scored on their 20 held-out published clips",
             "with the CV fold model that never heard them as the shared model. Enrollment clips never say a test sentence.",
             "CER = mean over speakers of each speaker's mean clip CER, in %. Worse counts speakers (ties excluded)."
             + (f" Tuning patients excluded: {len(excluded)}." if excluded else ""), "",
             "| N | speakers | shared CER | adapter always | with fallback | adapter kept | adapter worse than shared "
             "| worse after fallback | fallback rejected a helpful adapter | p (fallback vs shared) | median train+val time |",
             "|---|---|---|---|---|---|---|---|---|---|---|"]
    for n in sorted({r["n"] for r in runs}):
        rs = [r for r in runs if r["n"] == n]
        b = np.array([r["test_cer_base"] for r in rs])
        ad = np.array([r["test_cer_adapter"] for r in rs])
        fb = np.array([with_fallback(r, "test_cer") for r in rs])
        keep = np.array([r["use_adapter"] for r in rs])
        p = wilcoxon(b, fb).pvalue if np.any(b != fb) and len(rs) >= 6 else float("nan")
        lines.append(f"| {n} | {len(rs)} | {b.mean() * 100:.1f} | {ad.mean() * 100:.1f} | {fb.mean() * 100:.1f} | "
                     f"{keep.sum()}/{len(rs)} | {(ad > b).sum()}/{len(rs)} | {(fb > b).sum()}/{len(rs)} | "
                     f"{(~keep & (ad < b)).sum()}/{len(rs)} | {p:.2g} | {np.median([r['seconds'] for r in rs]) / 60:.1f} min |")
    if any("sent_cer_base" in r for r in runs):
        lines += ["", "Sentences (>= 5 words) among the test clips:", "",
                  "| N | speakers | shared CER | adapter always | with fallback |", "|---|---|---|---|---|"]
        for n in sorted({r["n"] for r in runs}):
            rs = [r for r in runs if r["n"] == n and "sent_cer_base" in r]
            lines.append(f"| {n} | {len(rs)} | {np.mean([r['sent_cer_base'] for r in rs]) * 100:.1f} | "
                         f"{np.mean([r['sent_cer_adapter'] for r in rs]) * 100:.1f} | "
                         f"{np.mean([with_fallback(r, 'sent_cer') for r in rs]) * 100:.1f} |")
    (out / "summary.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    print("\n".join(lines))


def main() -> None:
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="mode", required=True)
    e = sub.add_parser("enroll")
    e.add_argument("--base", required=True, help="shared model folder (e.g. runs/final_small/final/model)")
    e.add_argument("--manifest", required=True, help='JSONL, one {"audio_path": ..., "text": ...} per recording')
    e.add_argument("--language", default="zh")
    e.add_argument("--out", required=True)
    e.add_argument("--fallback", choices=["holdout", "crossfit"], default="holdout")
    e.add_argument("--lr", type=float, default=LR)
    c = sub.add_parser("curve")
    c.add_argument("--corpus", choices=["mdsc", "torgo"], default="mdsc")
    c.add_argument("--data", default=None, help="corpus folder; default ../data/<corpus>")
    c.add_argument("--cv", default="../runs/cv_mdsc_base")
    c.add_argument("--out", default="../runs/enroll_lora")
    c.add_argument("--ns", type=int, nargs="+", default=[10, 20, 50, 100])
    c.add_argument("--patients", nargs="*", default=None)
    c.add_argument("--fallback", choices=["holdout", "crossfit"], default="holdout")
    c.add_argument("--lr", type=float, default=LR)
    c.add_argument("--tune-lrs", type=float, nargs="*", default=None)
    c.add_argument("--seed", type=int, default=0)
    c.add_argument("--summarize", action="store_true")
    a = ap.parse_args()
    if a.mode == "curve":
        summarize(Path(a.out)) if a.summarize else curve(a)
        return
    import torch
    device = "cuda" if torch.cuda.is_available() else "cpu"
    clips = [json.loads(l) for l in Path(a.manifest).open(encoding="utf-8") if l.strip()]
    missing = [c["audio_path"] for c in clips if not Path(c["audio_path"]).is_file()]
    if missing:
        raise SystemExit(f"{len(missing)} recordings not found, e.g. {missing[0]}")
    base, processor = load_base(a.base, device)
    info, _ = enroll(base, processor, clips, Path(a.out), a.language, device, a.base, lr=a.lr, fallback=a.fallback)
    print(json.dumps(info, indent=1))


if __name__ == "__main__":
    main()
