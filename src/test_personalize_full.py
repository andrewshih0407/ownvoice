"""Enrollment must never leak a scored clip or a scored sentence. Run: python -m pytest test_personalize.py"""
from pathlib import Path

from personalize_full import enrollment

UTTS = [(f"DF0001_{i:03d}", Path(f"{i}.wav"), f"句子{i % 7}") for i in range(60)]


def test_no_scored_clip_or_sentence():
    eval_ids = {"DF0001_000", "DF0001_001"}
    texts = {"句子0", "句子1"}
    enr = enrollment(UTTS, eval_ids, texts, 40, seed=0)
    assert not {u[0] for u in enr} & eval_ids
    assert not {u[2] for u in enr} & texts


def test_smaller_k_is_prefix():
    assert enrollment(UTTS, set(), set(), 10, 0) == enrollment(UTTS, set(), set(), 40, 0)[:10]


def test_short_pool_returns_what_exists():
    assert len(enrollment(UTTS[:5], set(), set(), 40, 0)) == 5
