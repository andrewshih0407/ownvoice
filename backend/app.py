"""
OwnVoice API — serves the dysarthria simulator and the fine-tuned recogniser.

Three endpoints, matching the contract the frontend already declares in
`site/src/lib/api.ts`:

    GET  /health      what is loaded, on what device
    GET  /models      every model a request may pick (stock, fine-tunes, LoRA adapters)
    POST /simulate    clean audio -> dysarthric audio   (no model needed)
    POST /transcribe  audio -> text, fine-tuned vs stock, optionally scored

Design notes
------------
Models load LAZILY. Whisper-small twice over is ~2 GB of RAM, and /health and
/simulate need none of it, so the server starts instantly and only pays that
cost when someone actually asks for a transcript. A cold first request is slow;
every one after is not.

Uploads are capped and processed entirely in memory. Nothing is written to
disk, nothing is logged, and the decoded array goes out of scope with the
request — the privacy claim on the site has to be true.

The generation settings here are NOT defaults. Degraded speech drives Whisper
into repetition loops that produced CER above 1.0 during evaluation;
no_repeat_ngram_size and repetition_penalty are what fixed it, and the same
values are used at training time.
"""

from __future__ import annotations

import io
import os
import sys
import time
from pathlib import Path
from typing import Optional

import numpy as np
import soundfile as sf
import torch
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response

# The training modules live in src/ and import each other by bare name.
ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "src"))

import zhconv  # noqa: E402
from dysarthria_sim import SEVERITY, analyze, perturb, pyworld_available  # noqa: E402
from metrics import score  # noqa: E402

TARGET_SR = 16_000
MAX_SECONDS = float(os.environ.get("OWNVOICE_MAX_SECONDS", 30))
MAX_UPLOAD_BYTES = int(os.environ.get("OWNVOICE_MAX_BYTES", 25 * 1024 * 1024))
# Default: the multilingual model trained on every real patient (Mandarin MDSC + English TORGO,
# src/train_real_cv.py --final). Falls back to the October simulated-only Mandarin model.
_FINAL_MODEL = ROOT / "runs" / "final_small" / "final" / "model"
TUNED_DIR = os.environ.get(
    "OWNVOICE_MODEL",
    str(_FINAL_MODEL if (_FINAL_MODEL / "config.json").is_file() else ROOT / "runs" / "asr_v1"),
)
BASE_MODEL = os.environ.get("OWNVOICE_BASE_MODEL", "openai/whisper-small")
# Low-latency backbone for live mic mode. whisper-base is ~6x smaller than
# small, which is the only way to get a response back inside a second or two on
# free CPU. It is STOCK, not fine-tuned: the adapter was trained on small, so
# fast mode trades our model away for responsiveness and the UI must say so.
FAST_MODEL = os.environ.get("OWNVOICE_FAST_MODEL", "openai/whisper-base")
# Live chunks are short by construction; this cap is a guard, not a budget.
CHUNK_MAX_SECONDS = float(os.environ.get("OWNVOICE_CHUNK_MAX_SECONDS", 12))
# Per-patient LoRA adapters: one subfolder each, holding PEFT's adapter_config.json and
# adapter_model.safetensors, plus src/enroll_lora.py's enrollment.json (an adapter whose
# use_adapter is false is not served) and/or an optional ownvoice.json {"label", "note"}.
# Adapters trained on patient audio are derived from private data: keep this folder local.
ADAPTER_DIR = Path(os.environ.get("OWNVOICE_ADAPTERS", ROOT / "runs" / "adapters"))
# Most models one /transcribe request may compare, so one request cannot load every model.
MAX_COMPARE = int(os.environ.get("OWNVOICE_MAX_COMPARE", 4))

# When a built frontend is present, this process serves the site AND the API
# from one origin — which is how the deployed Space runs, and why
# .env.production sets VITE_API_BASE="" so the client uses relative paths.
# In local dev the directory is absent and Vite serves the site on :5173
# instead, with CORS below covering the cross-origin case.
WEB_DIR = Path(os.environ.get("OWNVOICE_WEB", ROOT / "backend" / "web"))

# Speech languages the model was trained on. Clients pick one per request (form field
# `language`); the default keeps older clients, which never send it, on Mandarin.
LANGUAGES = ("zh", "en")
# Beam width used for every published number (transformers 5.14.1's ASR pipeline default).
# Set explicitly so accuracy does not depend on the installed transformers version:
# greedy decoding measured CER 0.189 instead of 0.159 on the same 420 patient clips.
NUM_BEAMS = int(os.environ.get("OWNVOICE_BEAMS", 5))
GEN_KWARGS = {
    "task": "transcribe",
    # Not defaults — see module docstring.
    "no_repeat_ngram_size": 4,
    "repetition_penalty": 1.15,
}


def _gen_kwargs(which: str, language: str) -> dict:
    """Decoding settings for one request. Fast mode stays greedy: it exists for latency."""
    beams = 1 if which == "fast" else NUM_BEAMS
    return {**GEN_KWARGS, "language": language, "num_beams": beams}


def _check_language(language: str) -> str:
    if language not in LANGUAGES:
        raise HTTPException(400, f"language must be one of {list(LANGUAGES)}")
    return language

app = FastAPI(title="OwnVoice API", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:4173",
    ],
    # The Chrome extension's side panel is served from chrome-extension://<id>,
    # and the id is not knowable until the extension is loaded, so it has to be
    # matched by pattern. MV3 pages with host_permissions usually bypass CORS
    # for the hosts they declare, but that is a browser-version-dependent
    # detail and a blocked preflight here looks identical to a dead server.
    # Allowing the scheme costs nothing: the API serves no credentials and no
    # private data, and it binds to localhost.
    # The public site is on Vercel and the API is reached through an ngrok
    # tunnel, so both of those origins have to be allowed alongside the
    # extension. Note that CORS is a browser rule, not an access control: once
    # the tunnel is open, anything that knows the URL can POST to it directly.
    allow_origin_regex=(
        r"^(chrome-extension://[a-p]+"
        r"|https://ownvoice(-three)?\.vercel\.app"
        r"|https://(www\.)?ownvoice\.dev"
        r"|https://[a-z0-9-]+\.ngrok(-free)?\.(app|io|dev)"
        r"|http://(localhost|127\.0\.0\.1):\d+)$"
    ),
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)

_pipes: dict[str, object] = {}
_load_error: Optional[str] = None


def _device() -> str:
    return "cuda" if torch.cuda.is_available() else "cpu"


def _is_local(model_id: str) -> bool:
    return Path(model_id).is_absolute() or model_id.startswith(".")


def _present(model_id: str) -> bool:
    """A local checkpoint must have its config on disk; a hub id is assumed reachable."""
    return (Path(model_id) / "config.json").is_file() if _is_local(model_id) else True


def _same(a: str, b: str) -> bool:
    return str(Path(a).resolve()).lower() == str(Path(b).resolve()).lower() if _is_local(a) and _is_local(b) \
        else a.rstrip("/\\") == b.rstrip("/\\")


def _adapters() -> list[dict]:
    """LoRA adapters found in ADAPTER_DIR. Re-scanned per call, so a new adapter needs no restart."""
    import json

    out = []
    if not ADAPTER_DIR.is_dir():
        return out
    for d in sorted(p for p in ADAPTER_DIR.iterdir() if (p / "adapter_config.json").is_file()):
        try:
            cfg = json.loads((d / "adapter_config.json").read_text(encoding="utf-8"))
            meta = {}
            for name in ("enrollment.json", "ownvoice.json"):  # enrollment.json: src/enroll_lora.py
                if (d / name).is_file():
                    meta.update(json.loads((d / name).read_text(encoding="utf-8")))
        except (OSError, ValueError) as exc:
            print(f"[ownvoice] skipping adapter {d.name}: {exc}")
            continue
        if meta.get("use_adapter") is False:
            continue  # enrollment fell back: the adapter did not beat the shared model, so it is not served
        base = meta.get("base") or cfg.get("base_model_name_or_path") or TUNED_DIR
        if not _is_local(base) and (ROOT / base).exists():
            base = str(ROOT / base)
        note = "Per-speaker LoRA adapter on top of the base model."
        if "val_cer_adapter" in meta:
            note = (f"Enrolled on {meta.get('n_enroll')} recordings. CER on {meta.get('n_val')} held-back "
                    f"clips of this speaker: {meta['val_cer_base']:.3f} without, {meta['val_cer_adapter']:.3f} with.")
        out.append({
            "id": f"lora:{d.name}",
            "label": meta.get("label", f"OwnVoice + personal adapter '{d.name}'"),
            "kind": "lora",
            "path": str(d),
            "base": base,
            "languages": meta.get("languages") or ([meta["language"]] if "language" in meta else list(LANGUAGES)),
            "note": meta.get("note", note),
        })
    return out


def _registry() -> dict[str, dict]:
    """Every model a request may pick, in display order. Only entries whose weights exist."""
    tuned_label = (
        "OwnVoice (Whisper small fine-tuned on real patient speech, Mandarin + English)"
        if _same(TUNED_DIR, str(_FINAL_MODEL))
        else "OwnVoice (fine-tuned Whisper small)"
    )
    specs = [
        {"id": "tuned", "label": tuned_label, "kind": "finetune", "path": TUNED_DIR,
         "languages": list(LANGUAGES), "note": "The default model."},
        {"id": "base", "label": f"Stock {BASE_MODEL} (baseline, not fine-tuned)", "kind": "stock",
         "path": BASE_MODEL, "languages": list(LANGUAGES), "note": "What OwnVoice started from."},
        {"id": "sim_zh", "label": "OwnVoice v1 (fine-tuned on simulated slurred Mandarin only)",
         "kind": "finetune", "path": str(ROOT / "runs" / "asr_v1"), "languages": ["zh"],
         "note": "Never heard real patient audio."},
        {"id": "sim_en", "label": "OwnVoice English v1 (earlier English-only fine-tune)",
         "kind": "finetune", "path": str(ROOT / "runs" / "asr_en"), "languages": ["en"],
         "note": "English only."},
        {"id": "turbo", "label": "Stock Whisper large-v3-turbo (not fine-tuned)", "kind": "stock",
         "path": str(ROOT / "models" / "whisper-large-v3-turbo"), "languages": list(LANGUAGES),
         "note": "A larger general model, for comparison."},
        {"id": "fast", "label": f"Stock {FAST_MODEL} (fast, not fine-tuned)", "kind": "stock",
         "path": FAST_MODEL, "languages": list(LANGUAGES), "note": "Greedy decoding, for low latency."},
    ]
    reg: dict[str, dict] = {}
    for s in specs:
        # Skip missing weights, and any entry that would duplicate the default under another name.
        if _present(s["path"]) and (s["id"] == "tuned" or not _same(s["path"], TUNED_DIR)):
            reg[s["id"]] = s
    for a in _adapters():
        if _present(a["base"]):
            reg[a["id"]] = a
    return reg


def _spec(model: str) -> dict:
    spec = _registry().get(model)
    if spec is None:
        raise HTTPException(400, f"Unknown or unavailable model {model!r}. See GET /models.")
    return spec


def _build_pipe(spec: dict):
    from transformers import pipeline

    dev = _device()
    dtype = torch.float16 if dev == "cuda" else torch.float32
    kw = {"device": 0 if dev == "cuda" else -1, "torch_dtype": dtype, "chunk_length_s": 30}
    if spec["kind"] != "lora":
        return pipeline("automatic-speech-recognition", model=spec["path"], **kw)

    from peft import PeftModel
    from transformers import WhisperForConditionalGeneration, WhisperProcessor

    # Merge into a fresh copy of the base, as src/personalize.py does before decoding.
    base = WhisperForConditionalGeneration.from_pretrained(spec["base"], torch_dtype=dtype)
    model = PeftModel.from_pretrained(base, spec["path"]).merge_and_unload()
    model.generation_config.forced_decoder_ids = None
    proc = WhisperProcessor.from_pretrained(spec["base"])
    return pipeline("automatic-speech-recognition", model=model, tokenizer=proc.tokenizer,
                    feature_extractor=proc.feature_extractor, **kw)


def _get_pipe(which: str):
    """Lazily build and cache the ASR pipeline for one registry id (see _registry)."""
    global _load_error
    if which in _pipes:
        return _pipes[which]
    spec = _spec(which)
    try:
        _pipes[which] = _build_pipe(spec)
    except Exception as exc:  # noqa: BLE001
        _load_error = f"{type(exc).__name__}: {exc}"
        raise HTTPException(503, f"Could not load {which} model: {_load_error}")
    return _pipes[which]


def normalize(text: str) -> str:
    """Traditional Chinese, punctuation stripped.

    Must stay byte-identical to the normalisation used in baseline.py,
    train_asr.py and evaluate.py — otherwise numbers served here would not be
    comparable to the numbers published on the site.
    """
    text = zhconv.convert(text or "", "zh-tw")
    drop = " \t\n，。、？！：；「」『』（）,.?!:;\"'()《》…—-·"
    return "".join(c for c in text if c not in drop)


def _decode_av(raw: bytes, max_seconds: float) -> np.ndarray:
    """Decode any container PyAV knows (m4a/AAC, webm/opus, mp3) to mono float32 at 16 kHz, in memory.

    Stops once max_seconds are decoded, so a small compressed upload cannot expand without bound.
    """
    import av

    limit = int(max_seconds * TARGET_SR)
    rs = av.AudioResampler(format="flt", layout="mono", rate=TARGET_SR)
    parts, n = [], 0
    with av.open(io.BytesIO(raw)) as box:
        for frame in box.decode(audio=0):
            for out in rs.resample(frame):
                parts.append(out.to_ndarray().reshape(-1))
                n += parts[-1].size
            if n >= limit:
                break
        else:
            parts += [o.to_ndarray().reshape(-1) for o in rs.resample(None)]  # flush
    if not parts:
        raise ValueError("no audio stream")
    return np.concatenate(parts).astype(np.float32)


async def _read_audio(upload: UploadFile, max_seconds: float | None = None) -> np.ndarray:
    """Decode an upload to mono float32 at 16 kHz, enforcing the caps."""
    raw = await upload.read()
    if not raw:
        raise HTTPException(400, "Empty upload.")
    if len(raw) > MAX_UPLOAD_BYTES:
        raise HTTPException(
            413, f"File too large ({len(raw)/1e6:.1f} MB). Limit is "
                 f"{MAX_UPLOAD_BYTES/1e6:.0f} MB."
        )
    try:
        y, sr = sf.read(io.BytesIO(raw), dtype="float32", always_2d=False)
    except Exception:
        # Android's recorder writes AAC in .m4a/MP4, which libsndfile cannot read.
        try:
            y, sr = _decode_av(raw, max_seconds or MAX_SECONDS), TARGET_SR
        except Exception:
            raise HTTPException(
                415,
                "Could not decode audio. WAV, FLAC and M4A/AAC are supported.",
            )
    if getattr(y, "ndim", 1) > 1:
        y = y.mean(axis=1)
    if y.size == 0:
        raise HTTPException(400, "Audio contains no samples.")

    if sr != TARGET_SR:
        import librosa

        y = librosa.resample(y.astype(np.float64), orig_sr=sr, target_sr=TARGET_SR)
        y = y.astype(np.float32)

    max_samples = int((max_seconds or MAX_SECONDS) * TARGET_SR)
    if y.size > max_samples:
        y = y[:max_samples]

    peak = float(np.abs(y).max())
    if peak < 1e-5:
        raise HTTPException(400, "Audio appears to be silent.")
    return (y / peak * 0.95).astype(np.float32)


def _transcribe(which: str, y: np.ndarray, language: str = "zh") -> str:
    pipe = _get_pipe(which)
    out = pipe(
        {"raw": y, "sampling_rate": TARGET_SR}, generate_kwargs=_gen_kwargs(which, language)
    )
    return (out.get("text") if isinstance(out, dict) else str(out)) or ""


def _scores_en(reference: str, hypothesis: str) -> dict:
    """English: word and character error rate on lowercased, punctuation-free text (as in training)."""
    import jiwer
    from train_asr import normalize as normalize_lang

    ref, hyp = normalize_lang(reference, "en"), normalize_lang(hypothesis, "en")
    if not ref:
        return {"cer": 0.0, "wer": 0.0}
    return {"cer": round(jiwer.cer(ref, hyp), 4), "wer": round(jiwer.wer(ref, hyp), 4)}


def _scores(reference: str, hypothesis: str, language: str = "zh") -> dict:
    if language == "en":
        return _scores_en(reference, hypothesis)
    s = score(normalize(reference), normalize(hypothesis))
    return {
        "cer": round(s.cer, 4),
        "ster": round(s.ster, 4),
        "intelligibility_pct": round(s.intelligibility, 2),
    }


def _tone_diff(reference: str, hypothesis: str) -> list[dict]:
    """Per-syllable tone comparison, so the UI can point at the exact failure."""
    from pypinyin import Style, lazy_pinyin

    def syls(t: str) -> list[str]:
        out = []
        for s in lazy_pinyin(normalize(t), style=Style.TONE3, errors="ignore"):
            if s:
                out.append(s if s[-1].isdigit() else s + "5")
        return out

    ref, hyp = syls(reference), syls(hypothesis)
    diff = []
    for r, h in zip(ref, hyp):
        r_seg, r_tone = r[:-1], r[-1]
        h_seg, h_tone = h[:-1], h[-1]
        diff.append(
            {
                "syllable": r_seg,
                "ref_tone": r_tone,
                "hyp_tone": h_tone,
                # Only meaningful where the segment matched; a segmental miss is
                # a different kind of error and must not be shown as a tone bug.
                "ok": (r_seg == h_seg) and (r_tone == h_tone),
                "segment_ok": r_seg == h_seg,
            }
        )
    return diff


def _tuned_is_distinct() -> bool:
    """Is the 'fine-tuned' model actually different from the baseline?

    Deploying without setting OWNVOICE_MODEL leaves both pointing at stock
    whisper. The demo would then compare a model against itself, print two
    identical transcripts and identical CERs, and still look like it worked —
    the worst kind of failure, because nothing errors. Surfaced here and shouted
    at boot so it cannot pass unnoticed.
    """
    return str(TUNED_DIR).rstrip("/\\") != str(BASE_MODEL).rstrip("/\\")


@app.get("/health")
def health() -> dict:
    return {
        "status": "ok",
        "device": _device(),
        "gpu": torch.cuda.get_device_name(0) if torch.cuda.is_available() else None,
        "loaded": sorted(_pipes.keys()),
        "tuned_model_present": Path(TUNED_DIR).exists()
        or not str(TUNED_DIR).startswith(("/", "C:", ".")),
        "tuned_model_path": TUNED_DIR,
        "base_model": BASE_MODEL,
        "fast_model": FAST_MODEL,
        # False means the A/B comparison is meaningless — see _tuned_is_distinct.
        "tuned_is_distinct_from_base": _tuned_is_distinct(),
        "languages": list(LANGUAGES),
        "num_beams": NUM_BEAMS,
        "simulator_full": pyworld_available(),
        "severities": list(SEVERITY),
        "max_seconds": MAX_SECONDS,
        "last_load_error": _load_error,
        "note": "Models load lazily on first /transcribe call.",
    }


def _public_name(model_id: str) -> str:
    """Hub id, or a local path relative to the repo; this machine's full paths are not served."""
    if not _is_local(model_id):
        return model_id
    p = Path(model_id).resolve()
    return p.relative_to(ROOT).as_posix() if ROOT in p.parents else p.name


@app.get("/models")
def list_models() -> dict:
    """Every model a request may pick, with whether it is loaded yet. Nothing is loaded here."""
    models = []
    for s in _registry().values():
        models.append({
            "id": s["id"],
            "label": s["label"],
            "kind": s["kind"],
            "languages": s["languages"],
            "note": s["note"],
            "source": _public_name(s["path"]),
            "base": _public_name(s["base"]) if s.get("base") else None,
            "loaded": s["id"] in _pipes,
            "default": s["id"] == "tuned",
        })
    return {"models": models, "max_compare": MAX_COMPARE, "device": _device()}


@app.post("/simulate")
async def simulate_endpoint(
    file: UploadFile = File(...),
    severity: str = Form("moderate"),
) -> Response:
    """Apply the dysarthria simulation and return WAV audio."""
    if severity not in SEVERITY:
        raise HTTPException(400, f"severity must be one of {list(SEVERITY)}")
    if not pyworld_available():
        raise HTTPException(
            503,
            "pyworld is unavailable, so F0 perturbation — the core of the "
            "tone hypothesis — cannot run. Install pyworld.",
        )

    y = await _read_audio(file)
    t0 = time.perf_counter()
    f0, sp, ap = analyze(np.ascontiguousarray(y.astype(np.float64)), TARGET_SR)
    out = perturb(f0, sp, ap, TARGET_SR, severity=severity, seed=0)

    buf = io.BytesIO()
    sf.write(buf, out, TARGET_SR, format="WAV", subtype="PCM_16")
    return Response(
        content=buf.getvalue(),
        media_type="audio/wav",
        headers={
            "X-Severity": severity,
            "X-Elapsed-Ms": str(round((time.perf_counter() - t0) * 1000)),
            "Content-Disposition": f'inline; filename="simulated_{severity}.wav"',
        },
    )


@app.post("/transcribe")
async def transcribe_endpoint(
    file: UploadFile = File(...),
    reference: Optional[str] = Form(None),
    baseline: bool = Form(True),
    language: str = Form("zh"),
    models: Optional[str] = Form(None),
) -> dict:
    """Transcribe with the fine-tuned model, and optionally stock Whisper.

    `language` is the speech language, "zh" (Mandarin, default) or "en" (English).
    Tone scoring (STER, tone_diff) applies to Mandarin only.
    `models` is an optional comma-separated list of ids from GET /models, to compare
    several side by side; each gets an entry in `results`. Without it the request
    runs "tuned" (and "base" when `baseline`), as older clients expect.
    """
    _check_language(language)
    ids = [m.strip() for m in (models or "").split(",") if m.strip()]
    ids = list(dict.fromkeys(ids)) or (["tuned", "base"] if baseline else ["tuned"])
    if len(ids) > MAX_COMPARE:
        raise HTTPException(400, f"At most {MAX_COMPARE} models per request.")
    specs = [_spec(m) for m in ids]  # reject unknown ids before reading the upload
    y = await _read_audio(file)
    has_ref = bool(reference and reference.strip())

    t0 = time.perf_counter()
    results = []
    for s in specs:
        t1 = time.perf_counter()
        text = _transcribe(s["id"], y, language).strip()
        r = {"model": s["id"], "label": s["label"], "transcript": text,
             "elapsed_ms": round((time.perf_counter() - t1) * 1000)}
        if has_ref:
            r["scores"] = _scores(reference, text, language)
        results.append(r)

    by_id = {r["model"]: r for r in results}
    first = results[0]
    result: dict = {
        "transcript": first["transcript"],
        "model": first["model"],
        "results": results,
        "language": language,
        "duration_s": round(len(y) / TARGET_SR, 2),
        "device": _device(),
    }
    if "base" in by_id:
        result["baseline_transcript"] = by_id["base"]["transcript"]
    if has_ref:
        result["scores"] = first["scores"]
        if "base" in by_id:
            result["baseline_scores"] = by_id["base"]["scores"]
        if language == "zh":
            result["tone_diff"] = _tone_diff(reference, first["transcript"])

    result["elapsed_ms"] = round((time.perf_counter() - t0) * 1000)
    return result


@app.post("/transcribe_chunk")
async def transcribe_chunk_endpoint(
    file: UploadFile = File(...),
    mode: str = Form("tuned"),
    language: str = Form("zh"),
) -> dict:
    """One segment of live microphone audio -> text, in `language` ("zh" default, or "en").

    Deliberately NOT /transcribe with different arguments. That endpoint runs
    two models and optionally scores against a reference, which is the right
    shape for the evidence demo and the wrong shape here: live mode needs one
    model, no scoring, and the smallest possible round trip. Keeping them
    separate also means tuning latency here cannot regress the published
    numbers there.

    `mode` selects the tradeoff the user picked in the UI:
      tuned - our fine-tuned whisper-small. What the project is about, and
              slower than real time on free CPU.
      fast  - stock whisper-base. Responsive, but it is not our model.
    """
    spec = _spec(mode)  # any id from GET /models; "tuned" and "fast" as before
    _check_language(language)

    y = await _read_audio(file, max_seconds=CHUNK_MAX_SECONDS)
    t0 = time.perf_counter()
    text = _transcribe(mode, y, language).strip()
    elapsed_ms = round((time.perf_counter() - t0) * 1000)
    duration_s = round(len(y) / TARGET_SR, 2)

    return {
        "transcript": text,
        "mode": mode,
        "language": language,
        "model": spec["label"],
        "duration_s": duration_s,
        "elapsed_ms": elapsed_ms,
        # >1 means the model cannot keep up with speech and the transcript will
        # fall further behind the longer someone talks. The UI surfaces this
        # rather than hiding it.
        "realtime_factor": round(elapsed_ms / 1000 / duration_s, 2) if duration_s else None,
        "device": _device(),
    }


# ---------------------------------------------------------------------------
# Static frontend. Mounted LAST so it cannot shadow the API routes above.
# ---------------------------------------------------------------------------
if WEB_DIR.is_dir() and (WEB_DIR / "index.html").exists():
    from fastapi.responses import FileResponse
    from fastapi.staticfiles import StaticFiles

    app.mount(
        "/assets", StaticFiles(directory=WEB_DIR / "assets"), name="assets"
    )
    if (WEB_DIR / "samples").is_dir():
        app.mount(
            "/samples", StaticFiles(directory=WEB_DIR / "samples"), name="samples"
        )

    @app.get("/{full_path:path}")
    def spa(full_path: str):
        """Serve real files if they exist, otherwise index.html.

        The site is a single-page app with client-side routes (/how, /method,
        /code). A visitor deep-linking or refreshing on one of those must get
        index.html rather than a 404, and the router then takes over.
        """
        candidate = (WEB_DIR / full_path).resolve()
        # Containment check: never serve anything outside WEB_DIR, whatever the
        # path contains.
        if (
            full_path
            and WEB_DIR.resolve() in candidate.parents
            and candidate.is_file()
        ):
            return FileResponse(candidate)
        return FileResponse(WEB_DIR / "index.html")

    print(f"[ownvoice] serving frontend from {WEB_DIR}")
else:
    print(f"[ownvoice] no frontend at {WEB_DIR} — API only")

if not _tuned_is_distinct():
    print(
        "\n"
        "[ownvoice] ============================ WARNING ============================\n"
        f"[ownvoice] OWNVOICE_MODEL and OWNVOICE_BASE_MODEL are both {BASE_MODEL!r}.\n"
        "[ownvoice] The demo will compare the model against ITSELF: two identical\n"
        "[ownvoice] transcripts, identical CERs, and no error anywhere. Set\n"
        "[ownvoice] OWNVOICE_MODEL to the fine-tuned checkpoint before showing this\n"
        "[ownvoice] to anyone.\n"
        "[ownvoice] =================================================================\n"
    )


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(
        app,
        # 0.0.0.0 in a container; loopback locally unless overridden.
        host=os.environ.get("OWNVOICE_HOST", "127.0.0.1"),
        port=int(os.environ.get("OWNVOICE_PORT", 7860)),
        log_level="info",
    )
