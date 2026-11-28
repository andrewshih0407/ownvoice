# Pre-registration: training on real Mandarin patients, with and without a tone loss

Written 2026-11-23, before either run produced a result.

## Question

1. Does adding real Mandarin dysarthric speech (MDSC / AISHELL-6B) to training lower
   character error (CER) and tone error (STER) on Mandarin patients the model never heard?
2. Does an auxiliary tone loss on the encoder (`src/tone_ctc.py`) lower STER further?

## Runs (both fixed now, no others will be tried before reporting)

| run | output | change |
|---|---|---|
| A, real data | `runs/cv_mdsc_base` | MDSC + TORGO + simulated, as `runs/real_cv` |
| B, real data + tone loss | `runs/cv_mdsc_tone` | run A plus `--tone-weight 0.3` (tone head learning rate 1e-3) |

Shared settings: `--torgo ../data/torgo --mdsc ../data/mdsc --k 4 --per-speaker 400
--controls-per-speaker 60 --sim-n 500 --eval-per-speaker 20 --batch-size 8 --grad-accum 2
--epochs 1`, init `runs/asr_v1`, seed 0. Folds are speaker-disjoint across both corpora and
text-disjoint (no training clip says any test transcript).

## Test set

20 clips per dysarthric speaker, drawn with seed 0 exactly as `src/eval_mdsc.py` drew them
for the published 2026-10-20 result: 420 MDSC clips from 21 speakers, 160 TORGO clips from 8.
Each clip is scored only by the fold model that held its speaker out.

## Measures

- Primary: mean per-clip CER on MDSC, run A vs stock Whisper and vs the published model
  (`runs/asr_v1`); paired Wilcoxon over clips.
- Secondary: mean per-clip STER on MDSC, same comparisons and test; run B vs run A on STER
  and CER, same test; TORGO CER and WER; per-severity (mild / moderate / severe) breakdowns.
- Everything else is exploratory.

## Reporting

Both runs are reported, whichever is better. Picking the better of two runs on the same
test set is a small selection effect, and it will be stated next to any number quoted from
the better run.
