"""
Train ONE multilingual model on real dysarthric speech, and score it only on patients it never heard.

Speaker-disjoint k-fold cross-validation (real_cv.py): every fold holds out a set of
dysarthric speakers from every corpus, trains on the rest plus healthy controls plus
simulated pairs, and is scored on the held-out speakers. Each clip is scored by:
  stock   openai/whisper-small, untouched
  init    the starting checkpoint (default runs/asr_v1, our simulated-data model)
  cv      the fold model that never heard that speaker
Each training row carries its language token, so one model writes Chinese for Mandarin
speech and English for English speech.

Pre-registered before any result (2026-11-22):
  headline   mean per-clip CER, cv vs init and cv vs stock, per corpus, on
             --eval-per-speaker clips per dysarthric speaker (seed 0; for MDSC this is
             exactly the 2026-10-20 clip set); paired Wilcoxon on per-clip CER.
  secondary  STER (Mandarin), WER (English), per-speaker better/worse counts.
  Everything else is exploratory.

usage:
  python train_real_cv.py --torgo ../data/torgo                                  # TORGO now
  python train_real_cv.py --torgo ../data/torgo --mdsc ../data/mdsc/extracted    # once MDSC is here
  python train_real_cv.py ... --folds 0 --max-steps 2 --per-speaker 4 --eval-per-speaker 2   # smoke test
  python train_real_cv.py ... --summarize                                        # report only
"""
from __future__ import annotations

import argparse
import json
import time
from pathlib import Path

import numpy as np
import soundfile as sf
import torch

from real_corpora import LOADERS, Corpus
from real_cv import drop_texts, eval_sample, key, make_folds, train_rows
from tone_ctc import ToneHead, encoder_frames, tone_ctc_loss, tone_targets
from train_asr import Collator, normalize

SR = 16_000
LONG = {"zh": "chinese", "en": "english"}
# Must equal backend/app.py GEN_KWARGS (minus language), so scores match what the app serves.
DECODE = {"task": "transcribe", "no_repeat_ngram_size": 4, "repetition_penalty": 1.15}
TONE_HEAD_LR = 1e-3  # fresh linear head; the pretrained network keeps --lr


def load_audio(path: str) -> np.ndarray:
    y, sr = sf.read(path, dtype="float32")
    if y.ndim > 1:
        y = y.mean(axis=1)
    if sr != SR:
        import librosa
        y = librosa.resample(y, orig_sr=sr, target_sr=SR)
    return y


class RowsDataset(torch.utils.data.Dataset):
    """Features and language-tagged labels computed on the fly (no multi-GB feature cache on disk)."""

    def __init__(self, rows: list[dict], processor, tone: bool = False):
        self.rows, self.p, self.tone = rows, processor, tone

    def __len__(self) -> int:
        return len(self.rows)

    def __getitem__(self, i: int) -> dict:
        r = self.rows[i]
        y = load_audio(r["audio_path"])
        feats = self.p.feature_extractor(y, sampling_rate=SR).input_features[0]
        text = normalize(r["text"], r["language"])
        self.p.tokenizer.set_prefix_tokens(language=LONG[r["language"]], task="transcribe")
        item = {"input_features": feats, "labels": self.p.tokenizer(text).input_ids}
        if self.tone:
            item |= {"tones": tone_targets(text, r["language"]), "frames": encoder_frames(len(y))}
        return item


class ToneCollator:
    """The usual Whisper batch plus each row's tone sequence and audio length, for the tone loss."""

    def __init__(self, processor) -> None:
        self.base = Collator(processor)

    def __call__(self, features: list[dict]) -> dict:
        batch = self.base(features)
        batch["tones"] = [f["tones"] for f in features]
        batch["frames"] = [f["frames"] for f in features]
        return batch


def _tone_trainer_class(weight: float):
    """Seq2SeqTrainer whose loss adds weight * tone CTC on the encoder output (tone_ctc.py)."""
    from transformers import Seq2SeqTrainer

    class ToneTrainer(Seq2SeqTrainer):
        _ctc: list[float] = []

        def create_optimizer(self, *args, **kwargs):
            # The head starts random. At Whisper's fine-tuning rate (1e-5) it would barely move, and the tone
            # loss would instead bend the encoder toward a random projection. Its own faster rate fixes that.
            if self.optimizer is None:
                head = list(self.model.tone_head.parameters())
                ids = {id(p) for p in head}
                rest = [p for p in self.model.parameters() if p.requires_grad and id(p) not in ids]
                self.optimizer = torch.optim.AdamW(
                    [{"params": rest, "lr": self.args.learning_rate, "weight_decay": self.args.weight_decay},
                     {"params": head, "lr": TONE_HEAD_LR, "weight_decay": 0.0}], lr=self.args.learning_rate)
            return self.optimizer

        def compute_loss(self, model, inputs, return_outputs=False, **kwargs):
            tones, frames = inputs.pop("tones"), inputs.pop("frames")
            out = model(**inputs)
            ctc = tone_ctc_loss(model.tone_head(out.encoder_last_hidden_state), tones, frames)
            self._ctc.append(float(ctc.detach()))
            if len(self._ctc) == 50:
                print(f"  tone CTC (mean of last 50 batches): {np.mean(self._ctc):.3f}", flush=True)
                self._ctc.clear()
            loss = out.loss + weight * ctc
            return (loss, out) if return_outputs else loss

    return ToneTrainer


def train_fold(rows: list[dict], init: str, out: Path, a) -> None:
    from transformers import Seq2SeqTrainer, Seq2SeqTrainingArguments, WhisperForConditionalGeneration, WhisperProcessor

    processor = WhisperProcessor.from_pretrained(init)
    # fp32 master weights: fp16 mixed precision cannot unscale fp16 gradients, and Transformers 5 otherwise
    # loads checkpoints stored in fp16 (whisper-large-v3-turbo) in fp16.
    model = WhisperForConditionalGeneration.from_pretrained(init, dtype=torch.float32)
    model.config.forced_decoder_ids = None
    model.config.suppress_tokens = []
    model.generation_config.forced_decoder_ids = None
    tone = a.tone_weight > 0
    if tone:
        model.tone_head = ToneHead(model.config.d_model)  # registered submodule: trained, moved to GPU with the model
    lora = getattr(a, "lora_rank", 0)
    if lora and tone:
        raise SystemExit("--lora-rank and --tone-weight together are not supported")
    if lora:  # large models on small GPUs: train LoRA on attention, ship the merged plain checkpoint
        from peft import LoraConfig, get_peft_model
        model.enable_input_require_grads()  # gradient checkpointing needs grads into the frozen embeddings
        model = get_peft_model(model, LoraConfig(r=lora, lora_alpha=2 * lora, lora_dropout=0.05,
                                                 target_modules=["q_proj", "k_proj", "v_proj", "out_proj"]))
        model.print_trainable_parameters()
    args = Seq2SeqTrainingArguments(
        output_dir=str(out / "ckpt"), per_device_train_batch_size=a.batch_size,
        gradient_accumulation_steps=a.grad_accum, learning_rate=a.lr, num_train_epochs=a.epochs,
        max_steps=a.max_steps, warmup_ratio=0.1, gradient_checkpointing=True, fp16=torch.cuda.is_available(),
        gradient_checkpointing_kwargs={"use_reentrant": False},
        eval_strategy="no", save_strategy="no", logging_steps=10, report_to=[], seed=a.seed,
        remove_unused_columns=False, dataloader_num_workers=a.workers, optim=a.optim)
    trainer_cls = _tone_trainer_class(a.tone_weight) if tone else Seq2SeqTrainer
    trainer = trainer_cls(model=model, args=args, train_dataset=RowsDataset(rows, processor, tone=tone),
                          data_collator=ToneCollator(processor) if tone else Collator(processor),
                          processing_class=processor)
    t0 = time.time()
    trainer.train()
    print(f"  trained {len(rows)} rows in {(time.time() - t0) / 60:.1f} min")
    if tone:  # training-only head: keep it for inspection, ship a plain Whisper checkpoint
        torch.save(model.tone_head.state_dict(), out / "tone_head.pt")
        del model.tone_head
    if lora:
        merged = model.merge_and_unload()
        merged.config.use_cache = True
        merged.save_pretrained(str(out / "model"))
    else:
        trainer.save_model(str(out / "model"))
    processor.save_pretrained(str(out / "model"))


def score(ref: str, hyp: str, lang: str) -> dict:
    import jiwer
    r, h = normalize(ref, lang), normalize(hyp, lang)
    if lang == "zh":
        from metrics import score as zh_score
        s = zh_score(r, h)
        return {"cer": s.cer, "ster": s.ster}
    return {"cer": jiwer.cer(r, h) if r else 0.0, "wer": jiwer.wer(r, h) if r else 0.0}


def transcribe(model_id: str, clips: list[dict], out: Path) -> None:
    """Transcribe clips not yet in `out` (resumable), one JSON line per clip."""
    done = {json.loads(l)["clip"] for l in out.open(encoding="utf-8")} if out.exists() else set()
    todo = [c for c in clips if c["clip"] not in done]
    if not todo:
        return
    from transformers import pipeline
    asr = pipeline("automatic-speech-recognition", model=model_id, device=0 if torch.cuda.is_available() else -1,
                   chunk_length_s=30)
    out.parent.mkdir(parents=True, exist_ok=True)
    with out.open("a", encoding="utf-8") as fh:
        for n, c in enumerate(todo, 1):
            hyp = asr({"raw": load_audio(c["audio_path"]), "sampling_rate": SR},
                      generate_kwargs={"language": c["language"], **DECODE})["text"]
            fh.write(json.dumps({**c, "hyp": hyp, **score(c["ref"], hyp, c["language"])}, ensure_ascii=False) + "\n")
            fh.flush()
            if n % 20 == 0:
                print(f"    {out.stem}: {n}/{len(todo)}", flush=True)


def held_out_clips(corpora: list[Corpus], fold: list[str], per_speaker: int, seed: int) -> list[dict]:
    clips = []
    for c in corpora:
        for spk, utts in eval_sample(c, per_speaker, seed).items():
            if key(c, spk) in fold:
                clips += [{"clip": f"{c.name}:{u[0]}", "corpus": c.name, "speaker": key(c, spk),
                           "language": c.language, "audio_path": str(u[1]), "ref": u[2]} for u in utts]
    return clips


def _compare(rs: list[dict], a: str, b: str, metric: str = "cer") -> dict:
    """b vs a on the same clips: mean `metric`, relative cut, paired Wilcoxon, per-clip and per-speaker counts."""
    from scipy.stats import wilcoxon
    x, y = np.array([r[a][metric] for r in rs]), np.array([r[b][metric] for r in rs])
    per_spk: dict[str, list[float]] = {}
    for r in rs:
        per_spk.setdefault(r[b]["speaker"], []).append(r[a][metric] - r[b][metric])
    return {"cut": float((x.mean() - y.mean()) / x.mean()) if x.mean() else 0.0,
            "p": float(wilcoxon(x, y).pvalue) if len(rs) >= 10 and np.any(x != y) else None,
            "better": int((y < x).sum()), "worse": int((y > x).sum()), "tie": int((y == x).sum()),
            "speakers_better": int(sum(np.mean(v) > 0 for v in per_spk.values())),
            "speakers_worse": int(sum(np.mean(v) < 0 for v in per_spk.values()))}


def summarize(out: Path) -> dict:
    preds: dict[str, dict] = {}
    for f in sorted((out / "preds").glob("*.jsonl")):
        tag = "cv" if f.stem.startswith("fold") else f.stem
        for line in f.open(encoding="utf-8"):
            r = json.loads(line)
            preds.setdefault(r["clip"], {})[tag] = r
    rows = [v for v in preds.values() if {"stock", "init", "cv"} <= v.keys()]
    report = {}
    print("| corpus | clips | speakers | stock CER | init CER | cv CER | cv vs init | p | cv vs stock | p | speakers better/worse vs init |")
    print("|---|---|---|---|---|---|---|---|---|---|---|")
    for corpus in sorted({r["cv"]["corpus"] for r in rows}):
        rs = [r for r in rows if r["cv"]["corpus"] == corpus]
        mean = {t: float(np.mean([r[t]["cer"] for r in rs])) for t in ("stock", "init", "cv")}
        vi, vs = _compare(rs, "init", "cv"), _compare(rs, "stock", "cv")
        extra = "ster" if rs[0]["cv"]["language"] == "zh" else "wer"
        report[corpus] = {"clips": len(rs), "speakers": len({r["cv"]["speaker"] for r in rs}), "cer": mean,
                          extra: {t: float(np.mean([r[t][extra] for r in rs])) for t in ("stock", "init", "cv")},
                          "cv_vs_init": vi, "cv_vs_stock": vs}
        if extra == "ster":  # secondary, pre-registered: tone on the same clips, same paired test
            report[corpus] |= {"ster_vs_init": _compare(rs, "init", "cv", "ster"),
                               "ster_vs_stock": _compare(rs, "stock", "cv", "ster")}
        fp = lambda p: f"{p:.2g}" if p is not None else "n/a"
        print(f"| {corpus} | {len(rs)} | {report[corpus]['speakers']} | {mean['stock']:.3f} | {mean['init']:.3f} | "
              f"{mean['cv']:.3f} | {vi['cut'] * 100:+.0f}% | {fp(vi['p'])} | {vs['cut'] * 100:+.0f}% | {fp(vs['p'])} | "
              f"{vi['speakers_better']} / {vi['speakers_worse']} |")
    (out / "summary.json").write_text(json.dumps(report, indent=1), encoding="utf-8")
    return report


def run_fold(i: int, fold: list[str], corpora: list[Corpus], a) -> None:
    out = Path(a.out)
    fdir = out / f"fold{i}"
    sims = [(Path(a.sim_zh), "zh", a.sim_n), (Path(a.sim_en), "en", a.sim_n)]
    rows = train_rows(corpora, fold, a.per_speaker, a.controls_per_speaker, sims, seed=a.seed + i)
    clips = held_out_clips(corpora, fold, a.eval_per_speaker, a.seed)
    print(f"fold {i}: held out {fold}")
    if a.text_disjoint:
        test_texts = {normalize(c["ref"], c["language"]) for c in clips}
        before = len(rows)
        rows = drop_texts(rows, test_texts, normalize)
        assert not {normalize(r["text"], r["language"]) for r in rows} & test_texts
        print(f"  text-disjoint: dropped {before - len(rows)} rows that say a test transcript")
    fdir.mkdir(parents=True, exist_ok=True)
    with (fdir / "train_rows.jsonl").open("w", encoding="utf-8") as fh:
        fh.writelines(json.dumps(r, ensure_ascii=False) + "\n" for r in rows)
    print(f"  {len(rows)} training rows")
    if not (fdir / "model" / "config.json").exists() and not a.skip_train:
        train_fold(rows, a.init, fdir, a)
    clips = clips[: a.eval_limit] if a.eval_limit else clips
    print(f"  scoring {len(clips)} held-out clips")
    transcribe(a.base, clips, out / "preds" / "stock.jsonl")
    transcribe(a.init, clips, out / "preds" / "init.jsonl")
    transcribe(str(fdir / "model"), clips, out / "preds" / f"fold{i}.jsonl")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--torgo", default=None, help="TORGO root holding F01..M05, FC*, MC*")
    ap.add_argument("--mdsc", default=None, help="MDSC folder holding Uncontrol/ and Control/")
    ap.add_argument("--sim-zh", default="../data/train")
    ap.add_argument("--sim-en", default="../data/train_en")
    ap.add_argument("--sim-n", type=int, default=300, help="simulated rows per language per fold")
    ap.add_argument("--out", default="../runs/real_cv")
    ap.add_argument("--k", type=int, default=4)
    ap.add_argument("--folds", type=int, nargs="*", default=None)
    ap.add_argument("--init", default="../runs/asr_v1")
    ap.add_argument("--base", default="openai/whisper-small")
    ap.add_argument("--per-speaker", type=int, default=150)
    ap.add_argument("--controls-per-speaker", type=int, default=30)
    ap.add_argument("--eval-per-speaker", type=int, default=20)
    ap.add_argument("--eval-limit", type=int, default=0)
    ap.add_argument("--seed", type=int, default=0)
    ap.add_argument("--epochs", type=float, default=1.0)
    ap.add_argument("--batch-size", type=int, default=4)
    ap.add_argument("--grad-accum", type=int, default=4)
    ap.add_argument("--lr", type=float, default=1e-5)
    ap.add_argument("--max-steps", type=int, default=-1)
    ap.add_argument("--skip-train", action="store_true")
    ap.add_argument("--tone-weight", type=float, default=0.0,
                    help="weight of the auxiliary tone CTC loss on the encoder (tone_ctc.py); 0 = off")
    ap.add_argument("--no-text-disjoint", dest="text_disjoint", action="store_false",
                    help="allow training on test transcripts spoken by other speakers (inflates scores)")
    ap.add_argument("--lora-rank", type=int, default=0,
                    help="train LoRA of this rank on attention instead of every weight (fits large models in 8 GB); "
                         "the saved model is merged, a plain Whisper checkpoint. 0 = full fine-tuning")
    ap.add_argument("--optim", default="adamw_torch",
                    help="Trainer optimizer; 'adafactor' needs about half the memory of AdamW for large models")
    ap.add_argument("--workers", type=int, default=0, help="DataLoader workers decoding audio in parallel")
    ap.add_argument("--final", action="store_true",
                    help="train ONE model on every patient (nothing held out, nothing scored) for the app; "
                         "its expected accuracy is the cross-validated result of the same settings")
    ap.add_argument("--summarize", action="store_true")
    a = ap.parse_args()

    out = Path(a.out)
    if a.summarize:
        summarize(out)
        return
    roots = {"torgo": a.torgo, "mdsc": a.mdsc}
    corpora = [LOADERS[n](Path(r)) for n, r in roots.items() if r]
    if not corpora:
        raise SystemExit("Give at least one real corpus: --torgo and/or --mdsc.")
    for c in corpora:
        print(f"{c.name} ({c.language}): {len(c.dysarthric)} dysarthric speakers / {c.n_utts('dysarthric')} clips, "
              f"{len(c.control)} controls / {c.n_utts('control')} clips")
    if a.final:
        sims = [(Path(a.sim_zh), "zh", a.sim_n), (Path(a.sim_en), "en", a.sim_n)]
        rows = train_rows(corpora, [], a.per_speaker, a.controls_per_speaker, sims, seed=a.seed)
        print(f"final model: {len(rows)} training rows from every patient")
        train_fold(rows, a.init, out / "final", a)
        print(f"saved {out / 'final' / 'model'}  (serve it with OWNVOICE_MODEL={out / 'final' / 'model'})")
        return
    folds = make_folds(corpora, a.k, a.seed)
    out.mkdir(parents=True, exist_ok=True)
    (out / "folds.json").write_text(json.dumps(folds, indent=1), encoding="utf-8")
    for i in (a.folds if a.folds is not None else range(a.k)):
        run_fold(i, folds[i], corpora, a)
    summarize(out)


if __name__ == "__main__":
    main()
