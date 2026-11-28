"""
Acoustic tone parcellation: cut Mandarin speech into syllables and measure the tone
each syllable was PRODUCED with, separately from the tone the text says it should have.

STER (metrics.py) asks "did the caption get the character right?" and reads tones from
text on both sides. This module asks a different question, "did the speaker produce
the tone?", from the audio. It is a new metric and leaves STER untouched, so earlier
results stay comparable.

Pipeline per clip:
  1. intended tones   pypinyin with tone sandhi (一, 不, two-syllable 3-3), plus the run
                      rule: in a run of tone-3 syllables every one but the last becomes
                      tone 2. Syllables changed by the run rule carry sandhi=True so an
                      analysis can drop them.
  2. syllable spans   CTC forced alignment of the toneless pinyin (torchaudio MMS_FA),
                      one span per character, with the aligner's mean token probability.
  3. F0 contour       Praat autocorrelation pitch, 10 ms, in semitones re the SPEAKER's
                      median F0 (so level is relative to that voice, range is preserved).
  4. per syllable     10-point contour over the voiced frames, slope, curvature, voiced
                      fraction, duration, and the neighbours' mean level (tone 3 is
                      'low' relative to its context, not in absolute terms).

The classifier and the intact/degraded/confused labels live in analyze_tones_mdsc.py.
"""
from __future__ import annotations

import math
import re
from dataclasses import dataclass

import numpy as np

SR = 16_000
F0_FLOOR, F0_CEIL = 60.0, 500.0
N_POINTS = 10
MIN_VOICED_FRAMES = 5
MIN_VOICED_FRAC = 0.3
_HAN = re.compile(r"^[㐀-䶿一-鿿豈-﫿]+$")

CONTOUR = [f"c{i}" for i in range(N_POINTS)]
SHAPE = ["slope", "curve", "level", "range", "ctx_level", "dur", "voiced_frac", "rel_level"]


# ------------------------------------------------------------ intended tones (model-free)

def intended_tones(text: str) -> tuple[list[str], list[int], list[bool]] | None:
    """(toneless pinyin, surface tones 1-5, sandhi flags), one per character; None if not all Han."""
    from pypinyin import Style, lazy_pinyin

    if not _HAN.match(text):
        return None
    toned = lazy_pinyin(text, style=Style.TONE3, neutral_tone_with_five=True, tone_sandhi=True)
    bare = lazy_pinyin(text, style=Style.NORMAL)
    if len(toned) != len(text) or len(bare) != len(text) or not all(s[-1].isdigit() for s in toned):
        return None
    tones = [int(s[-1]) for s in toned]
    flags = [False] * len(tones)
    i = 0
    while i < len(tones):
        j = i
        while j < len(tones) and tones[j] == 3:
            j += 1
        for k in range(i, j - 1):          # every tone 3 but the last in the run
            tones[k], flags[k] = 2, True
        i = max(j, i + 1)
    return bare, tones, flags


# ------------------------------------------------------------ contour features (model-free)

def speaker_median_hz(f0s: list[np.ndarray]) -> float:
    voiced = np.concatenate([f[f > 0] for f in f0s]) if f0s else np.array([])
    return float(np.median(voiced)) if len(voiced) else math.nan


def contour_features(f0_hz: np.ndarray, spk_median_hz: float, dur_s: float) -> dict[str, float] | None:
    """Features of one syllable's F0 frames (0 = unvoiced). None when unmeasurable."""
    voiced = f0_hz > 0
    if voiced.sum() < MIN_VOICED_FRAMES or voiced.mean() < MIN_VOICED_FRAC:
        return None
    st = 12 * np.log2(f0_hz[voiced] / spk_median_hz)
    x = np.flatnonzero(voiced).astype(float)
    x = (x - x[0]) / max(x[-1] - x[0], 1.0)            # 0..1 over the voiced stretch
    pts = np.interp(np.linspace(0, 1, N_POINTS), x, st)
    curve = float(np.polyfit(x, st, 2)[0]) if len(st) >= 3 else 0.0
    return {**{f"c{i}": float(v) for i, v in enumerate(pts)},
            "slope": float(pts[-1] - pts[0]), "curve": curve, "level": float(st.mean()),
            "range": float(st.max() - st.min()), "dur": float(dur_s), "voiced_frac": float(voiced.mean())}


def add_context(sylls: list[dict]) -> None:
    """ctx_level = mean level of the measurable neighbours; rel_level = own level minus it."""
    for i, s in enumerate(sylls):
        if s.get("level") is None:
            continue
        nb = [sylls[j]["level"] for j in (i - 1, i + 1)
              if 0 <= j < len(sylls) and sylls[j].get("level") is not None]
        s["ctx_level"] = float(np.mean(nb)) if nb else s["level"]
        s["rel_level"] = s["level"] - s["ctx_level"]


# ------------------------------------------------------------ audio (model-backed)

@dataclass
class Aligner:
    model: object
    tokenizer: object
    aligner: object
    device: str

    @classmethod
    def load(cls, device: str | None = None) -> "Aligner":
        import torch
        from torchaudio.pipelines import MMS_FA

        device = device or ("cuda" if torch.cuda.is_available() else "cpu")
        return cls(MMS_FA.get_model(with_star=False).to(device).eval(),
                   MMS_FA.get_tokenizer(), MMS_FA.get_aligner(), device)

    def spans(self, y: np.ndarray, words: list[str]) -> list[tuple[float, float, float]]:
        """(start_s, end_s, mean token probability) per word."""
        import torch

        wav = torch.from_numpy(y).float().unsqueeze(0).to(self.device)
        with torch.inference_mode():
            emission, _ = self.model(wav)
        token_spans = self.aligner(emission[0], self.tokenizer(words))
        sec_per_frame = y.shape[0] / emission.shape[1] / SR
        return [(ts[0].start * sec_per_frame, ts[-1].end * sec_per_frame,
                 float(np.mean([t.score for t in ts]))) for ts in token_spans]


def f0_track(y: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """(times_s, f0_hz) at 10 ms; 0 = unvoiced."""
    import parselmouth

    pitch = parselmouth.Sound(y.astype(np.float64), sampling_frequency=SR).to_pitch_ac(
        time_step=0.01, pitch_floor=F0_FLOOR, pitch_ceiling=F0_CEIL)
    return pitch.xs(), pitch.selected_array["frequency"]


def parcellate(y: np.ndarray, text: str, aligner: Aligner, f0: tuple[np.ndarray, np.ndarray],
               spk_median_hz: float) -> list[dict] | None:
    """One dict per syllable: character, intended tone, span, alignment score, contour features."""
    it = intended_tones(text)
    if it is None:
        return None
    bare, tones, flags = it
    times, hz = f0
    out = []
    for i, ((t0, t1, score), ch) in enumerate(zip(aligner.spans(y, bare), text)):
        sel = (times >= t0) & (times < t1)
        feats = contour_features(hz[sel], spk_median_hz, t1 - t0)
        out.append({"idx": i, "char": ch, "pinyin": bare[i], "tone": tones[i], "sandhi": flags[i],
                    "start": t0, "end": t1, "align_p": score, "measurable": feats is not None,
                    **(feats or {"level": None})})
    add_context(out)
    return out
