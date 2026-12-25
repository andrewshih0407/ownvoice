"""Model registry and request validation. Loads no model. Run from backend/: python -m pytest test_models.py"""
import json

import pytest
from fastapi.testclient import TestClient

import app as server


def _adapter(root, name, **meta):
    d = root / name
    d.mkdir()
    (d / "adapter_config.json").write_text(json.dumps({"base_model_name_or_path": "openai/whisper-small"}))
    if meta:
        (d / "enrollment.json").write_text(json.dumps(meta))
    return d


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(server, "ADAPTER_DIR", tmp_path)
    return TestClient(server.app), tmp_path


def test_models_lists_stock_and_default(client):
    c, _ = client
    ids = [m["id"] for m in c.get("/models").json()["models"]]
    assert "base" in ids and "fast" in ids
    # The fine-tune is listed only where its weights exist (never in git), and then first.
    assert ids[0] == "tuned" if server._present(server.TUNED_DIR) else "tuned" not in ids


def test_adapters_follow_enrollment_fallback(client):
    c, root = client
    _adapter(root, "kept", base="openai/whisper-small", language="zh", use_adapter=True,
             n_enroll=40, n_val=8, val_cer_base=0.3, val_cer_adapter=0.2)
    _adapter(root, "fellback", base="openai/whisper-small", language="zh", use_adapter=False)
    (root / "not_an_adapter").mkdir()
    models = {m["id"]: m for m in c.get("/models").json()["models"]}
    assert "lora:kept" in models and "lora:fellback" not in models
    assert models["lora:kept"]["languages"] == ["zh"] and "0.300" in models["lora:kept"]["note"]
    assert not any("not_an_adapter" in i for i in models)


def test_bad_adapter_json_is_skipped(client):
    c, root = client
    d = _adapter(root, "broken")
    (d / "adapter_config.json").write_text("{not json")
    assert all(m["id"] != "lora:broken" for m in c.get("/models").json()["models"])


def test_transcribe_rejects_unknown_and_too_many_models(client):
    c, _ = client
    f = {"file": ("a.wav", b"RIFF", "audio/wav")}
    assert c.post("/transcribe", files=f, data={"models": "nope"}).status_code == 400
    many = ",".join(["tuned", "base", "fast", "sim_zh", "turbo"])
    assert c.post("/transcribe", files=f, data={"models": many}).status_code == 400
    assert c.post("/transcribe_chunk", files=f, data={"mode": "nope"}).status_code == 400


def test_m4a_aac_decodes_to_16k_mono():
    """Android records AAC in .m4a, which soundfile cannot read; the PyAV fallback must."""
    import io

    import av
    import numpy as np

    sr, secs = 44_100, 2.0
    t = np.arange(int(sr * secs)) / sr
    pcm = (0.3 * np.sin(2 * np.pi * 220 * t)).astype(np.float32)
    buf = io.BytesIO()
    with av.open(buf, "w", format="mp4") as box:
        st = box.add_stream("aac", rate=sr)
        st.layout = "mono"
        frame = av.AudioFrame.from_ndarray(pcm[None, :], format="flt", layout="mono")
        frame.sample_rate = sr
        for p in st.encode(frame):
            box.mux(p)
        for p in st.encode(None):
            box.mux(p)
    y = server._decode_av(buf.getvalue(), max_seconds=30)
    assert y.dtype == np.float32 and abs(len(y) / server.TARGET_SR - secs) < 0.1
    assert len(server._decode_av(buf.getvalue(), max_seconds=1)) < 1.1 * server.TARGET_SR
