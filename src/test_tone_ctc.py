"""
Tests for the auxiliary tone loss (tone_ctc.py).

The loss must: read tones off the transcript the same way STER does, ignore
English rows, skip rows too long for their audio, and stay finite with a gradient.
Run: python test_tone_ctc.py   (or: pytest test_tone_ctc.py)
"""
from __future__ import annotations

import torch

from tone_ctc import MAX_FRAMES, N_TONES, ToneHead, encoder_frames, tone_ctc_loss, tone_targets


def test_tone_targets_read_pinyin_tones():
    assert tone_targets("買賣", "zh") == [3, 4]
    assert tone_targets("統一", "zh") == [3, 1]
    assert tone_targets("我的", "zh") == [3, 5]  # neutral tone maps to 5, as in STER


def test_tone_targets_empty_for_english():
    assert tone_targets("turn the volume up", "en") == []


def test_encoder_frames_follow_whisper_rate_and_cap():
    assert encoder_frames(16_000) == 50       # 1 s -> 50 encoder frames
    assert encoder_frames(8_000) == 25
    assert encoder_frames(1) == 1             # never zero
    assert encoder_frames(16_000 * 45) == MAX_FRAMES  # Whisper truncates at 30 s


def test_loss_is_finite_and_trains_the_head():
    torch.manual_seed(0)
    head = ToneHead(d_model=8)
    hidden = torch.randn(2, 40, 8)
    loss = tone_ctc_loss(head(hidden), [[3, 4], [1, 1, 2]], [40, 30])
    assert torch.isfinite(loss) and loss.item() > 0
    loss.backward()
    assert head.proj.weight.grad is not None and head.proj.weight.grad.abs().sum() > 0


def test_rows_without_tones_or_too_long_are_ignored():
    torch.manual_seed(0)
    head = ToneHead(d_model=8)
    hidden = torch.randn(3, 10, 8)
    logits = head(hidden)
    only_first = tone_ctc_loss(logits[:1], [[2, 3]], [10])
    mixed = tone_ctc_loss(logits, [[2, 3], [], [1] * 20], [10, 10, 5])  # English row, then 20 tones in 5 frames
    assert torch.allclose(only_first, mixed)


def test_no_tone_rows_gives_zero_with_grad():
    head = ToneHead(d_model=8)
    loss = tone_ctc_loss(head(torch.randn(2, 10, 8)), [[], []], [10, 10])
    assert loss.item() == 0.0
    loss.backward()  # must not raise: an all-English batch still steps the optimiser


def test_head_outputs_blank_plus_tones():
    assert ToneHead(d_model=8)(torch.randn(1, 4, 8)).shape == (1, 4, N_TONES + 1)


if __name__ == "__main__":
    tests = [v for k, v in sorted(globals().items()) if k.startswith("test_")]
    for t in tests:
        t()
        print(f"ok  {t.__name__}")
    print(f"{len(tests)} passed")
