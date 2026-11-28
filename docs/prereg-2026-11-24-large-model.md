# Pre-registration: a larger Whisper on the same honest test

Written 2026-11-24, before any large-model result existed.

## Question

Does Whisper-large-v3-turbo (809M parameters), trained exactly like run A of
`docs/prereg-2026-11-23-mdsc-training.md`, lower CER and STER on held-out patients
compared with run A's Whisper-small?

## Run (fixed now)

`python scripts/train_big_gpu.py cv` on a GPU with at least 12 GB. Settings come from the
script's memory-based preset: init `openai/whisper-large-v3-turbo`, effective batch 16
(4 x 4), learning rate 5e-6, one epoch, AdamW (20 GB or more) or Adafactor (12-20 GB).
Corpora, sampling (`--per-speaker 400 --controls-per-speaker 60 --sim-n 500`), seed 0,
folds and the text-disjoint filter are identical to run A, so every clip is scored on the
same held-out patient by the same fold split.

No tone loss: run B showed it did not help.

## Measures

- Primary: mean per-clip CER on the 420 MDSC clips, large model vs run A; paired Wilcoxon.
- Secondary: STER on the same clips; TORGO CER and WER; per-severity breakdowns; the
  28-clip subset whose sentences are least like training.
- Stock comparisons: whisper-small (as in every earlier result) and stock large-v3-turbo.

## Reporting

Reported whichever way it comes out. If the large model is better, `--final` trains the
app model with the same settings; its expected accuracy is this cross-validated number.
