/**
 * The "Try it" section: dysarthria simulator, file transcription, live captions.
 *
 * The simulator's sample clips are pre-rendered, so that part works with no
 * server at all. Everything else talks to the model API that live.js resolves
 * (window.OV.API). Uploads are decoded in the browser and re-encoded as 16 kHz
 * mono WAV first, because the server reads audio with soundfile, which cannot
 * open the mp3/m4a/webm files people actually have.
 */
(() => {
  const $ = (id) => document.getElementById(id);
  const OV = window.OV || {};
  const ZH_SENTENCE = "與地主做良性的溝通";   // what the Mandarin sample says
  const MAX_BYTES = 25 * 1024 * 1024;           // server's own upload cap
  const HEALTH_TIMEOUT_MS = 5000;

  let serverUp = false;
  let simSource = "zh";        // "zh" | "en" | "own"
  let ownFile = null;          // File picked in the simulator
  let simResult = null;        // last simulated clip: { url | blob, lang, ref }
  let fileBlob = null;         // what the transcribe tab will send
  const urls = new Map();      // element -> object URL, revoked on replace

  const setSrc = (el, src) => {
    if (urls.has(el)) URL.revokeObjectURL(urls.get(el));
    if (src instanceof Blob) { const u = URL.createObjectURL(src); urls.set(el, u); el.src = u; }
    else { urls.delete(el); if (src) el.src = src; else el.removeAttribute("src"); }
    loadWave(el);
  };

  /* ------------------------------------------------------ waveform player */

  const BARS = 96;
  const fmt = (t) => (isFinite(t) ? Math.floor(t / 60) + ":" + String(Math.round(t % 60)).padStart(2, "0") : "0:00");

  function drawWave(w) {
    const c = w.canvas, dpr = devicePixelRatio || 1;
    const W = c.clientWidth, H = c.clientHeight;
    if (!W) return;
    c.width = W * dpr; c.height = H * dpr;
    const g = c.getContext("2d");
    g.scale(dpr, dpr);
    const col = getComputedStyle(w.box).color;
    const step = W / BARS, bw = Math.max(1.5, step * 0.55);
    const played = w.audio.duration ? w.audio.currentTime / w.audio.duration : 0;
    for (let i = 0; i < BARS; i++) {
      const h = Math.max(2, (w.peaks ? w.peaks[i] : 0.06) * (H - 4));
      g.globalAlpha = (i + 0.5) / BARS <= played ? 1 : 0.32;
      g.fillStyle = col;
      g.beginPath();
      g.roundRect(i * step + (step - bw) / 2, (H - h) / 2, bw, h, bw / 2);
      g.fill();
    }
  }

  async function loadWave(audio) {
    const w = audio._wave;
    if (!w) return;
    w.peaks = null; w.time.textContent = "0:00"; drawWave(w);
    const src = audio.currentSrc || audio.src;
    if (!src) return;
    const token = (w.token = {});
    try {
      const ctx = new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(1, 1, 44100);
      const buf = await ctx.decodeAudioData(await (await fetch(src)).arrayBuffer());
      if (w.token !== token) return;          // a newer clip replaced this one
      const d = buf.getChannelData(0), per = Math.floor(d.length / BARS) || 1;
      const peaks = [];
      for (let i = 0; i < BARS; i++) {
        let m = 0;
        for (let j = i * per; j < (i + 1) * per && j < d.length; j++) m = Math.max(m, Math.abs(d[j]));
        peaks.push(m);
      }
      const top = Math.max(...peaks) || 1;
      w.peaks = peaks.map((p) => Math.pow(p / top, 0.7));
      w.time.textContent = fmt(buf.duration);
      drawWave(w);
    } catch (e) { /* undecodable: the flat placeholder stays */ }
  }

  function wavePlayer(box) {
    const audio = box.querySelector("audio");
    const w = { box, audio, canvas: box.querySelector("canvas"), btn: box.querySelector("button"), time: box.querySelector(".wave-t") };
    audio._wave = w;
    let raf = 0;
    const tick = () => { drawWave(w); w.time.textContent = fmt(audio.currentTime); raf = audio.paused ? 0 : requestAnimationFrame(tick); };
    const state = () => {
      box.classList.toggle("is-playing", !audio.paused);
      w.btn.dataset.i18nAria = audio.paused ? "try.play" : "try.pause";
      w.btn.setAttribute("aria-label", T(w.btn.dataset.i18nAria));
    };
    w.btn.addEventListener("click", () => {
      if (!audio.getAttribute("src")) return;
      document.querySelectorAll("#try audio").forEach((a) => { if (a !== audio) a.pause(); });
      audio.paused ? audio.play().catch(() => {}) : audio.pause();
    });
    audio.addEventListener("play", () => { state(); if (!raf) raf = requestAnimationFrame(tick); });
    audio.addEventListener("pause", state);
    audio.addEventListener("ended", () => { state(); drawWave(w); w.time.textContent = fmt(audio.duration); });
    w.canvas.addEventListener("click", (e) => {
      if (!audio.duration) return;
      const r = w.canvas.getBoundingClientRect();
      audio.currentTime = ((e.clientX - r.left) / r.width) * audio.duration;
      drawWave(w);
    });
    new ResizeObserver(() => drawWave(w)).observe(w.canvas);
  }
  document.querySelectorAll("#try .wave").forEach(wavePlayer);

  /* ------------------------------------------- what the model got wrong */

  const PUNCT = /[\s.,!?;:'"\u3000-\u303f\uff00-\uffef\u2018-\u201d]/;

  /* Mark each unit of `hyp` that an edit-distance alignment against `ref`
     does not match. Mandarin compares characters, English compares words. */
  function marks(ref, hyp, lang) {
    const unit = (t) => (lang === "en"
      ? t.toLowerCase().split(/\s+/).map((x) => x.replace(/[^a-z0-9']/g, "")).filter(Boolean)
      : [...t].filter((ch) => !PUNCT.test(ch)));
    const r = unit(ref), h = unit(hyp);
    const D = Array.from({ length: r.length + 1 }, (_, i) => [i, ...Array(h.length).fill(0)]);
    for (let j = 1; j <= h.length; j++) D[0][j] = j;
    for (let i = 1; i <= r.length; i++) for (let j = 1; j <= h.length; j++)
      D[i][j] = Math.min(D[i - 1][j] + 1, D[i][j - 1] + 1, D[i - 1][j - 1] + (r[i - 1] === h[j - 1] ? 0 : 1));
    const ok = Array(h.length).fill(false);
    for (let i = r.length, j = h.length; j > 0;) {
      if (i > 0 && D[i][j] === D[i - 1][j - 1] + (r[i - 1] === h[j - 1] ? 0 : 1)) { ok[j - 1] = r[i - 1] === h[j - 1]; i--; j--; }
      else if (i > 0 && D[i][j] === D[i - 1][j] + 1) i--;
      else j--;
    }
    return { units: h, ok };
  }

  function showText(el, text, ref, lang) {
    if (!ref || !text) { el.textContent = text || T("live.nothing"); return; }
    const { units, ok } = marks(ref, text, lang);
    el.replaceChildren(...units.map((u, i) => {
      const s = document.createElement(ok[i] ? "span" : "mark");
      s.textContent = u + (lang === "en" ? " " : "");
      return s;
    }));
  }
  const say = (el, key, vars) => {
    let s = key ? T(key) : "";
    for (const k in vars || {}) s = s.replace("{" + k + "}", vars[k]);
    el.textContent = s;
  };

  /* --------------------------------------------------------------- tabs */

  const tabs = [...document.querySelectorAll('#try [role="tab"]')];
  function selectTab(tab) {
    for (const t of tabs) {
      const on = t === tab;
      t.setAttribute("aria-selected", on);
      t.tabIndex = on ? 0 : -1;
      $(t.getAttribute("aria-controls")).hidden = !on;
    }
  }
  tabs.forEach((t, i) => {
    t.addEventListener("click", () => selectTab(t));
    t.addEventListener("keydown", (e) => {
      const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
      if (!d) return;
      const n = tabs[(i + d + tabs.length) % tabs.length];
      selectTab(n); n.focus();
    });
  });

  /* Single-choice button rows. */
  function segment(id, onChange) {
    const btns = [...$(id).querySelectorAll('[role="radio"]')];
    const mark = (b) => btns.forEach((x) => x.setAttribute("aria-checked", x === b));
    btns.forEach((b) => b.addEventListener("click", () => { mark(b); if (onChange) onChange(b.dataset.v); }));
    return {
      get: () => { const b = btns.find((x) => x.getAttribute("aria-checked") === "true"); return b && b.dataset.v; },
      clear: () => mark(null),
      set: (v) => { const b = btns.find((x) => x.dataset.v === v); if (b) mark(b); },
    };
  }

  /* -------------------------------------------------------------- audio */

  async function toWav(file) {
    const ctx = new AudioContext();
    try {
      const buf = await ctx.decodeAudioData(await file.arrayBuffer());
      return OV.encodeWav(OV.downsample(buf.getChannelData(0), buf.sampleRate), 16000);
    } finally { ctx.close().catch(() => {}); }
  }

  async function post(path, fields) {
    const fd = new FormData();
    for (const [k, v] of Object.entries(fields)) {
      if (v instanceof Blob) fd.append(k, v, "clip.wav"); else fd.append(k, v);
    }
    const r = await fetch(OV.API + path, { method: "POST", body: fd, headers: OV.HDRS });
    if (!r.ok) { const e = new Error("HTTP " + r.status); e.status = r.status; throw e; }
    return r;
  }
  function errKey(e) {
    if (e.name === "EncodingError") return "try.badAudio";
    if (e.status === 413 || e.status === 400 || e.status === 422) return "try.tooLong";
    return e.status ? "try.fail" : "try.down";
  }

  /* ---------------------------------------------------------- simulator */

  const simMsg = $("simMsg");
  const sev = segment("simSev", () => simulate());
  const src = segment("simSrc", (v) => { simSource = v; ownFile = null; $("simFile").value = ""; simulate(); });

  $("simFile").addEventListener("change", (e) => {
    const f = e.target.files[0];
    if (!f) return;
    if (f.size > MAX_BYTES) { say(simMsg, "try.big"); return; }
    ownFile = f; simSource = "own"; src.clear();
    simulate();
  });

  async function simulate() {
    const level = sev.get();
    say(simMsg, "");
    $("simFile").parentElement.classList.toggle("is-on", simSource === "own");
    if (simSource !== "own") {
      const lang = simSource;
      const out = `/samples/sample-${lang}-${level}.wav`;
      setSrc($("simIn"), lang === "zh" ? "/samples/sample-clean.wav" : "/samples/sample-clean-en.wav");
      setSrc($("simOut"), out);
      simResult = { url: out, lang, ref: lang === "zh" ? ZH_SENTENCE : "" };
      return;
    }
    setSrc($("simIn"), ownFile);
    simResult = null;
    if (!serverUp) { setSrc($("simOut"), ""); say(simMsg, "try.needServer"); return; }
    say(simMsg, "try.working");
    try {
      const wav = await toWav(ownFile);
      const out = await (await post("/simulate", { file: wav, severity: level })).blob();
      setSrc($("simOut"), out);
      simResult = { blob: out, lang: "zh", ref: "" };
      say(simMsg, "");
    } catch (e) { say(simMsg, errKey(e)); }
  }

  $("simSend").addEventListener("click", async () => {
    if (!simResult) return;
    const blob = simResult.blob || await (await fetch(simResult.url)).blob();
    useForFile(blob, T("try.simClip"));
    fileLang.set(simResult.lang);
    $("fileRef").value = simResult.ref;
    selectTab($("tabFile")); $("tabFile").focus();
  });

  /* --------------------------------------------------------- transcribe */

  const fileMsg = $("fileMsg");
  const fileLang = segment("fileLang");

  function useForFile(blob, name) {
    fileBlob = blob;
    $("fileName").textContent = name;
    $("fileRes").hidden = true;
    say(fileMsg, "");
  }

  $("fileIn").addEventListener("change", (e) => {
    const f = e.target.files[0];
    if (!f) return;
    if (f.size > MAX_BYTES) { say(fileMsg, "try.big"); return; }
    useForFile(f, f.name);
  });

  function score(el, s) {
    if (!s) { el.textContent = ""; return; }
    say(el, "try.score", { n: Math.round(s.intelligibility_pct) });
  }

  $("fileGo").addEventListener("click", async () => {
    if (!fileBlob) { say(fileMsg, "try.pickFirst"); return; }
    if (!serverUp) { say(fileMsg, "try.needServer"); return; }
    const go = $("fileGo");
    go.disabled = true;
    say(fileMsg, "try.working");
    try {
      const isWav = /^audio\/(x-)?wav$/.test(fileBlob.type);
      const wav = isWav ? fileBlob : await toWav(fileBlob);
      const j = await (await post("/transcribe", {
        file: wav, language: fileLang.get(), baseline: "true", reference: $("fileRef").value.trim(),
      })).json();
      const ref = $("fileRef").value.trim(), lang = fileLang.get();
      showText($("resOurs"), j.transcript, ref, lang);
      showText($("resBase"), j.baseline_transcript, ref, lang);
      score($("resOursS"), j.scores);
      score($("resBaseS"), j.baseline_scores);
      $("fileRes").hidden = false;
      say(fileMsg, "try.took", { s: (j.elapsed_ms / 1000).toFixed(1) });
    } catch (e) {
      say(fileMsg, errKey(e));
    } finally { go.disabled = false; }
  });

  /* ------------------------------------------------------------- server */

  function setBadge(key, state) {
    const b = $("tryServer");
    b.dataset.state = state;
    b.dataset.i18n = key;
    applyI18n();
  }

  function offline() {
    setBadge("try.down", "down");
    $("tryOff").hidden = false;
    $("liveBtn").disabled = true;
  }

  async function check() {
    if (!OV.API) return offline();
    try {
      const ctl = new AbortController();
      const t = setTimeout(() => ctl.abort(), HEALTH_TIMEOUT_MS);
      const r = await fetch(OV.API + "/health", { cache: "no-store", headers: OV.HDRS, signal: ctl.signal });
      clearTimeout(t);
      if (!r.ok || !(r.headers.get("content-type") || "").includes("json")) return offline();
      const h = await r.json();
      serverUp = true;
      setBadge(h.device === "cuda" ? "try.upGpu" : "try.upCpu", "up");
      if (OV.CUSTOM) {  // a ?api= link: say plainly where the audio goes
        const n = document.createElement("p");
        n.className = "try-server try-host";
        n.textContent = "\u2192 " + new URL(OV.API).host;
        $("tryServer").after(n);
      }
      OV.enableLive();
    } catch (e) { offline(); }
  }

  simulate();
  check();
})();
