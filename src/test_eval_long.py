"""Long-speech metrics: loops, invented phrases, speaker bootstrap. Run: python -m pytest test_eval_long.py"""
import numpy as np

from eval_long import clip_metrics, cluster_boot, has_loop


def test_loop_needs_three_back_to_back():
    assert has_loop("turn on turn on turn on the light".split())
    assert not has_loop("turn on the light turn on".split())
    assert has_loop(list("开开开灯"))


def test_loop_in_reference_is_not_counted():
    assert not clip_metrics("no no no", "no no no", "en")["loop"]


def test_invented_phrase_is_a_run_of_insertions():
    m = clip_metrics("open the door", "open the big red old door", "en")
    assert m["ins"] == 3 and m["invented"]
    m = clip_metrics("open the door", "big open red the old door", "en")
    assert m["ins"] == 3 and not m["invented"]


def test_chinese_counts_characters():
    m = clip_metrics("打开空调", "打开客厅的空调", "zh")
    assert m["ref_units"] == 4 and m["ins"] == 3 and m["invented"]


def test_bootstrap_resamples_speakers():
    point, lo, hi = cluster_boot({"a": [0.0, 0.0], "b": [1.0, 1.0]}, np.mean, reps=500)
    assert point == 0.5 and lo == 0.0 and hi == 1.0
    assert cluster_boot({"a": [0.3], "b": [0.3]}, np.mean, reps=50) == (0.3, 0.3, 0.3)
