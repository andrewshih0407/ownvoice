#!/usr/bin/env bash
# Model follow-ups queued 2026-12-22, shortest first, one GPU job at a time (8 GB GPU, 15 GB RAM).
# Every step can resume after a crash, so each is retried after an out-of-memory crash.
#   1. English enrollment curve (TORGO, holdout fallback)                       ~1 h
#   2. Cross-fit fallback on MDSC: lr from {2e-4, 5e-4} on 3 tuning patients    ~2-3 h
#   3. whisper-large-v3-turbo + LoRA (r=32, lr 3e-4, fixed before results): 4-fold speaker- and
#      text-disjoint CV with the same data settings as runs/cv_mdsc_base, then the long-speech eval   ~8-10 h
# usage (repository root): bash scripts/run_model_queue.sh   [PY=path/to/python3.11]
set -u
cd "$(dirname "$0")/../src"
PY=${PY:-py -3.11}
export PYTHONIOENCODING=utf-8

retry() {  # retry "<log>" cmd...: up to 10 attempts, 2 min apart
  local log=$1; shift
  for i in $(seq 1 10); do
    "$@" >> "$log" 2>&1 && { echo "$(date) ok: $*"; return 0; }
    echo "$(date) attempt $i failed: $*"; sleep 120
  done
  echo "$(date) GAVE UP: $*"; return 1
}

mkdir -p ../runs/enroll_lora_torgo ../runs/enroll_lora_crossfit ../runs/cv_turbo_lora/preds ../runs/eval_long_turbo/preds
retry ../runs/enroll_lora_torgo/run.log $PY enroll_lora.py curve --corpus torgo --out ../runs/enroll_lora_torgo
retry ../runs/enroll_lora_crossfit/run.log $PY enroll_lora.py curve --fallback crossfit --tune-lrs 2e-4 5e-4 \
  --ns 10 20 50 --out ../runs/enroll_lora_crossfit

# stock whisper-small transcripts of the same clips already exist; reuse them
[ -f ../runs/cv_turbo_lora/preds/stock.jsonl ] || cp ../runs/cv_mdsc_base/preds/stock.jsonl ../runs/cv_turbo_lora/preds/
retry ../runs/cv_turbo_lora/train.log $PY train_real_cv.py --torgo ../data/torgo --mdsc ../data/mdsc --k 4 \
  --per-speaker 400 --controls-per-speaker 60 --sim-n 500 --eval-per-speaker 20 --epochs 1 \
  --init ../models/whisper-large-v3-turbo --lora-rank 32 --lr 3e-4 --batch-size 2 --grad-accum 8 \
  --out ../runs/cv_turbo_lora
[ -f ../runs/eval_long_turbo/preds/stock.jsonl ] || cp ../runs/eval_long/preds/stock.jsonl ../runs/eval_long_turbo/preds/
retry ../runs/eval_long_turbo/run.log $PY eval_long.py --cv ../runs/cv_turbo_lora --out ../runs/eval_long_turbo
echo "$(date) queue finished"
