# Personalization roadmap

Goal: a recogniser that fits each user's own voice, not only "dysarthric speech in general".
Every voice with dysarthria fails in its own way (which consonants blur, which tones flatten),
so the end state is one shared model plus a small per-user part learned from that user.

## Where we are (2026-12-05)

- **General model.** Whisper-small fine-tuned on simulated speech plus 29 real patients. In 4-fold
  speaker- and text-disjoint cross-validation (`runs/cv_mdsc_base`), Mandarin CER fell from 0.750 to 0.159
  and STER from 0.101 to 0.006. English (TORGO) CER fell from 0.501 to 0.360.
- **STER fixed for Traditional text.** pypinyin's phrase dictionary is keyed on Simplified Chinese, so heteronyms in
  Traditional transcripts (樂, 覺, 調, 行) got default readings. That produced false tone errors (音樂/音了) and
  missed real ones (睡覺/睡腳). `metrics._syllables` now converts to Simplified before the lookup.
  Rescored CV result: STER 0.103 → 0.008 became 0.101 → 0.006 (−94%, previously −93%).
- **Per-tone profile.** `metrics.tone_confusion` counts (intended tone, recognised tone) on the
  same syllables STER scores. Standard Whisper's worst tone on MDSC was tone 3 (13 errors per 100, mostly
  heard as tone 4). This is the per-user signal personalization should track.
- **First personalization experiment.** `src/personalize.py`, leak test `src/test_personalize.py`.
  - Method: start from the CV fold model that never heard the patient, fine-tune on K of that patient's own
    clips, then score the same 20 held-out clips.
  - Leak guard: enrollment never contains a test clip or a test sentence.
  - Results (`runs/personalize/summary.json`), 420 clips, 21 patients, paired Wilcoxon against the CV model:

    | Enrollment clips | CER | Change | p | Patients better / worse |
    |---|---|---|---|---|
    | 10 (about 30 s) | 0.159 → 0.146 | −8% | 0.17 | 10 / 8 |
    | 40 | 0.159 → 0.119 | −25% | 2e-5 | 13 / 6 |
    | 150 | 0.159 → 0.084 | −47% | 1.6e-12 | 17 / 1 |

  - More enrollment helps steadily; 10 clips is not enough. STER did not change reliably
    (0.0058 → 0.0064 / 0.0087 / 0.0091, p ≥ 0.62): only 13 to 17 of 420 clips differ, because tone errors are
    already near zero after general fine-tuning.
  - Settings: full fine-tune, 5 epochs, lr 1e-5, batch 4. Not tuned. K = 150 needed
    `PYTORCH_CUDA_ALLOC_CONF=expandable_segments:True` to fit in 8 GB.

## What it takes to get there

1. **Know how much enrollment is enough.** K = 10 / 40 / 150 is done (above). 150 clips is far more than an app
   can ask for, so find the smallest K that keeps most of the gain. Then tune the epochs and learning rate on
   the MDSC dev enrollment split (2 speakers), and report once on the 6 test-enrollment speakers. Do not tune
   on the 21 CV patients.
2. **Make per-user adaptation cheap.** A full fine-tune is a 1 GB copy per user. Use a LoRA adapter on the
   decoder and the upper encoder layers (`peft`, not installed yet): a few MB per user, trained in about a minute
   on a GPU. Check that it matches the full fine-tune from step 1.
3. **Enrollment in the app.** A guided screen where the user reads 20 to 50 short prompts covering all four
   tones and common initials, about 2 to 5 minutes. Audio leaves the phone only with explicit consent, is used
   only to train that user's adapter, and can be deleted with the adapter.
4. **Learn from corrections.** When the user edits a caption, keep the (audio, corrected text) pair on the
   device. With opt-in, retrain the adapter periodically. Guard against drift: keep a frozen per-user test set
   and never ship an adapter that scores worse on it.
5. **Personal vocabulary.** Names, places and phrases the user says often, passed to Whisper as an initial
   prompt (contextual biasing). This needs no training and helps from day one.
6. **Serve adapters.** The backend loads the shared model once and swaps per-user adapters by user id.
   Adapters are stored encrypted, deleted on request, and never pooled across users without consent.
7. **Measure per user.** For each user, track CER, STER and the tone-confusion profile over time, before
   and after adaptation, on held-out prompts. Report per user, not only the mean, as the CV does.
8. **Clinical pilot.** Only real users can show whether personalization matters in daily use. Run a consented
   pilot with a hospital or therapy team, with STER as an objective measure of tone recovery.

## Open risks

- With 10 clips the gain is small and uneven (8 of 21 patients got worse); even at 150, 1 patient got worse. The adapter must be checked
  against a held-out set before use and fall back to the shared model.
- MDSC enrollment and test clips are device commands from the same session. Real enrollment happens on
  another day, with another microphone and different words. Measure that gap in the pilot.
