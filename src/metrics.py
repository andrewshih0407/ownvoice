"""
Evaluation metrics for Mandarin dysarthric speech restoration.

Metric choice matters here and differs from the English dysarthria literature:

  CER (character error rate) is the primary metric, not WER. Written Chinese has
  no word delimiters, so WER depends entirely on an arbitrary segmenter and is
  not comparable across papers.

  TER (tone error rate) is the metric that captures the Mandarin-specific
  problem and does not appear in the English dysarthria literature at all.
  Mandarin tone is lexically contrastive: if a restoration outputs the right
  syllable with the wrong tone, it has produced A DIFFERENT WORD, not an accent.
  A system can post a respectable CER while being clinically unusable because
  its tones are wrong, so TER must be reported alongside CER.

  STER (segmental TER) reports tone errors only on syllables whose
  initial+final were recognized correctly — isolating tone modelling from
  segmental recognition. Without this split you cannot tell whether the model
  is mishearing the syllable or mishearing the tone.

STER ALIGNMENT — fixed, and worth knowing why
---------------------------------------------
STER originally paired syllables BY POSITION (``zip``). A single insertion or
deletion shifted the hypothesis, so every syllable after it compared against the
wrong reference position, failed the segment-equality guard, and dropped
silently out of the denominator:

    我要買東西 -> 我要賣東西     STER 0.200   correct
    我要買東西 -> 我就要賣東西   STER 0.000   WRONG, the tone error vanished

That made STER under-report tone errors, and under-report *more* on worse
transcripts (which contain more length mismatches) — biasing any
baseline-vs-tuned comparison in an uncontrolled direction.

It now aligns with edit distance on the SEGMENTS before comparing tones, so
tone differences cannot perturb the alignment and every segmentally-correct
syllable is counted wherever it lands. See ``_align_indices`` and ``_ster``.

STER SAME-CHARACTER FALSE ERRORS — fixed 2026-11-26
---------------------------------------------------
Tones come from pypinyin's dictionary, not from audio, and pypinyin gives some
characters a tone that depends on their neighbours. The big one is 一 (yi1 /
yi2 / yi4 by the next syllable). When a transcript has 一 right but its
neighbour wrong, the same correct character got a different dictionary tone
and STER counted a tone error that never happened:

    一起去 -> 一些去    一 is yi4 in the reference, yi1 in the hypothesis

On the 2026-10-20 MDSC run this was 4 of 144 OwnVoice tone errors (3%) and 3
of 154 stock Whisper ones (2%): patients' STER 0.121 -> 0.117 (stock) and
0.089 -> 0.084 (OwnVoice), recomputed with summarize_mdsc.py --rescore. (An
early estimate of 21% / 10% skipped the scoring normalisation and was wrong.)
A tone error now requires the aligned characters to differ: the same character
cannot be a wrong word. TER and the syllable error rate are unchanged.

CER was never affected: jiwer aligns properly.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, asdict

import jiwer
import zhconv
from pypinyin import Style, lazy_pinyin

# Neutral tone in pypinyin's TONE3 style is rendered without a digit; map to 5
# per standard convention so alignment lengths stay consistent.
_NEUTRAL = "5"


def _syllables(text: str) -> list[str]:
    """Chinese text -> pinyin syllables with explicit tone digits (e.g. ma1).

    pypinyin's phrase dictionary is keyed on Simplified characters, so the project's
    Traditional transcripts fell back to single-character defaults for heteronyms:
    空調 kong1 diao4, 音樂 yin1 le4, 睡覺 shui4 jue2. Converting first gives the
    readings the speaker meant (tiao2, yue4, jiao4). Conversion is character-for-
    character, so the syllables still line up with _han_chars(text).
    """
    out = []
    for syl in lazy_pinyin(zhconv.convert(text, "zh-cn"), style=Style.TONE3, errors="ignore"):
        if not syl:
            continue
        out.append(syl if syl[-1].isdigit() else syl + _NEUTRAL)
    return out


# CJK Unified Ideographs, Extension A, and Compatibility Ideographs: the
# characters pypinyin turns into one syllable each.
_HAN = re.compile(r"[㐀-䶿一-鿿豈-﫿]")


def _han_chars(text: str) -> list[str]:
    """The Chinese characters of `text`, in order; one per syllable from _syllables."""
    return _HAN.findall(text)


def _split_tone(syl: str) -> tuple[str, str]:
    """'zhong1' -> ('zhong', '1')"""
    return syl[:-1], syl[-1]


def _levenshtein_ops(ref: list, hyp: list) -> tuple[int, int, int, int]:
    """Return (substitutions, deletions, insertions, ref_len) via edit distance."""
    n, m = len(ref), len(hyp)
    # dp[i][j] = (cost, sub, del, ins)
    dp = [[(0, 0, 0, 0)] * (m + 1) for _ in range(n + 1)]
    for i in range(1, n + 1):
        dp[i][0] = (i, 0, i, 0)
    for j in range(1, m + 1):
        dp[0][j] = (j, 0, 0, j)

    for i in range(1, n + 1):
        for j in range(1, m + 1):
            if ref[i - 1] == hyp[j - 1]:
                dp[i][j] = dp[i - 1][j - 1]
                continue
            c_sub, c_del, c_ins = dp[i - 1][j - 1], dp[i - 1][j], dp[i][j - 1]
            best = min(c_sub[0], c_del[0], c_ins[0]) + 1
            if c_sub[0] <= c_del[0] and c_sub[0] <= c_ins[0]:
                dp[i][j] = (best, c_sub[1] + 1, c_sub[2], c_sub[3])
            elif c_del[0] <= c_ins[0]:
                dp[i][j] = (best, c_del[1], c_del[2] + 1, c_del[3])
            else:
                dp[i][j] = (best, c_ins[1], c_ins[2], c_ins[3] + 1)

    _, sub, dele, ins = dp[n][m]
    return sub, dele, ins, n


def _rate(sub: int, dele: int, ins: int, ref_len: int) -> float:
    return (sub + dele + ins) / ref_len if ref_len else 0.0


def _align_indices(ref: list, hyp: list) -> list[tuple[int | None, int | None, str]]:
    """Edit-distance alignment returning (ref_idx, hyp_idx, op) triples.

    op is one of "match", "sub", "del", "ins". This is what STER needs and what
    positional ``zip`` could not provide: with ``zip``, a single insertion
    shifted every later syllable against the wrong reference position, so those
    syllables failed the segment-equality guard and dropped silently out of the
    denominator — hiding real tone errors.
    """
    n, m = len(ref), len(hyp)
    dp = [[0] * (m + 1) for _ in range(n + 1)]
    for i in range(n + 1):
        dp[i][0] = i
    for j in range(m + 1):
        dp[0][j] = j
    for i in range(1, n + 1):
        for j in range(1, m + 1):
            cost = 0 if ref[i - 1] == hyp[j - 1] else 1
            dp[i][j] = min(
                dp[i - 1][j - 1] + cost, dp[i - 1][j] + 1, dp[i][j - 1] + 1
            )

    i, j = n, m
    out: list[tuple[int | None, int | None, str]] = []
    while i > 0 or j > 0:
        if i > 0 and j > 0:
            cost = 0 if ref[i - 1] == hyp[j - 1] else 1
            if dp[i][j] == dp[i - 1][j - 1] + cost:
                out.append((i - 1, j - 1, "match" if cost == 0 else "sub"))
                i, j = i - 1, j - 1
                continue
        if i > 0 and dp[i][j] == dp[i - 1][j] + 1:
            out.append((i - 1, None, "del"))
            i -= 1
            continue
        out.append((None, j - 1, "ins"))
        j -= 1
    out.reverse()
    return out


def _tone_pairs(
    ref_syl: list[str],
    hyp_syl: list[str],
    ref_chars: list[str] | None = None,
    hyp_chars: list[str] | None = None,
) -> list[tuple[str, str]]:
    """Return (ref tone, hyp tone) for each ALIGNED, segmentally-correct syllable.

    Alignment runs on the SEGMENTS (initial+final) rather than whole syllables,
    so a tone difference cannot perturb the alignment itself — mai3 and mai4
    align as the same segment "mai", and only then are their tones compared.
    That is exactly the population STER is defined over.

    With the characters behind each syllable, a tone difference on the SAME
    character is not an error: it is pypinyin reading one character differently
    in two contexts (see the module docstring). The characters are used only
    when they line up one-to-one with the syllables; otherwise every tone
    difference counts, as before.
    """
    ref_pairs = [_split_tone(s) for s in ref_syl]
    hyp_pairs = [_split_tone(s) for s in hyp_syl]
    ref_segs = [p[0] for p in ref_pairs]
    hyp_segs = [p[0] for p in hyp_pairs]
    use_chars = (
        ref_chars is not None
        and hyp_chars is not None
        and len(ref_chars) == len(ref_syl)
        and len(hyp_chars) == len(hyp_syl)
    )

    pairs = []
    for i, j, op in _align_indices(ref_segs, hyp_segs):
        if op != "match" or i is None or j is None:
            continue
        rt, ht = ref_pairs[i][1], hyp_pairs[j][1]
        if use_chars and ref_chars[i] == hyp_chars[j]:
            ht = rt  # same character read two ways: not an error
        pairs.append((rt, ht))
    return pairs


def _ster(
    ref_syl: list[str],
    hyp_syl: list[str],
    ref_chars: list[str] | None = None,
    hyp_chars: list[str] | None = None,
) -> tuple[int, int]:
    """Return (wrong_tone, matched) over the population _tone_pairs defines."""
    pairs = _tone_pairs(ref_syl, hyp_syl, ref_chars, hyp_chars)
    return sum(r != h for r, h in pairs), len(pairs)


def tone_confusion(pairs: list[tuple[str, str]]) -> dict[tuple[str, str], int]:
    """Count (intended tone, recognised tone) over STER's population for many pairs.

    Rows are what the speaker meant (from the reference), so per-tone error rates and
    which tone each one drifts to (e.g. tone 3 heard as 2) can be read per speaker.
    """
    counts: dict[tuple[str, str], int] = {}
    for ref, hyp in pairs:
        for k in _tone_pairs(_syllables(ref), _syllables(hyp), _han_chars(ref), _han_chars(hyp)):
            counts[k] = counts.get(k, 0) + 1
    return counts


@dataclass
class Scores:
    cer: float
    ter: float
    ster: float
    syllable_er: float
    n_ref_chars: int
    n_ref_syllables: int

    @property
    def intelligibility(self) -> float:
        """Headline percentage, defined as 1 - CER. Report TER next to it."""
        return max(0.0, 1.0 - self.cer) * 100.0

    def as_dict(self) -> dict:
        d = asdict(self)
        d["intelligibility_pct"] = round(self.intelligibility, 2)
        return d


def score(reference: str, hypothesis: str) -> Scores:
    """Score one Mandarin reference/hypothesis pair.

    Args:
        reference: ground-truth Chinese text.
        hypothesis: ASR or restored-speech transcription.
    """
    ref_chars = [c for c in reference if not c.isspace()]
    hyp_chars = [c for c in hypothesis if not c.isspace()]
    cer = (
        jiwer.cer("".join(ref_chars), "".join(hyp_chars))
        if ref_chars
        else 0.0
    )

    ref_syl, hyp_syl = _syllables(reference), _syllables(hypothesis)
    syl_er = _rate(*_levenshtein_ops(ref_syl, hyp_syl))

    ref_tones = [_split_tone(s)[1] for s in ref_syl]
    hyp_tones = [_split_tone(s)[1] for s in hyp_syl]
    ter = _rate(*_levenshtein_ops(ref_tones, hyp_tones))

    # STER over ALIGNED segmentally-correct syllables (see _ster).
    wrong_tone, matched = _ster(
        ref_syl, hyp_syl, _han_chars(reference), _han_chars(hypothesis)
    )
    ster = wrong_tone / matched if matched else 0.0

    return Scores(
        cer=cer,
        ter=ter,
        ster=ster,
        syllable_er=syl_er,
        n_ref_chars=len(ref_chars),
        n_ref_syllables=len(ref_syl),
    )


def score_corpus(pairs: list[tuple[str, str]]) -> Scores:
    """Aggregate over (reference, hypothesis) pairs, weighted by reference length.

    Aggregating this way rather than averaging per-utterance rates avoids
    letting short utterances dominate the headline number.
    """
    tot_cer_num = tot_chars = 0.0
    t_sub = t_del = t_ins = t_len = 0
    s_sub = s_del = s_ins = s_len = 0
    matched = wrong_tone = 0

    for ref, hyp in pairs:
        ref_chars = [c for c in ref if not c.isspace()]
        hyp_chars = [c for c in hyp if not c.isspace()]
        if ref_chars:
            tot_cer_num += jiwer.cer("".join(ref_chars), "".join(hyp_chars)) * len(
                ref_chars
            )
            tot_chars += len(ref_chars)

        ref_syl, hyp_syl = _syllables(ref), _syllables(hyp)
        a, b, c, n = _levenshtein_ops(ref_syl, hyp_syl)
        s_sub, s_del, s_ins, s_len = s_sub + a, s_del + b, s_ins + c, s_len + n

        a, b, c, n = _levenshtein_ops(
            [_split_tone(s)[1] for s in ref_syl],
            [_split_tone(s)[1] for s in hyp_syl],
        )
        t_sub, t_del, t_ins, t_len = t_sub + a, t_del + b, t_ins + c, t_len + n

        w, m_ = _ster(ref_syl, hyp_syl, _han_chars(ref), _han_chars(hyp))
        wrong_tone += w
        matched += m_

    return Scores(
        cer=tot_cer_num / tot_chars if tot_chars else 0.0,
        ter=_rate(t_sub, t_del, t_ins, t_len),
        ster=wrong_tone / matched if matched else 0.0,
        syllable_er=_rate(s_sub, s_del, s_ins, s_len),
        n_ref_chars=int(tot_chars),
        n_ref_syllables=s_len,
    )


if __name__ == "__main__":
    # Demonstrates why TER is non-negotiable: a tone-only error is a wrong WORD.
    # 買 (mai3, "buy") vs 賣 (mai4, "sell") — opposite meanings, CER catches it
    # as one char, but the semantic damage is total.
    cases = [
        ("我要買東西", "我要買東西", "perfect"),
        ("我要買東西", "我要賣東西", "tone-only error: buy -> SELL"),
        ("我要買東西", "我要買東西了", "insertion"),
    ]
    for ref, hyp, label in cases:
        s = score(ref, hyp)
        print(f"{label:32} CER={s.cer:.3f} TER={s.ter:.3f} STER={s.ster:.3f}")
