"""Model-free checks for personalize.py: no test clip or test text leaks into enrollment.

run: cd src && python test_personalize.py
"""
from pathlib import Path

from personalize import donor_for, draw, enrollment_pool, test_sets, tuning_patients
from real_corpora import Corpus
from train_asr import normalize

TEXTS = [f"打開客廳的燈{i}" for i in range(30)]


def fake_corpus() -> Corpus:
    dys, sev = {}, {}
    for n, band in enumerate(["mild", "mild", "moderate", "moderate", "severe", "severe"]):
        spk = f"DF{n:04d}"
        # every patient reads the same 30 texts, some twice, like MDSC's shared prompt list
        dys[spk] = sorted((f"{spk}_{i:04d}", Path(f"/x/{spk}_{i:04d}.wav"), TEXTS[i % 30]) for i in range(60))
        sev[spk] = band
    return Corpus("mdsc", "zh", dys, {}, sev)


def main() -> None:
    c = fake_corpus()
    test = test_sets(c)
    for spk in c.dysarthric:
        assert len(test[spk]) == 20
        pool = enrollment_pool(c, spk, test)
        ids, texts = {u[0] for u in test[spk]}, {normalize(u[2]) for u in test[spk]}
        assert pool, spk
        assert not ids & {u[0] for u in pool}, "test clip in enrollment"
        assert not texts & {normalize(u[2]) for u in pool}, "test text in enrollment"
        # nested and deterministic
        assert draw(pool, 5, spk, 0) == draw(pool, 10, spk, 0)[:5] == draw(list(reversed(pool)), 5, spk, 0)
        assert draw(pool, 10, spk, 0) != draw(pool, 10, spk, 1) or len(pool) <= 1
        # control: donor is someone else, same band, and never says the target's test texts
        d = donor_for(c, spk, 0)
        assert d != spk and c.severity[d] == c.severity[spk]
        dpool = enrollment_pool(c, d, test, avoid=spk)
        assert all(u[0].startswith(d) for u in dpool)
        assert not texts & {normalize(u[2]) for u in dpool}, "donor clip says a target test text"
    tune = tuning_patients(c)
    assert tune == tuning_patients(c) and [c.severity[s] for s in tune] == ["mild", "moderate", "severe"]
    print("all personalize checks pass")


if __name__ == "__main__":
    main()
