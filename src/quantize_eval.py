"""
Does OwnVoice survive being made small enough to run on the user's own device?

Exports a fine-tuned Whisper to the two on-device formats and scores each against the
full-precision model on the SAME clips with the SAME decoding settings as backend/app.py:

  hf_fp32    transformers, fp32, CPU            the reference
  ct2_int8   CTranslate2 int8 (faster-whisper)  desktop app / extension local server
  onnx_int8  ONNX Runtime, dynamic int8         what transformers.js runs in a browser
  torch_int8 PyTorch dynamic int8 on Linear      fallback where the two above cannot load
             (Windows Smart App Control blocks the ctranslate2 and onnx DLLs on the dev laptop)

Clips: the published 20-clip draw (real_cv.eval_sample, seed 0) of the MDSC patients that
the chosen CV fold model never trained on (runs/cv_mdsc_base/fold<k>), so CER is on unseen
patients. The question is the CHANGE in CER from quantizing, not a new headline number.

Speed: wall time per clip on this machine's CPU, at --threads (default all; 2 approximates
a low-end laptop). This is a proxy; a phone or browser has to be measured there.

Per-clip rows (patient transcripts) go to runs/quantize/, which is gitignored. Report
aggregates only.

usage (from src/):
  python quantize_eval.py export --fold 0                 # needs ctranslate2, optimum (see below)
  python quantize_eval.py eval --variant hf_fp32 --fold 0
  python quantize_eval.py eval --variant ct2_int8 --fold 0 [--threads 2]
  python quantize_eval.py eval --variant onnx_int8 --fold 0 [--threads 2]
  python quantize_eval.py summary
optimum pins transformers<5, so run export and onnx_int8 from a separate venv; run
hf_fp32 with the project's own environment.
"""
from __future__ import annotations

import argparse
import json
import time
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "runs" / "quantize"
LANG = "zh"
# Must equal backend/app.py GEN_KWARGS + NUM_BEAMS, so the comparison is the served setting.
BEAMS, NO_REPEAT, REP_PENALTY = 5, 4, 1.15


def fold_model(fold: int) -> Path:
    return ROOT / "runs" / "cv_mdsc_base" / f"fold{fold}" / "model"


def clips(fold: int, mdsc: Path, limit: int) -> list[tuple[str, str, Path, str]]:
    """(patient, clip id, audio path, reference) for the fold's held-out MDSC patients."""
    from real_corpora import load_mdsc
    from real_cv import eval_sample

    folds = json.loads((ROOT / "runs" / "cv_mdsc_base" / "folds.json").read_text(encoding="utf-8"))
    held = {k.split(":", 1)[1] for k in folds[fold] if k.startswith("mdsc:")}
    test = eval_sample(load_mdsc(mdsc), 20, 0)
    rows = [(spk, u[0], Path(u[1]), u[2]) for spk in sorted(held) for u in test.get(spk, [])]
    return rows[:limit] if limit else rows


# ------------------------------------------------------------ export

def export(fold: int) -> None:
    from onnxruntime.quantization import QuantType, quantize_dynamic
    from optimum.onnxruntime import ORTModelForSpeechSeq2Seq
    from transformers import WhisperProcessor

    src, dst = fold_model(fold), OUT / f"fold{fold}"
    ct2 = dst / "ct2_int8"
    try:
        import ctranslate2
    except ImportError as exc:  # e.g. Windows Smart App Control blocks its unsigned DLL
        print(f"skipping ct2_int8: {exc}")
    else:
        if not (ct2 / "model.bin").is_file():
            ctranslate2.converters.TransformersConverter(
                str(src), copy_files=["tokenizer.json", "preprocessor_config.json"]
            ).convert(str(ct2), quantization="int8", force=True)
    onnx32, onnx8 = dst / "onnx_fp32", dst / "onnx_int8"
    if not onnx32.is_dir():
        ORTModelForSpeechSeq2Seq.from_pretrained(str(src), export=True).save_pretrained(onnx32)
        WhisperProcessor.from_pretrained(src).save_pretrained(onnx32)
    if not onnx8.is_dir():
        onnx8.mkdir(parents=True)
        for f in onnx32.iterdir():
            if f.suffix == ".onnx":
                quantize_dynamic(str(f), str(onnx8 / f.name), weight_type=QuantType.QInt8)
            elif f.is_file():
                (onnx8 / f.name).write_bytes(f.read_bytes())
    for d in (p for p in (src, ct2, onnx32, onnx8) if p.is_dir()):
        mb = sum(f.stat().st_size for f in d.rglob("*") if f.is_file()) / 1e6
        print(f"{d.relative_to(ROOT)}: {mb:.0f} MB")


# ------------------------------------------------------------ decoders

def decoder(variant: str, fold: int, threads: int, device: str = "cpu", beams: int = BEAMS):
    """Returns f(audio float32 16 kHz) -> text, with the served decoding settings."""
    if variant == "ct2_int8":
        from faster_whisper import WhisperModel
        m = WhisperModel(str(OUT / f"fold{fold}" / "ct2_int8"), device="cpu", compute_type="int8",
                         cpu_threads=threads)

        def run(y):
            segs, _ = m.transcribe(y, language=LANG, task="transcribe", beam_size=beams,
                                   repetition_penalty=REP_PENALTY, no_repeat_ngram_size=NO_REPEAT,
                                   temperature=0.0, condition_on_previous_text=False,
                                   without_timestamps=True, vad_filter=False)
            return "".join(s.text for s in segs)
        return run

    import torch
    from transformers import WhisperProcessor
    if threads:
        torch.set_num_threads(threads)
    if variant in ("hf_fp32", "torch_int8"):
        from transformers import WhisperForConditionalGeneration
        path = fold_model(fold)
        dtype = torch.float16 if device == "cuda" else torch.float32  # same as backend/app.py
        m = WhisperForConditionalGeneration.from_pretrained(path, dtype=dtype).eval().to(device)
        if variant == "torch_int8":
            # int8 weights on every Linear layer, CPU only; needs no extra native library.
            m = torch.ao.quantization.quantize_dynamic(m, {torch.nn.Linear}, dtype=torch.qint8)
    elif variant == "onnx_int8":
        import onnxruntime as ort
        from optimum.onnxruntime import ORTModelForSpeechSeq2Seq
        path = OUT / f"fold{fold}" / "onnx_int8"
        so = ort.SessionOptions()
        if threads:
            so.intra_op_num_threads = threads
        m = ORTModelForSpeechSeq2Seq.from_pretrained(path, session_options=so, provider="CPUExecutionProvider")
    else:
        raise SystemExit(f"unknown variant {variant}")
    proc = WhisperProcessor.from_pretrained(path)
    m.generation_config.forced_decoder_ids = None

    def run(y):
        x = proc.feature_extractor(y, sampling_rate=16_000, return_tensors="pt").input_features.to(m.device, m.dtype)
        with torch.no_grad():
            ids = m.generate(input_features=x, language=LANG, task="transcribe", num_beams=beams,
                             no_repeat_ngram_size=NO_REPEAT, repetition_penalty=REP_PENALTY)
        return proc.batch_decode(ids, skip_special_tokens=True)[0]
    return run


def evaluate(a) -> None:
    from train_real_cv import load_audio, score
    rows = clips(a.fold, Path(a.mdsc), a.limit)
    if a.device == "cuda" and a.variant != "hf_fp32":
        raise SystemExit("--device cuda only applies to hf_fp32 (fp16 on GPU)")
    run = decoder(a.variant, a.fold, a.threads, a.device, a.beams)
    run(load_audio(str(rows[0][2])))  # warm-up, untimed
    OUT.mkdir(parents=True, exist_ok=True)
    tag = f"{a.variant}_fold{a.fold}" + (f"_t{a.threads}" if a.threads else "") \
        + ("_cuda" if a.device == "cuda" else "") + (f"_b{a.beams}" if a.beams != BEAMS else "")
    with (OUT / f"{tag}.jsonl").open("w", encoding="utf-8") as fh:
        for spk, cid, path, ref in rows:
            y = load_audio(str(path))
            t0 = time.perf_counter()
            hyp = run(y)
            sec = time.perf_counter() - t0
            fh.write(json.dumps({"patient": spk, "clip": cid, "ref": ref, "hyp": hyp,
                                 "cer": score(ref, hyp, LANG)["cer"], "seconds": round(sec, 3),
                                 "audio_s": round(len(y) / 16_000, 2)}, ensure_ascii=False) + "\n")
    print(f"wrote {tag}: {len(rows)} clips")


def summary() -> None:
    ref = None
    for f in sorted(OUT.glob("*.jsonl"), key=lambda p: (not p.name.startswith("hf_fp32"), p.name)):
        rows = [json.loads(line) for line in f.open(encoding="utf-8")]
        if not rows:
            print(f"{f.stem:24s} empty (run failed)")
            continue
        cer = np.array([r["cer"] for r in rows])
        rtf = sum(r["seconds"] for r in rows) / sum(r["audio_s"] for r in rows)
        line = f"{f.stem:24s} n={len(rows):3d} CER {cer.mean():.4f}  RTF {rtf:.2f}  median {np.median([r['seconds'] for r in rows]):.2f}s/clip"
        if f.stem.startswith("hf_fp32") and ref is None:
            ref = {r["clip"]: r for r in rows}
        elif ref:
            same = [r for r in rows if r["clip"] in ref]
            d = np.array([r["cer"] - ref[r["clip"]]["cer"] for r in same])
            ident = sum(r["hyp"] == ref[r["clip"]]["hyp"] for r in same)
            line += f"  dCER {d.mean():+.4f}  identical {ident}/{len(same)}"
        print(line)


def main() -> None:
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    e = sub.add_parser("export")
    e.add_argument("--fold", type=int, default=0)
    v = sub.add_parser("eval")
    v.add_argument("--variant", required=True, choices=["hf_fp32", "torch_int8", "ct2_int8", "onnx_int8"])
    v.add_argument("--fold", type=int, default=0)
    v.add_argument("--threads", type=int, default=0, help="0 = library default (all cores)")
    v.add_argument("--device", default="cpu", choices=["cpu", "cuda"])
    v.add_argument("--beams", type=int, default=BEAMS, help="1 = greedy")
    v.add_argument("--limit", type=int, default=0, help="first N clips only (smoke test)")
    v.add_argument("--mdsc", default=str(ROOT / "data" / "mdsc"))
    sub.add_parser("summary")
    a = ap.parse_args()
    if a.cmd == "export":
        export(a.fold)
    elif a.cmd == "eval":
        evaluate(a)
    else:
        summary()


if __name__ == "__main__":
    main()
