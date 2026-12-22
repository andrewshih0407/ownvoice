"""Enrollment validation split and fallback rule. Run: python -m pytest test_enroll_lora.py"""
from pathlib import Path

import pytest

from enroll_lora import crossfit_parts, enrollment_pool, keep_adapter, split_val


def test_crossfit_covers_every_item_once():
    parts = crossfit_parts(list(range(10)))
    assert len(parts) == 3 and sorted(x for p in parts for x in p) == list(range(10))
    with pytest.raises(ValueError):
        crossfit_parts([1, 2])


def test_pool_drops_test_clips_and_test_texts():
    utts = [("a", Path("a.wav"), "Open the door."), ("b", Path("b.wav"), "open the door"),
            ("c", Path("c.wav"), "close it"), ("d", Path("d.wav"), "hello")]
    pool = enrollment_pool(utts, [utts[0], utts[3]], "en")
    assert [u[0] for u in pool] == ["c"]


def test_val_is_disjoint_and_sized():
    train, val = split_val(list(range(10)))
    assert len(val) == 2 and len(train) == 8 and not set(train) & set(val)
    train, val = split_val(list(range(100)))
    assert len(val) == 20 and sorted(train + val) == list(range(100))


def test_split_is_deterministic():
    assert split_val(list(range(50)), seed=0) == split_val(list(range(50)), seed=0)


def test_too_few_recordings():
    with pytest.raises(ValueError):
        split_val([1, 2])


def test_fallback_keeps_adapter_only_when_strictly_better():
    assert keep_adapter(0.20, 0.10)
    assert not keep_adapter(0.10, 0.10)
    assert not keep_adapter(0.0, 0.0)
    assert not keep_adapter(0.10, 0.30)
