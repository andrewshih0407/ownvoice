"""
Auxiliary tone loss: make Whisper's encoder carry Mandarin tone.

Whisper's decoder chooses characters, and in Mandarin a character with the wrong tone
is a different character. If the encoder's output loses the pitch contour, the
decoder can only guess tone from context, which is what STER measures failing.

A small linear head reads the encoder's last hidden state and is trained with CTC to
emit the transcript's tone sequence (1-4, 5 = neutral; class 0 is the CTC blank),
alongside the usual transcription loss:

    loss = CE(transcript) + weight * CTC(tone sequence)

CTC needs only the ordered tone list, not where each syllable sits in time. Tones are
read with the same pinyin conversion STER uses (metrics._syllables), so the head
learns exactly what is scored. English rows have no tones and add nothing. The head
is used only in training and is removed before the model is saved: inference, the
API and every client are unchanged.
"""
from __future__ import annotations

import math

import torch

from metrics import _split_tone, _syllables

N_TONES = 5               # tones 1-4 and 5 (neutral); CTC class 0 is the blank
FRAMES_PER_SECOND = 50    # Whisper encoder: 100 mel frames/s, halved by the stride-2 conv
MAX_FRAMES = 1500         # Whisper's 30 s window


def tone_targets(text: str, language: str) -> list[int]:
    """The transcript's tone sequence, one entry per syllable; [] for non-Mandarin rows."""
    if language != "zh":
        return []
    return [int(_split_tone(s)[1]) for s in _syllables(text)]


def encoder_frames(n_samples: int, sr: int = 16_000) -> int:
    """Encoder frames that hold real audio (the rest of the 30 s window is padding)."""
    return min(MAX_FRAMES, max(1, math.ceil(n_samples / sr * FRAMES_PER_SECOND)))


class ToneHead(torch.nn.Module):
    """Linear map from encoder states to blank + tone logits."""

    def __init__(self, d_model: int) -> None:
        super().__init__()
        self.proj = torch.nn.Linear(d_model, N_TONES + 1)

    def forward(self, hidden: torch.Tensor) -> torch.Tensor:
        return self.proj(hidden)


def tone_ctc_loss(logits: torch.Tensor, tones: list[list[int]], frames: list[int]) -> torch.Tensor:
    """Mean CTC loss over the rows that have tones and enough frames to emit them.

    logits: (batch, time, N_TONES + 1). tones: per-row tone lists ([] = no tone target).
    frames: per-row count of encoder frames holding audio. A batch with no usable row
    returns a zero that still carries a gradient, so the optimiser step is unaffected.
    """
    keep = [i for i, t in enumerate(tones) if t and len(t) <= frames[i]]
    if not keep:
        return logits.sum() * 0.0
    dev = logits.device
    log_probs = torch.log_softmax(logits[keep].float(), dim=-1).transpose(0, 1)  # (time, batch, classes)
    targets = torch.tensor([x for i in keep for x in tones[i]], dtype=torch.long, device=dev)
    in_len = torch.tensor([min(frames[i], logits.shape[1]) for i in keep], dtype=torch.long, device=dev)
    tgt_len = torch.tensor([len(tones[i]) for i in keep], dtype=torch.long, device=dev)
    return torch.nn.functional.ctc_loss(log_probs, targets, in_len, tgt_len, blank=0,
                                        reduction="mean", zero_infinity=True)
