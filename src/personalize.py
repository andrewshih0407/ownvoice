"""
Per-patient personalization on REAL Mandarin dysarthric speech (MDSC / AISHELL-6B).

Question: if a patient records K of their own sentences, how much does a small LoRA
adapter trained on them cut OwnVoice's errors on that patient, and does it fix tone
errors (STER) or only segmental ones?

Base: runs/asr_v1 (simulated data only; never heard any MDSC audio), so every patient
is unseen before adaptation. The adapter is a few MB; the base is never changed. After
training the adapter is merged into a copy of the base and decoded with the app's
settings (backend/app.py GEN_KWARGS), which is also how a phone build would ship it.

Data per patient:
  test        the published 20-clip draw (eval_mdsc.py / real_cv.eval_sample, seed 0):
              the same clips as docs/results.md and train_real_cv.py.
  enrollment  that patient's other usable clips, minus every clip whose normalised text
              is one of their 20 test texts. Draws are nested: K=40 contains K=10.

Pre-registered 2026-11-28, before any personalization result was seen:
  tuning     3 patients, one per severity band, drawn with Random(2026), choose the
             learning rate from {3e-4, 1e-3} at K=40 by lowest mean CER. They are
             excluded from the headline.
  headline   on the other 18 patients: per-patient mean CER at K=40 vs K=0, paired
             Wilcoxon across patients (the patient is the unit); same for STER.
             Holm correction across the two. A patient's score per condition is the
             mean over every enrollment seed run (planned: seeds 0-2; seed 0 runs first).
  control    K=40 clips from a DIFFERENT patient (same band when possible), scored on
             this patient. own-K40 vs other-K40, Wilcoxon across the 18. If the other
             patient's clips help as much, the gain is adapting to MDSC recordings, not
             to the person.
  secondary  the K curve (0, 10, 40, 160) and gain by severity band. Everything else is
             exploratory.

Caveats to state with any result: MDSC is smart-home commands (closed vocabulary), and a
patient's clips likely come from one or few sessions, so gains may be optimistic for
free conversation recorded on another day. MDSC is CC BY-NC 4.0: research only.

usage (from src/):
  python personalize.py --mdsc ../data/mdsc/extracted --smoke          # 1 patient, tiny, minutes
  python personalize.py --mdsc ../data/mdsc/extracted                  # tune, then everything
  python personalize.py --mdsc ../data/mdsc/extracted --seeds 1 2      # extra seeds later
  python personalize.py --summarize                                    # report only
Resumable: finished (patient, condition, seed, lr) runs are skipped on restart.
"""
from __future__ import annotations

import argparse
import copy
import json
import math
import random
import subprocess
import time
from pathlib import Path

import numpy as np

from real_corpora import Corpus, Utt
from real_cv import eval_sample
from train_asr import normalize

TEST_PER_SPEAKER, TEST_SEED = 20, 0          # the published clip draw; never change
TUNE_SEED, TUNE_K, TUNE_LRS = 2026, 40, (3e-4, 1e-3)
HEADLINE_K, CONTROL_K = 40, 40
BANDS = ("mild", "moderate", "severe")
TARGETS = ["q_proj", "k_proj", "v_proj", "out_proj"]
# Must equal backend/app.py GEN_KWARGS so scores match what the app serves.
DECODE = {"language": "zh", "task": "transcribe", "no_repeat_ngram_size": 4, "repetition_penalty": 1.15}


# ------------------------------------------------------------ data (model-free, tested)

def test_sets(corpus: Corpus) -> dict[str, list[Utt]]:
    return eval_sample(corpus, TEST_PER_SPEAKER, TEST_SEED)


def enrollment_pool(corpus: Corpus, spk: str, test: dict[str, list[Utt]], avoid: str | None = None) -> list[Utt]:
    """spk's usable clips that are not test clips and don't say a test text.

    `avoid` is the patient being scored (defaults to spk). For the other-patient control,
    the donor's clips must not say the TARGET's test texts either.
    """
    avoid = avoid or spk
    banned_ids = {u[0] for u in test[spk]} | {u[0] for u in test[avoid]}
    banned_texts = {normalize(u[2]) for u in test[avoid]} | {normalize(u[2]) for u in test[spk]}
    return [u for u in corpus.dysarthric[spk] if u[0] not in banned_ids and normalize(u[2]) not in banned_texts]


def draw(pool: list[Utt], k: int, spk: str, seed: int) -> list[Utt]:
    """First k of a seeded shuffle, so draws are nested (K=10 is inside K=40) and deterministic."""
    order = sorted(pool)
    random.Random(f"enroll:{spk}:{seed}").shuffle(order)
    return order[:k]


def tuning_patients(corpus: Corpus) -> list[str]:
    rng = random.Random(TUNE_SEED)
    picks = []
    for band in BANDS:
        members = sorted(s for s in corpus.dysarthric if corpus.severity.get(s) == band)
        if members:
            picks.append(rng.choice(members))
    return picks


def donor_for(corpus: Corpus, spk: str, seed: int, group: set[str] | None = None) -> str:
    """Another patient, same severity band when one exists.

    With `group` (fold bases: the patients held out of spk's fold model), the donor comes from
    that group first, so the base never heard the donor either.
    """
    band = corpus.severity.get(spk)
    others = sorted(s for s in corpus.dysarthric if s != spk)
    tiers = []
    if group:
        g = [s for s in others if s in group]
        tiers += [[s for s in g if corpus.severity.get(s) == band], g]
    tiers += [[s for s in others if corpus.severity.get(s) == band], others]
    pool = next(t for t in tiers if t)
    return random.Random(f"donor:{spk}:{seed}").choice(pool)


def rows_of(utts: list[Utt]) -> list[dict]:
    return [{"audio_path": str(u[1]), "text": u[2], "language": "zh"} for u in utts]


# ------------------------------------------------------------ model

def pick_device(name: str) -> str:
    import torch
    if name != "auto":
        return name
    if torch.cuda.is_available():
        return "cuda"
    return "mps" if torch.backends.mps.is_available() else "cpu"


def train_adapter(base, processor, rows: list[dict], lr: float, seed: int, a, device: str, save_to=None):
    """LoRA on q/k/v/out_proj of encoder and decoder; returns a merged plain Whisper model.

    save_to: also write the unmerged adapter there, before merging.
    """
    import torch
    from peft import LoraConfig, get_peft_model
    from transformers import get_linear_schedule_with_warmup
    from train_asr import Collator
    from train_real_cv import RowsDataset

    torch.manual_seed(seed)
    m = copy.deepcopy(base)
    # Activations of 30 s inputs dominate memory (batch 8 in fp32 needed ~19 GB); a 12 GB card needs this.
    m.gradient_checkpointing_enable(gradient_checkpointing_kwargs={"use_reentrant": False})
    m.config.use_cache = False
    model = get_peft_model(m, LoraConfig(
        r=a.rank, lora_alpha=2 * a.rank, lora_dropout=0.05, target_modules=TARGETS))
    model.to(device).train()
    ds = RowsDataset(rows, processor)
    items = [ds[i] for i in range(len(ds))]  # features once per run, not once per epoch
    collate = Collator(processor)
    bs = min(a.batch_size, len(items))
    steps = a.max_steps if a.max_steps > 0 else min(a.step_cap, max(a.min_steps, math.ceil(a.epochs * len(items) / bs)))
    opt = torch.optim.AdamW([p for p in model.parameters() if p.requires_grad], lr=lr, weight_decay=0.0)
    sched = get_linear_schedule_with_warmup(opt, max(1, steps // 10), steps)
    amp = device == "cuda"
    scaler = torch.amp.GradScaler("cuda", enabled=amp)
    rng = random.Random(seed)
    step = 0
    while step < steps:
        order = list(range(len(items)))
        rng.shuffle(order)
        for i in range(0, len(order) - bs + 1, bs):
            batch = {k: v.to(device) for k, v in collate([items[j] for j in order[i:i + bs]]).items()}
            with torch.autocast("cuda", dtype=torch.float16, enabled=amp):
                loss = model(**batch).loss
            scaler.scale(loss).backward()
            scaler.unscale_(opt)
            torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            scaler.step(opt)
            scaler.update()
            opt.zero_grad(set_to_none=True)
            sched.step()
            step += 1
            if step >= steps:
                break
    model.eval()
    if save_to:
        model.save_pretrained(str(save_to))
    merged = model.merge_and_unload()
    merged.gradient_checkpointing_disable()
    merged.config.use_cache = True
    return merged, steps, float(loss.detach())


def transcribe(model, processor, feats: list[np.ndarray], device: str, bs: int = 8, num_beams: int = 1,
               language: str = "zh") -> list[str]:
    import torch
    out = []
    with torch.no_grad():
        for i in range(0, len(feats), bs):
            x = torch.tensor(np.stack(feats[i:i + bs])).to(device)
            with torch.autocast("cuda", dtype=torch.float16, enabled=device == "cuda"):
                ids = model.generate(input_features=x, **{**DECODE, "language": language}, num_beams=num_beams)
            out += processor.batch_decode(ids, skip_special_tokens=True)
    return out


# ------------------------------------------------------------ runs

def git_commit() -> str:
    try:
        return subprocess.run(["git", "rev-parse", "--short", "HEAD"], capture_output=True, text=True,
                              cwd=Path(__file__).parent, timeout=10).stdout.strip() or "unknown"
    except Exception:
        return "unknown"


def done_runs(path: Path) -> set[tuple]:
    if not path.exists():
        return set()
    return {(r["patient"], r["condition"], r["seed"], r["lr"]) for r in map(json.loads, path.open(encoding="utf-8"))}


def fold_bases(fold_dir: Path) -> tuple[dict[str, str], dict[str, set[str]]]:
    """Andrew's CV run (train_real_cv.py --out DIR): each MDSC patient -> the fold model that never heard them.

    Returns (patient -> model path, patient -> the patients held out with them).
    """
    folds = json.loads((fold_dir / "folds.json").read_text(encoding="utf-8"))
    bases, groups = {}, {}
    for i, fold in enumerate(folds):
        spks = {k.split(":", 1)[1] for k in fold if k.startswith("mdsc:")}
        model = fold_dir / f"fold{i}" / "model"
        if spks and not (model / "config.json").is_file():
            raise SystemExit(f"missing fold model {model}")
        for s in spks:
            bases[s], groups[s] = str(model), spks
    return bases, groups


def use_base(ctx: dict, spk: str) -> None:
    """Load the base for spk (one fixed base, or its held-out fold model), keeping one in memory."""
    path = ctx["bases"].get(spk, ctx["default_base"])
    if ctx.get("base_path") == path:
        return
    from transformers import WhisperForConditionalGeneration, WhisperProcessor
    ctx["base"] = None
    ctx["processor"] = WhisperProcessor.from_pretrained(path)
    base = WhisperForConditionalGeneration.from_pretrained(path)
    base.config.forced_decoder_ids = None
    base.generation_config.forced_decoder_ids = None
    ctx["base"], ctx["base_path"] = base.to(ctx["device"]).eval(), path
    print(f"  base for {spk}: {path}", flush=True)


def run_one(spk: str, condition: str, k: int, seed: int, lr: float, train: list[Utt], donor: str | None,
            ctx: dict, a) -> None:
    keyt = (spk, condition, seed, lr)
    if keyt in ctx["done"]:
        return
    use_base(ctx, spk)
    t0 = time.time()
    steps, loss = 0, None
    if k == 0:
        model = ctx["base"]
    else:
        model, steps, loss = train_adapter(ctx["base"], ctx["processor"], rows_of(train), lr, seed, a, ctx["device"])
    test = ctx["test"][spk][: a.test_limit or None]
    if spk not in ctx["feats"]:
        from train_real_cv import load_audio
        ctx["feats"] = {spk: [ctx["processor"].feature_extractor(load_audio(str(u[1])), sampling_rate=16_000)
                              .input_features[0] for u in test]}
    hyps = transcribe(model, ctx["processor"], ctx["feats"][spk], ctx["device"], num_beams=a.num_beams)
    from train_real_cv import score
    corpus = ctx["corpus"]
    with ctx["out"].open("a", encoding="utf-8") as fh:
        for u, h in zip(test, hyps):
            s = score(u[2], h, "zh")
            fh.write(json.dumps({
                "patient": spk, "band": corpus.severity.get(spk, "unknown"),
                "role": "tune" if spk in ctx["tune"] else "headline",
                "condition": condition, "k": k, "seed": seed, "lr": lr, "donor": donor,
                "train_ids": [t[0] for t in train], "steps": steps, "final_loss": loss,
                "clip": u[0], "ref": u[2], "hyp": h, **s,
                "base": ctx["base_path"], "rank": a.rank, "num_beams": a.num_beams, "commit": ctx["commit"]}, ensure_ascii=False) + "\n")
    ctx["done"].add(keyt)
    cer = np.mean([score(u[2], h, "zh")["cer"] for u, h in zip(test, hyps)])
    print(f"  {spk} {condition:>9} seed {seed} lr {lr:g}: CER {cer:.3f}  ({steps} steps, {time.time() - t0:.0f}s)",
          flush=True)


def chosen_lr(out: Path, tune: list[str]) -> float:
    rows = [r for r in map(json.loads, out.open(encoding="utf-8"))
            if r["patient"] in tune and r["condition"] == f"own{TUNE_K}" and r["seed"] == 0]
    means = {lr: np.mean([r["cer"] for r in rows if r["lr"] == lr]) for lr in TUNE_LRS}
    if any(np.isnan(v) for v in means.values()):
        raise SystemExit("tuning runs missing; run without --skip-tune first")
    best = min(means, key=means.get)
    print(f"tuning (patients {tune}): " + ", ".join(f"lr {lr:g} CER {m:.3f}" for lr, m in means.items())
          + f"  -> lr {best:g}")
    return best


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--mdsc", default="../data/mdsc/extracted", help="folder holding Uncontrol/ and Control/")
    ap.add_argument("--base", default="../runs/asr_v1")
    ap.add_argument("--fold-models", default=None,
                    help="train_real_cv.py output dir (folds.json + fold*/model): each patient's base is the "
                         "fold model that held them out; overrides --base for MDSC patients")
    ap.add_argument("--out", default="../runs/personalize")
    ap.add_argument("--patients", nargs="*", default=None)
    ap.add_argument("--ks", type=int, nargs="*", default=[10, 40, 160])
    ap.add_argument("--seeds", type=int, nargs="*", default=[0])
    ap.add_argument("--lr", type=float, default=None, help="skip the tuning choice (not pre-registered)")
    ap.add_argument("--skip-tune", action="store_true")
    ap.add_argument("--no-control", dest="control", action="store_false")
    ap.add_argument("--rank", type=int, default=32)
    ap.add_argument("--batch-size", type=int, default=8)
    ap.add_argument("--epochs", type=float, default=10)
    ap.add_argument("--min-steps", type=int, default=20)
    ap.add_argument("--step-cap", type=int, default=250)
    ap.add_argument("--max-steps", type=int, default=0, help="fixed steps per run (smoke test)")
    ap.add_argument("--test-limit", type=int, default=0, help="score only N test clips (smoke test)")
    ap.add_argument("--num-beams", type=int, default=1,
                    help="1 = greedy (pre-registered). 5 = exploratory beam decode; use its own --out")
    ap.add_argument("--device", default="auto")
    ap.add_argument("--smoke", action="store_true", help="1 patient, K=10, 3 steps, 2 clips")
    ap.add_argument("--summarize", action="store_true")
    a = ap.parse_args()

    out_dir = Path(a.out + ("_smoke" if a.smoke else ""))
    out = out_dir / "preds.jsonl"
    if a.summarize:
        from summarize_personalize import summarize
        summarize(out)
        return

    from real_corpora import load_mdsc
    corpus = load_mdsc(Path(a.mdsc))
    test = test_sets(corpus)
    tune = tuning_patients(corpus)
    patients = a.patients or sorted(corpus.dysarthric)
    if a.smoke:
        patients, a.ks, a.seeds, a.max_steps, a.test_limit, a.lr, a.control = patients[:1], [10], [0], 3, 2, 1e-3, False
    print(f"{len(patients)} patients, tuning patients {tune}, K {a.ks}, seeds {a.seeds}")

    import torch
    device = pick_device(a.device)
    bases, groups = fold_bases(Path(a.fold_models)) if a.fold_models else ({}, {})
    if a.fold_models:
        missing = [s for s in patients + tune if s not in bases]
        if missing:
            raise SystemExit(f"patients not in folds.json: {missing}")
    out_dir.mkdir(parents=True, exist_ok=True)
    meta = {"commit": git_commit(), "args": vars(a), "device": device, "torch": torch.__version__,
            "started": time.strftime("%Y-%m-%d %H:%M:%S")}
    (out_dir / f"meta_{time.strftime('%Y%m%d_%H%M%S')}.json").write_text(json.dumps(meta, indent=1))
    ctx = {"bases": bases, "default_base": a.base, "device": device, "corpus": corpus, "test": test,
           "tune": set(tune), "out": out, "done": done_runs(out), "feats": {}, "commit": meta["commit"]}

    if a.lr is None and not a.skip_tune:
        print("== tuning")
        for spk in tune:
            pool = enrollment_pool(corpus, spk, test)
            for lr in TUNE_LRS:
                run_one(spk, f"own{TUNE_K}", TUNE_K, 0, lr, draw(pool, TUNE_K, spk, 0), None, ctx, a)
    lr = a.lr if a.lr is not None else chosen_lr(out, tune)

    print("== main")
    for spk in patients:
        pool = enrollment_pool(corpus, spk, test)
        run_one(spk, "k0", 0, 0, 0.0, [], None, ctx, a)
        for seed in a.seeds:
            for k in a.ks:
                if k > len(pool):
                    print(f"  {spk}: only {len(pool)} enrollment clips, skipping K={k}")
                    continue
                run_one(spk, f"own{k}", k, seed, lr, draw(pool, k, spk, seed), None, ctx, a)
            if a.control:
                donor = donor_for(corpus, spk, seed, groups.get(spk))
                dpool = enrollment_pool(corpus, donor, test, avoid=spk)
                run_one(spk, f"other{CONTROL_K}", CONTROL_K, seed, lr, draw(dpool, CONTROL_K, donor, seed), donor, ctx, a)
    print(f"done. python personalize.py --summarize --out {a.out}" + (" --smoke" if a.smoke else ""))


if __name__ == "__main__":
    main()
