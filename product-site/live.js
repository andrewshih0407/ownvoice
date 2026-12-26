/**
 * Live captioning for the product site.
 *
 * The site is static and has no backend of its own, so the model address is
 * supplied at runtime:
 *
 *   ?api=https://something.ngrok-free.app   sets it for this tab
 *   ?api=                                    clears it
 *
 * The chosen address is kept in sessionStorage, for this tab only, and must be
 * https (or http on localhost). With nothing set, a local preview talks to the API on its
 * default port, and the public site uses PUBLIC_API once a hosted server exists.
 * try.js checks the server and only then calls OV.enableLive().
 *
 * Capture is raw Web Audio and the WAV is built here, because the server
 * decodes with soundfile, which cannot read MediaRecorder's webm/opus. Audio is
 * cut at pauses and each phrase is sent whole, so the delay is one phrase plus
 * one inference rather than a lag that grows the longer someone talks.
 *
 * The model picker lists only what the server's GET /models reports. With a
 * second model chosen, each phrase goes to both in one request and the two
 * transcripts are shown together.
 */

const TARGET_SR = 16000;
const SILENCE_RMS = 0.012;
const SILENCE_MS = 420;
const MIN_SEGMENT_S = 0.8;
const MAX_SEGMENT_S = 4;
const KEY = "ownvoice.api";
const PUBLIC_API = "";           // hosted model server, once there is one
const LOCAL_API = "http://127.0.0.1:7860";

/* ngrok's free tier answers browser-looking requests with an HTML warning page
   instead of the API. This header opts out of it. Harmless on any other host. */
const HDRS = { "ngrok-skip-browser-warning": "true" };

/* ------------------------------------------------------------ api address */

/* Only https servers, or plain http on this machine. A ?api= link is kept for this tab
   only (sessionStorage), so a link someone else sends cannot quietly route a visitor's
   audio to their server on every later visit. try.js shows the host when it is not ours. */
function safeApi(v) {
  try {
    const u = new URL(v);
    const local = /^(localhost|127\.0\.0\.1)$/.test(u.hostname);
    if (u.username || u.password || !(u.protocol === "https:" || (local && u.protocol === "http:"))) return null;
    return u.origin + u.pathname.replace(/\/+$/, "");
  } catch (e) { return null; }
}

function resolveApi() {
  const q = new URLSearchParams(location.search);
  if (q.has("api")) {
    const v = safeApi((q.get("api") || "").trim());
    try { v ? sessionStorage.setItem(KEY, v) : sessionStorage.removeItem(KEY); localStorage.removeItem(KEY); } catch (e) {}
    if (v) return v;
  }
  try { const v = safeApi(sessionStorage.getItem(KEY) || ""); if (v) return v; } catch (e) {}
  return /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? LOCAL_API : (PUBLIC_API || null);
}

const API = resolveApi();

/* ------------------------------------------------------------------ audio */

function downsample(input, inRate) {
  if (inRate === TARGET_SR) return input;
  const ratio = inRate / TARGET_SR;
  const out = new Float32Array(Math.floor(input.length / ratio));
  for (let i = 0; i < out.length; i++) {
    const pos = i * ratio, lo = Math.floor(pos);
    const hi = Math.min(lo + 1, input.length - 1);
    out[i] = input[lo] + (input[hi] - input[lo]) * (pos - lo);
  }
  return out;
}

function encodeWav(pcm, rate) {
  const b = new ArrayBuffer(44 + pcm.length * 2);
  const v = new DataView(b);
  const str = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  str(0, "RIFF"); v.setUint32(4, 36 + pcm.length * 2, true);
  str(8, "WAVEfmt "); v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  str(36, "data"); v.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++) {
    const s = Math.max(-1, Math.min(1, pcm[i]));
    v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([v], { type: "audio/wav" });
}

/* ----------------------------------------------------------------- models */

let MODELS = [];   // from GET /models, Mandarin-capable only; empty on an older server

function modelName(m) {
  if (m.id.startsWith("lora:")) return T("live.adapter") + " " + m.id.slice(5);
  const k = "model." + m.id;
  return T(k) === k ? m.label : T(k);
}

function fillPickers() {
  const main = $("liveModel"), cmp = $("liveCompare");
  const keep = [main.value, cmp.value];
  main.replaceChildren(...MODELS.map((m) => new Option(modelName(m), m.id)));
  cmp.replaceChildren(new Option(T("live.none"), ""),
    ...MODELS.map((m) => new Option(modelName(m), m.id)));
  main.value = MODELS.some((m) => m.id === keep[0]) ? keep[0] : (MODELS.find((m) => m.default) || MODELS[0]).id;
  cmp.value = MODELS.some((m) => m.id === keep[1]) ? keep[1] : "";
}

async function loadModels() {
  try {
    const r = await fetch(API + "/models", { cache: "no-store", headers: HDRS });
    if (!r.ok) return;
    MODELS = (await r.json()).models.filter((m) => m.languages.includes("zh"));
  } catch (e) { return; }
  if (!MODELS.length) return;
  fillPickers();
  $("liveModels").hidden = false;
  window.addEventListener("ownvoice:lang", fillPickers);
}

function chosenModels() {
  if (!MODELS.length) return [];
  const a = $("liveModel").value, b = $("liveCompare").value;
  return b && b !== a ? [a, b] : [a];
}

/* ------------------------------------------------------------------- live */

let ctx = null, stream = null, node = null;
let buf = [], silentMs = 0, voiced = false, recording = false;
let queue = Promise.resolve();

const $ = (id) => document.getElementById(id);

function addLine(text, pending) {
  const out = $("liveOut");
  const p = document.createElement("p");
  p.className = "live__line" + (pending ? " is-pending" : "");
  p.textContent = text;
  out.appendChild(p);
  out.scrollTop = out.scrollHeight;
  return p;
}

function showResults(el, results) {
  el.className = "live__line";
  if (results.length < 2) {
    el.textContent = results[0].transcript || T("live.nothing");
    return;
  }
  el.replaceChildren(...results.map((r) => {
    const m = MODELS.find((x) => x.id === r.model) || { id: r.model, label: r.label };
    const row = document.createElement("span");
    row.style.display = "block";
    const tag = document.createElement("small");
    tag.style.opacity = "0.6";
    tag.textContent = modelName(m) + "  ";
    row.append(tag, r.transcript || T("live.nothing"));
    return row;
  }));
}

function send(pcm, rate) {
  const el = addLine(T("live.listening"), true);
  const wav = encodeWav(downsample(pcm, rate), TARGET_SR);
  const ids = chosenModels();
  const fd = new FormData();
  fd.append("file", wav, "chunk.wav");
  // An older server has no /models: fall back to the one-model live endpoint.
  if (ids.length) { fd.append("models", ids.join(",")); fd.append("baseline", "false"); }
  else fd.append("mode", "tuned");

  queue = queue
    .then(() => fetch(API + (ids.length ? "/transcribe" : "/transcribe_chunk"),
      { method: "POST", body: fd, headers: HDRS }))
    .then(async (r) => {
      if (!r.ok) throw new Error("HTTP " + r.status);
      const j = await r.json();
      showResults(el, j.results || [{ model: "tuned", transcript: j.transcript }]);
    })
    .catch(() => {
      el.className = "live__line is-err";
      el.textContent = T("live.unreachable");
    });
}

function flush(rate) {
  const chunks = buf; buf = []; voiced = false; silentMs = 0;
  const total = chunks.reduce((n, c) => n + c.length, 0);
  if (total / rate < MIN_SEGMENT_S) return;
  const merged = new Float32Array(total);
  let off = 0;
  for (const c of chunks) { merged.set(c, off); off += c.length; }
  send(merged, rate);
}

async function start() {
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
    });
  } catch (e) {
    $("liveErr").textContent = T("live.micDenied");
    $("liveErr").style.display = "block";
    return;
  }
  $("liveErr").style.display = "none";
  ctx = new AudioContext();
  const src = ctx.createMediaStreamSource(stream);
  node = ctx.createScriptProcessor(4096, 1, 1);
  const frameMs = (4096 / ctx.sampleRate) * 1000;

  node.onaudioprocess = (e) => {
    const copy = new Float32Array(e.inputBuffer.getChannelData(0));
    let sum = 0;
    for (let i = 0; i < copy.length; i++) sum += copy[i] * copy[i];
    const rms = Math.sqrt(sum / copy.length);
    $("liveLevel").style.width = Math.min(100, rms * 1200) + "%";

    buf.push(copy);
    const held = buf.reduce((n, c) => n + c.length, 0) / ctx.sampleRate;
    if (rms > SILENCE_RMS) { voiced = true; silentMs = 0; }
    else if (voiced) silentMs += frameMs;
    if ((voiced && silentMs >= SILENCE_MS && held >= MIN_SEGMENT_S) || held >= MAX_SEGMENT_S) {
      flush(ctx.sampleRate);
    }
  };

  src.connect(node);
  const sink = ctx.createGain();
  sink.gain.value = 0;           // never echo the microphone back to the room
  node.connect(sink);
  sink.connect(ctx.destination);

  recording = true;
  $("liveBtn").dataset.i18n = "live.stop";
  applyI18n();
  $("liveBtn").classList.add("is-rec");
}

function stop() {
  if (buf.length && ctx) flush(ctx.sampleRate);
  if (node) { node.disconnect(); node = null; }
  if (stream) { stream.getTracks().forEach((t) => t.stop()); stream = null; }
  if (ctx) { ctx.close().catch(() => {}); ctx = null; }
  recording = false;
  $("liveLevel").style.width = "0%";
  $("liveBtn").dataset.i18n = "live.btn";
  applyI18n();
  $("liveBtn").classList.remove("is-rec");
}

/* Called by try.js once /health has answered, so the button is never dead. */
async function enableLive() {
  await loadModels();
  $("liveBtn").addEventListener("click", () => (recording ? stop() : start()));
  window.addEventListener("beforeunload", () => { if (recording) stop(); });
}

window.OV = { API, CUSTOM: !!API && API !== LOCAL_API && API !== PUBLIC_API, HDRS, encodeWav, downsample, enableLive };
