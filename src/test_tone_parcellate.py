"""Model-free checks for tone_parcellate.py: intended tones and contour features.

run: cd src && python test_tone_parcellate.py
"""
import numpy as np

from tone_parcellate import N_POINTS, add_context, contour_features, intended_tones


def test_sandhi() -> None:
    assert intended_tones("你好")[1] == [2, 3]                 # pypinyin two-syllable 3-3
    assert intended_tones("我很好")[1:] == ([2, 2, 3], [True, True, False])  # run rule
    assert intended_tones("不是")[1] == [2, 4]                 # 不 before tone 4
    assert intended_tones("一起去")[1] == [4, 3, 4]            # 一 before tone 3
    assert intended_tones("打開客廳的燈")[1] == [3, 1, 4, 1, 5, 1]   # neutral 的 = 5
    assert intended_tones("打開TV") is None                    # non-Han: skipped, not guessed
    assert intended_tones("綠色")[0] == ["lv", "se"]


def test_contours() -> None:
    med = 200.0
    rising = 200 * 2 ** (np.linspace(-2, 4, 30) / 12)          # tone-2-like: +6 st
    f = contour_features(rising, med, 0.3)
    assert f is not None and abs(f["slope"] - 6) < 0.01 and abs(f["c0"] + 2) < 0.01
    assert len([k for k in f if k.startswith("c") and k[1:].isdigit()]) == N_POINTS
    # unvoiced frames inside the syllable are skipped, not read as 0 Hz
    gappy = rising.copy()
    gappy[10:14] = 0
    assert abs(contour_features(gappy, med, 0.3)["slope"] - 6) < 0.01
    # unmeasurable: too few voiced frames
    assert contour_features(np.array([0, 0, 0, 210, 0, 0, 0, 0.0]), med, 0.08) is None


def test_context() -> None:
    sylls = [{"level": 2.0}, {"level": -4.0}, {"level": None}, {"level": 1.0}]
    add_context(sylls)
    assert sylls[1]["ctx_level"] == 2.0 and sylls[1]["rel_level"] == -6.0
    assert sylls[3]["ctx_level"] == 1.0 and "ctx_level" not in sylls[2]


if __name__ == "__main__":
    for t in (test_sandhi, test_contours, test_context):
        t()
        print("ok ", t.__name__)
