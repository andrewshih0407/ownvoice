"""
Train OwnVoice on a bigger GPU: a larger Whisper, the same honest evaluation, then a model for the app.

Picks settings from the GPU's memory, then runs, from src/:
  cv     4-fold speaker- and text-disjoint cross-validation (the accuracy number)
  final  one model trained on every patient, for the app (its accuracy is the cv number)
  all    cv, then the comparison table, then final

Works with NVIDIA (CUDA) and AMD (ROCm) builds of PyTorch; both appear as torch.cuda.
Pre-registered settings: docs/prereg-2026-11-24-large-model.md.

usage (from the repository root):
  python scripts/train_big_gpu.py all
  python scripts/train_big_gpu.py cv --dry-run      # print the commands only
"""
from __future__ import annotations

import argparse
import shutil
import subprocess
import sys
from dataclasses import dataclass
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "src"
TURBO_LOCAL = ROOT / "models" / "whisper-large-v3-turbo"  # shipped in the transfer folder; else downloaded


@dataclass(frozen=True)
class Preset:
    min_vram_gb: float
    init: str
    optim: str
    batch: int
    accum: int
    lr: float
    tag: str


def _turbo() -> str:
    return str(TURBO_LOCAL) if (TURBO_LOCAL / "config.json").is_file() else "openai/whisper-large-v3-turbo"


def presets() -> list[Preset]:
    """Largest first. Effective batch is 16 in every preset, as in every earlier run."""
    return [
        Preset(20, _turbo(), "adamw_torch", 4, 4, 5e-6, "turbo"),
        Preset(12, _turbo(), "adafactor", 4, 4, 5e-6, "turbo"),  # 16 GB cards, e.g. RX 7800 XT
        Preset(0, str(ROOT / "runs" / "asr_v1"), "adamw_torch", 8, 2, 1e-5, "small"),
    ]


def gpu() -> tuple[str, float, str]:
    import torch
    if not torch.cuda.is_available():
        raise SystemExit("No GPU visible to PyTorch. On AMD install the ROCm build of PyTorch (SETUP.md); "
                         "check with: python -c \"import torch; print(torch.cuda.is_available())\"")
    p = torch.cuda.get_device_properties(0)
    backend = f"ROCm {torch.version.hip}" if torch.version.hip else f"CUDA {torch.version.cuda}"
    return p.name, p.total_memory / 2**30, backend


def pick(vram_gb: float, force: str | None) -> Preset:
    options = presets()
    if force:
        return next(p for p in options if p.tag == force)
    return next(p for p in options if vram_gb >= p.min_vram_gb)


def common(p: Preset) -> list[str]:
    return ["--torgo", "../data/torgo", "--mdsc", "../data/mdsc", "--per-speaker", "400",
            "--controls-per-speaker", "60", "--sim-n", "500", "--epochs", "1",
            "--init", p.init, "--optim", p.optim, "--batch-size", str(p.batch), "--grad-accum", str(p.accum),
            "--lr", str(p.lr), "--workers", "2"]


def run(cmd: list[str], dry: bool) -> None:
    print("\n$ " + " ".join(cmd), flush=True)
    if not dry:
        subprocess.run(cmd, cwd=SRC, check=True)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("step", choices=["cv", "final", "all"])
    ap.add_argument("--model", choices=["turbo", "small"], default=None, help="override the memory-based choice")
    ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args()

    name, vram, backend = gpu()
    p = pick(vram, a.model)
    print(f"GPU: {name}, {vram:.1f} GB, {backend}\npreset: {p}")
    py = [sys.executable, "-X", "utf8"]
    cv_out = ROOT / "runs" / f"cv_mdsc_{p.tag}"

    if a.step in ("cv", "all"):
        # Stock whisper-small transcripts for the same clips are already in run A; reuse them.
        prior = ROOT / "runs" / "cv_mdsc_base" / "preds" / "stock.jsonl"
        if prior.is_file() and not a.dry_run:
            (cv_out / "preds").mkdir(parents=True, exist_ok=True)
            if not (cv_out / "preds" / "stock.jsonl").exists():
                shutil.copy(prior, cv_out / "preds" / "stock.jsonl")
        run(py + ["train_real_cv.py", *common(p), "--k", "4", "--eval-per-speaker", "20", "--out", str(cv_out)], a.dry_run)
        if (ROOT / "runs" / "cv_mdsc_base" / "preds").is_dir():
            run(py + ["compare_cv.py", "--runs", f"A={ROOT / 'runs' / 'cv_mdsc_base'}", f"{p.tag}={cv_out}",
                      "--out", str(cv_out / "compare.json")], a.dry_run)
    if a.step in ("final", "all"):
        run(py + ["train_real_cv.py", *common(p), "--final", "--out", str(ROOT / "runs" / f"final_{p.tag}")], a.dry_run)


if __name__ == "__main__":
    main()
