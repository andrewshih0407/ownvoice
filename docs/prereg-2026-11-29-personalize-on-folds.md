# Pre-registration: per-patient adapters on top of the shared MDSC model

Written 2026-11-29 by Alex, before any result on these bases existed. Extends the
pre-registration in the `src/personalize.py` docstring (2026-11-28, base `asr_v1`).

## Question

Andrew's cross-validated MDSC models (`train_real_cv.py`, run A of
`prereg-2026-11-23-mdsc-training.md`) reach CER 0.159 on patients they never heard. Does a
small LoRA adapter trained on 40 of a patient's own recordings still lower CER and STER on
top of that shared model?

## Bases

Each patient's base is **the fold model that held that patient out** (`--fold-models`, read
from the run's `folds.json`). The base has never heard the patient, and its text filter
already removed that patient's test sentences from training. Andrew's `--final` model is
never used: it trained on every patient, including the test clips.

## Design (identical to the asr_v1 run unless stated)

- Test clips: the published 20 per patient (seed 0). Enrollment pool: the patient's other
  usable clips minus any clip saying one of their test sentences.
- K ∈ {0, 10, 40, 160}; seed 0 first, then seeds 1–2 if time allows. A patient's score is the
  mean over every seed run.
- LoRA r 32, alpha 64, q/k/v/out_proj; batch 8; 10 epochs, 20–250 steps; app decoding.
- Learning rate: re-chosen with the same rule (3e-4 vs 1e-3 at K=40, lowest mean CER) on the
  same 3 tuning patients, because the base changed. Tuning patients are excluded from the
  headline.
- Control: K=40 from another patient **held out in the same fold** (same severity band when
  possible), so the base never heard the donor either.

## Measures

- **Headline:** on the 18 headline patients, per-patient mean CER at K=40 vs K=0, paired
  Wilcoxon across patients; same for STER; Holm across the two.
- **Control:** own K40 vs other-patient K40, Wilcoxon across the 18.
- **Positive control (checked first):** K=0 is Andrew's fold model decoded by our code. Its mean
  CER over all 21 patients should match his reported cv CER (0.159) within 0.02. If not, stop
  and find the decoding or data mismatch before reading any adapter result.
- Secondary: the K curve; gain by severity band. Exploratory: this run vs the asr_v1 run (which
  base benefits more from personalization).

## Reporting

Reported whichever way it comes out. "The adapter adds little on top of the shared model" is a
product decision (skip the 40-sentence onboarding step), not a failure.

Caveats as in the asr_v1 run: closed-vocabulary smart-home commands, likely one recording
session per patient, 20 test clips per patient.
