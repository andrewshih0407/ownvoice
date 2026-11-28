"""
Twenty-two acoustic features per clip, for dysarthria detection and (later) tracking.

Every feature is a number a clinician could recognise, so a change over time can be
read as "pitch range narrowed" or "pauses got longer", not as an opaque embedding.
Groups (motor-speech subsystems):

  pitch / prosody   f0_median_st, f0_sd_st, f0_range_st, f0_slope_abs, voiced_frac
  phonation         jitter_local, shimmer_local, hnr_db, cpps_db
  articulation      f1_sd, f2_sd, f2_slope_abs, spec_centroid, spec_flatness,
                    spec_flux, mfcc_delta
  timing            speech_rate, artic_rate, pause_ratio, pause_rate, pause_mean_s
  loudness          intensity_sd_db

Pitch is in semitones re 100 Hz so male and female voices share a scale for the
variability features; f0_median_st still differs by sex and is reported, not hidden.
Syllable counts come from the transcript (one Han character = one syllable), which
MDSC provides; an app would take them from the caption.

Praat (parselmouth) does pitch, voice quality, formants and intensity; librosa does
the spectral features and the silence split. Any feature that cannot be measured on
a clip (e.g. no voiced frames) is NaN and imputed later, never silently zero.
"""
from __future__ import annotations

import math
import re

import librosa
import numpy as np
import parselmouth
from parselmouth.praat import call

SR = 16_000
F0_FLOOR, F0_CEIL = 60.0, 500.0
TOP_DB = 30            # silence split: frames 30 dB under the clip's peak are silence
MIN_PAUSE_S = 0.15     # gaps shorter than this are stop closures, not pauses
HOP = 160              # 10 ms at 16 kHz

FEATURES = [
    "f0_median_st", "f0_sd_st", "f0_range_st", "f0_slope_abs", "voiced_frac",
    "jitter_local", "shimmer_local", "hnr_db", "cpps_db",
    "f1_sd", "f2_sd", "f2_slope_abs", "spec_centroid", "spec_flatness", "spec_flux", "mfcc_delta",
    "speech_rate", "artic_rate", "pause_ratio", "pause_rate", "pause_mean_s",
    "intensity_sd_db",
]
GROUPS = {
    "pitch": FEATURES[0:5], "phonation": FEATURES[5:9], "articulation": FEATURES[9:16],
    "timing": FEATURES[16:21], "loudness": FEATURES[21:22],
}
_HAN = re.compile(r"[㐀-䶿一-鿿豈-﫿]")


def _safe(fn, *args) -> float:
    try:
        v = float(fn(*args))
        return v if math.isfinite(v) else math.nan
    except Exception:
        return math.nan


def _pitch(snd: parselmouth.Sound) -> dict[str, float]:
    pitch = snd.to_pitch_ac(time_step=0.01, pitch_floor=F0_FLOOR, pitch_ceiling=F0_CEIL)
    f0 = pitch.selected_array["frequency"]
    voiced = f0 > 0
    out = {"voiced_frac": float(voiced.mean()) if len(f0) else math.nan}
    if voiced.sum() < 5:
        return out | {k: math.nan for k in ("f0_median_st", "f0_sd_st", "f0_range_st", "f0_slope_abs")}
    st = 12 * np.log2(f0[voiced] / 100.0)
    # slope only between ADJACENT voiced frames, so voicing breaks don't count as glides
    idx = np.flatnonzero(voiced)
    adj = np.diff(idx) == 1
    slopes = np.abs(np.diff(st))[adj] / 0.01
    p5, p95 = np.percentile(st, [5, 95])
    return out | {
        "f0_median_st": float(np.median(st)), "f0_sd_st": float(st.std()),
        "f0_range_st": float(p95 - p5),
        "f0_slope_abs": float(np.median(slopes)) if len(slopes) else math.nan,
    }


def _phonation(snd: parselmouth.Sound) -> dict[str, float]:
    pp = call(snd, "To PointProcess (periodic, cc)", F0_FLOOR, F0_CEIL)
    harm = snd.to_harmonicity_cc(time_step=0.01, minimum_pitch=F0_FLOOR)
    hv = harm.values[harm.values > -200]  # Praat marks unvoiced frames -200 dB
    cep = call(snd, "To PowerCepstrogram", F0_FLOOR, 0.002, 5000, 50)
    return {
        "jitter_local": _safe(call, pp, "Get jitter (local)", 0, 0, 0.0001, 0.02, 1.3),
        "shimmer_local": _safe(call, [snd, pp], "Get shimmer (local)", 0, 0, 0.0001, 0.02, 1.3, 1.6),
        "hnr_db": float(hv.mean()) if len(hv) else math.nan,
        "cpps_db": _safe(call, cep, "Get CPPS", "no", 0.02, 0.0005, F0_FLOOR, 330, 0.05,
                         "parabolic", 0.001, 0.05, "Straight", "Robust"),
    }


def _formants(snd: parselmouth.Sound) -> dict[str, float]:
    """F1/F2 spread and F2 movement over voiced frames: vowel space and articulator speed."""
    pitch = snd.to_pitch_ac(time_step=0.01, pitch_floor=F0_FLOOR, pitch_ceiling=F0_CEIL)
    fm = snd.to_formant_burg(time_step=0.01, max_number_of_formants=5, maximum_formant=5500)
    times = [pitch.get_time_from_frame_number(i + 1) for i, f in
             enumerate(pitch.selected_array["frequency"]) if f > 0]
    if len(times) < 5:
        return {"f1_sd": math.nan, "f2_sd": math.nan, "f2_slope_abs": math.nan}
    f1 = np.array([fm.get_value_at_time(1, t) for t in times])
    f2 = np.array([fm.get_value_at_time(2, t) for t in times])
    ok = np.isfinite(f1) & np.isfinite(f2)
    t = np.array(times)[ok]
    f1, f2 = f1[ok], f2[ok]
    adj = np.diff(t) < 0.0101
    slope = np.abs(np.diff(f2))[adj] / 0.01
    return {"f1_sd": float(f1.std()) if len(f1) > 4 else math.nan,
            "f2_sd": float(f2.std()) if len(f2) > 4 else math.nan,
            "f2_slope_abs": float(np.median(slope)) if len(slope) else math.nan}


def _timing(y: np.ndarray, n_syll: int) -> tuple[dict[str, float], np.ndarray]:
    iv = librosa.effects.split(y, top_db=TOP_DB, frame_length=400, hop_length=HOP)
    if len(iv) == 0:
        return {k: math.nan for k in FEATURES[16:21]}, y
    span = (iv[-1, 1] - iv[0, 0]) / SR
    speech = float(sum(e - s for s, e in iv)) / SR
    gaps = (iv[1:, 0] - iv[:-1, 1]) / SR
    pauses = gaps[gaps >= MIN_PAUSE_S]
    feats = {
        "speech_rate": n_syll / span if span > 0 and n_syll else math.nan,
        "artic_rate": n_syll / speech if speech > 0 and n_syll else math.nan,
        "pause_ratio": float(pauses.sum() / span) if span > 0 else math.nan,
        "pause_rate": float(len(pauses) / span) if span > 0 else math.nan,
        "pause_mean_s": float(pauses.mean()) if len(pauses) else 0.0,
    }
    return feats, y[iv[0, 0]:iv[-1, 1]]


def _spectral(y: np.ndarray) -> dict[str, float]:
    S = np.abs(librosa.stft(y, n_fft=512, hop_length=HOP))
    mfcc = librosa.feature.mfcc(S=librosa.amplitude_to_db(S ** 2 + 1e-10), sr=SR, n_mfcc=13)
    return {
        "spec_centroid": float(librosa.feature.spectral_centroid(S=S, sr=SR).mean()),
        "spec_flatness": float(librosa.feature.spectral_flatness(S=S).mean()),
        "spec_flux": float(librosa.onset.onset_strength(S=librosa.amplitude_to_db(S), sr=SR).mean()),
        "mfcc_delta": float(np.abs(librosa.feature.delta(mfcc[1:], mode="nearest")).mean())
        if mfcc.shape[1] >= 9 else math.nan,
    }


def extract(path: str, text: str) -> dict[str, float]:
    """All FEATURES for one clip. Raises only if the audio cannot be read."""
    y, _ = librosa.load(path, sr=SR, mono=True)
    n_syll = len(_HAN.findall(text))
    timing, core = _timing(y, n_syll)
    if len(core) < SR // 10:      # under 100 ms of speech: nothing reliable to measure
        core = y
    snd = parselmouth.Sound(core.astype(np.float64), sampling_frequency=SR)
    intensity = snd.to_intensity(minimum_pitch=F0_FLOOR).values.ravel()
    feats = {**_pitch(snd), **_phonation(snd), **_formants(snd), **_spectral(core), **timing,
             "intensity_sd_db": float(intensity.std()) if len(intensity) else math.nan}
    return {k: feats.get(k, math.nan) for k in FEATURES}
