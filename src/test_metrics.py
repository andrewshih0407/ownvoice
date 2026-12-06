"""
Regression tests for the metrics, especially STER alignment.

STER previously compared syllables by position, so a single insertion made
every later tone error invisible. These cases lock in the fixed behaviour.
Run: python test_metrics.py
"""

from metrics import score, tone_confusion

# (name, reference, hypothesis, expected STER or None to just report)
CASES = [
    ("perfect", "我要買東西", "我要買東西", 0.0),
    # 買 mai3 -> 賣 mai4 : same segment, wrong tone, 1 of 5 syllables
    ("tone-only, same length", "我要買東西", "我要賣東西", 0.2),
    # THE REGRESSION: same tone error, but preceded by an inserted syllable.
    # Positional zip scored this 0.000 and hid the error entirely.
    ("tone error AFTER insertion", "我要買東西", "我就要賣東西", 0.2),
    # Leading deletion shifts everything the other way.
    ("tone error AFTER deletion", "我要買東西", "要賣東西", 0.25),
    ("two insertions then tone error", "我要買東西", "我啊就要賣東西", 0.2),
    ("all tones wrong", "買賣", "賣買", 1.0),
    # SAME-CHARACTER FALSE ERROR: pypinyin reads 一 as yi4 in 一起 but yi1 in
    # 一些. 一 is transcribed correctly, so it is not a tone error (was 0.500).
    ("same char, context-dependent tone", "一起去", "一些去", 0.0),
    # A DIFFERENT character with the same segment and another tone still counts:
    # 衣 yi1 for 一 yi4 is a wrong word.
    ("different char, same segment", "一起去", "衣起去", 1 / 3),
    # TRADITIONAL-TEXT MISREADINGS (fixed 2026-12-05): pinyin is looked up on Simplified text.
    # 音樂 was yin1 le4, so 音了 (le5) looked like a tone error; it is a different syllable (yue4).
    ("Traditional heteronym, no false tone error", "音樂", "音了", 0.0),
    # 睡覺 was shui4 jue2, so 睡腳 (jiao3) looked like a segment error; it is a real tone error (jiao4).
    ("Traditional heteronym, real tone error found", "睡覺", "睡腳", 0.5),
    ("Traditional heteronym, homophone is right", "空調", "空條", 0.0),
    ("no overlap at all", "我要買東西", "完全不同", None),
    ("real baseline output", "與地主做良性的溝通", "與地主做人心的構同", None),
]


def main() -> int:
    print(f"{'case':34} {'CER':>7} {'TER':>7} {'STER':>7}  expected")
    print("-" * 70)
    failures = 0
    for name, ref, hyp, expected in CASES:
        s = score(ref, hyp)
        exp = "-" if expected is None else f"{expected:.3f}"
        bad = expected is not None and abs(s.ster - expected) > 1e-9
        failures += bad
        flag = "  <-- FAIL" if bad else ""
        print(
            f"{name:34} {s.cer:>7.3f} {s.ter:>7.3f} {s.ster:>7.3f}  {exp}{flag}"
        )

    # 買 mai3 heard as 賣 mai4; the other four syllables are right.
    conf = tone_confusion([("我要買東西", "我要賣東西")])
    bad = conf.get(("3", "4")) != 1 or sum(conf.values()) != 5
    failures += bad
    print(f"tone confusion 3->4: {conf.get(('3', '4'))}{'  <-- FAIL' if bad else ''}")

    print()
    if failures:
        print(f"{failures} FAILED")
    else:
        print("all STER expectations met")
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
