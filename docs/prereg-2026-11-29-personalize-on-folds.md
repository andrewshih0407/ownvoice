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

## Amendment 1 (2026-11-29, 13:00, before any adapter was trained on a fold model)

The positive control failed: our k0 decode of the fold models gave mean CER 0.1895, not 0.159.
The cause is the decoding, not the weights. Andrew's predictions came from the transformers
5.14.1 ASR pipeline, which used `num_beams=5`; `personalize.py` decodes greedily (the
pre-registered app decoding, used for every stage 1–3 number). Decoding his fold models with
`num_beams=5` reproduces his predictions on 840/840 clips (base and tone runs) and his CER
exactly (0.1587). Greedy gives 0.1895. Andrew confirmed independently that the hashes match and
that fold 0 re-decodes to his predictions byte for byte. Details: the run log, sections
"Tone fold models: k0 decode check" and "Cause of the positive-control gap".

Change: the positive-control reference becomes the greedy reproduction, **0.1895 ± 0.02**, and
stage 4 keeps greedy decoding, so it uses the same decoding as stages 1–3 and the app. Nothing
else changes. The headline (own K40 vs K0, both greedy on the same base) is unaffected by the
choice of decoder, because both arms share it.

Reporting: quote Andrew's shared model as 0.1895 greedy / 0.1587 beam-5 when comparing it with
adapter results, never 0.159 next to a greedy adapter number. Exploratory, if time allows:
decode the stage-4 K0 and own-K40 models with `num_beams=5` too.

## Exploratory addition (2026-11-29, 14:00, before any stage-4 adapter result was read)

`personalize.py --num-beams 5` (default 1 = greedy, unchanged). After the pre-registered stage 4
finishes, rerun K0, own K40 and other K40 (seed 0, the lr stage 4 chose) on the fold bases
with 5 beams into `runs/personalize_folds_beam5`. Question: does the adapter's gain survive
the stronger decoder that reproduces Andrew's 0.1587? Exploratory: reported beside the greedy
headline, never in place of it.
