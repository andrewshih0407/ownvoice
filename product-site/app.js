/* Homepage behaviour: listening levels, tone tiles, glass panes, results plot, card deck.
   Everything here is static. The transcripts are recorded output of Whisper small
   and OwnVoice (runs/asr_v1) on these four clips; nothing is computed live. */
(() => {
const $ = (id) => document.getElementById(id);
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const small = innerWidth < 760;

/* --------------------------------------- listening: four levels of slurring */
const REF = "與地主做良性的溝通";
const CLIPS = [
  { src: "/samples/sample-clean.wav",       base: "與地主做人性的溝通", own: "與地主做人性的溝通" },
  { src: "/samples/sample-zh-mild.wav",     base: "與地主做人性的溝通", own: "與地主做人性的溝通" },
  { src: "/samples/sample-zh-moderate.wav", base: "與地主作良性的溝通", own: "與地主做人性的溝通" },
  { src: "/samples/sample-zh-severe.wav",   base: "與地主做人心的構同", own: "與地主做人性的溝通" },
];
const player = $("player"), playBtn = $("playBtn"), heroPlay = $("heroPlay");
const levelBtns = [...document.querySelectorAll(".levels button")];
let level = 0, fromHero = false;   // fromHero: the hero's play tile started this clip

// Every transcript here has the reference's length, so characters compare by position.
function mark(el, text) {
  el.replaceChildren(...[...text].map((c, i) => {
    if (c === REF[i]) return document.createTextNode(c);
    const em = document.createElement("em");
    em.textContent = c;
    return em;
  }));
}
function labelPlay() {
  const on = !player.paused;
  playBtn.classList.toggle("is-on", on && !fromHero);
  playBtn.setAttribute("aria-label", T(on && !fromHero ? "hear.stop" : "hear.play"));
  heroPlay?.classList.toggle("is-on", on && fromHero);
  heroPlay?.setAttribute("aria-label", T(on && fromHero ? "hear.stop" : "hero.play"));
}
function describe() {
  mark($("baseText"), CLIPS[level].base);
  mark($("ownText"), CLIPS[level].own);
  $("hearNote").textContent = T("hear.note" + level);
  levelBtns.forEach((b, k) => b.setAttribute("aria-pressed", k === level));
  labelPlay();
}
function play(i, hero) {
  fromHero = hero;
  player.src = CLIPS[i].src;
  player.play().catch((e) => {
    // Changing level mid-play aborts the old request; only real failures are shown.
    if (e.name !== "AbortError") $("hearNote").textContent = T("hear.err");
  });
}
levelBtns.forEach((b, k) => b.addEventListener("click", () => {
  const wasPlaying = !player.paused && !fromHero;
  level = k;
  describe();
  if (wasPlaying) play(level, false);
}));
playBtn.addEventListener("click", () => (player.paused || fromHero ? play(level, false) : player.pause()));
// the hero's centre tile plays the severe clip
heroPlay?.addEventListener("click", () => (player.paused || !fromHero ? play(3, true) : player.pause()));
for (const ev of ["play", "pause", "ended"]) player.addEventListener(ev, labelPlay);
describe();
addEventListener("ownvoice:lang", describe);

/* -------------------------------------------------------------- tone rows */
// Start, middle and end pitch of each tone on the usual five-level scale.
const TONES = { 1: [5, 5, 5], 2: [3, 3.4, 5], 3: [2, 1, 4], 4: [5, 3.4, 1] };
let audio = null, voice = null, flat = false;
function hum(tone) {
  audio ||= new AudioContext();
  audio.resume();
  if (voice) voice.stop();
  const osc = audio.createOscillator(), low = audio.createBiquadFilter(), gain = audio.createGain();
  const now = audio.currentTime + 0.02, dur = 0.7;
  const [a, b, c] = flat ? [3, 3, 3] : TONES[tone];
  const curve = Float32Array.from({ length: 40 }, (_, i) => {
    const t = i / 39, level = (1 - t) ** 2 * a + 2 * t * (1 - t) * (2 * b - (a + c) / 2) + t * t * c;
    return 120 * 2 ** ((level - 1) * 3 / 12);
  });
  osc.type = "sawtooth";
  low.type = "lowpass"; low.frequency.value = 850;
  osc.frequency.setValueCurveAtTime(curve, now, dur);
  gain.gain.setValueAtTime(0, now);
  gain.gain.linearRampToValueAtTime(0.16, now + 0.06);
  gain.gain.setValueAtTime(0.16, now + dur - 0.15);
  gain.gain.linearRampToValueAtTime(0, now + dur);
  osc.connect(low).connect(gain).connect(audio.destination);
  osc.start(now);
  osc.stop(now + dur + 0.02);
  voice = osc;
  return dur * 1000;
}
$("tones").addEventListener("click", (e) => {
  const row = e.target.closest("button");
  if (!row) return;
  const ms = hum(row.dataset.tone);
  row.classList.add("is-on");
  setTimeout(() => row.classList.remove("is-on"), ms);
});
$("flatBtn").addEventListener("click", () => {
  flat = !flat;
  $("tones").classList.toggle("is-flat", flat);
  $("flatBtn").dataset.i18n = flat ? "tone.back" : "tone.flat";
  applyI18n();
});

/* ----------------------------- three glass panes: pull the voice apart, then slur it */
/* The pitch line follows the tones of the sentence above (與地主做良性的溝通). Scrolling
   first fans the panes apart, then lets the simulator flatten, blur and breathe on them. */
const apart = $("apart"), NS = "http://www.w3.org/2000/svg";
const clamp = (x) => Math.min(1, Math.max(0, x));
const SENT_TONES = [3, 4, 3, 4, 2, 4, 0, 1, 1];
const SHAPE = { 0: [0.45, 0.4], 1: [0.78, 0.78], 2: [0.42, 0.8], 3: [0.4, 0.15, 0.5], 4: [0.85, 0.2] };
const pitch = SENT_TONES.flatMap((t, i) => {
  const pts = SHAPE[t], w = 380 / SENT_TONES.length;
  return pts.map((v, k) => [10 + w * i + (w * 0.8 * k) / (pts.length - 1), 225 - v * 200]);
});
const meanY = pitch.reduce((m, [, y]) => m + y, 0) / pitch.length;
const svgEl = (tag, attrs) => { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); return n; };
const pitchPath = svgEl("path", { class: "pp" });
$("panePitch").append(pitchPath);
const bars = Array.from({ length: 34 }, (_, i) => {
  const h = 40 + 150 * Math.abs(Math.sin(i * 0.55) * Math.cos(i * 0.19));
  return $("paneRes").appendChild(svgEl("rect", { x: 14 + i * 11.2, y: 230 - h, width: 7, height: h, rx: 3.5 }));
});
for (let i = 0; i < 90; i++) {
  const c = svgEl("circle", { cx: ((i * 0.618034) % 1) * 390 + 5, cy: ((i * 0.754878) % 1) * 230 + 10, r: 2.2 + (i % 3) });
  c.style.setProperty("--k", (i / 90).toFixed(3));
  $("paneBreath").append(c);
}
function slur(s) {
  pitchPath.setAttribute("d", pitch.map(([x, y], i) => (i ? "L" : "M") + x.toFixed(1) + " " + (y + (meanY - y) * s * 0.88).toFixed(1)).join(""));
  bars.forEach((r) => r.style.transform = `scaleY(${1 - s * 0.5})`);
  apart.style.setProperty("--s", s.toFixed(3));
}
function scrub() {
  const box = apart.getBoundingClientRect(), run = box.height - innerHeight;
  const p = still || run <= 0 ? 1 : clamp(-box.top / run);
  apart.style.setProperty("--p", clamp(p / 0.4).toFixed(3));
  slur(still ? 0.6 : clamp((p - 0.5) / 0.4));
}

/* ------------------------------- the use cards shrink as the next one covers them */
const cards = [...document.querySelectorAll(".use-item")];
function stack() {
  if (still || small) return;
  cards.forEach((c, i) => {
    const next = cards[i + 1];
    if (!next) return;
    const cover = clamp(1 - (next.getBoundingClientRect().top - c.getBoundingClientRect().top) / c.offsetHeight);
    c.style.setProperty("--shrink", (1 - cover * 0.06).toFixed(4));
  });
}

/* ------------------------------------------------- one listener for scroll */
const nav = document.querySelector(".nav");
let ticking = false;
function onScroll() {
  ticking = false;
  nav.classList.toggle("is-solid", scrollY > 40);   // draws in to a floating pill; it no longer hides
  scrub();
  stack();
}
for (const ev of ["scroll", "resize"]) addEventListener(ev, () => {
  if (!ticking) { ticking = true; requestAnimationFrame(onScroll); }
}, { passive: true });
onScroll();

/* --------------------------------------------------------- patient results */
// Character error rate per patient, [Whisper small, OwnVoice], 4-fold cross-validation with
// no patient or test sentence shared between training and test. Sorted, no identifiers.
const PATIENTS = [[.2,.016],[.202,.008],[.346,.018],[.357,.042],[.393,.038],[.429,.064],[.431,.018],[.44,.033],[.498,.058],[.671,.077],[.808,.092],[.904,.366],[.984,.417],[.999,.188],[1.029,.072],[1.085,.209],[1.092,.313],[1.11,.252],[1.117,.391],[1.207,.339],[1.449,.323]];
const MAX_CER = 1.5, plot = $("dropPlot"), readout = $("readout");
for (const v of [50, 100, 150]) {
  const t = document.createElement("span");
  t.className = "tick";
  t.textContent = v;
  t.style.top = 100 - v / MAX_CER + "%";
  if (v === 150) t.style.transform = "translateY(4px)";   // keep the top label inside the plot
  plot.append(t);
}
PATIENTS.forEach(([a, b], n) => {
  const col = document.createElement("div");
  col.className = "col";
  col.style.cssText = `--a:${(a / MAX_CER) * 100}%;--b:${(b / MAX_CER) * 100}%;--n:${n}`;
  col.append(document.createElement("i"), document.createElement("u"), document.createElement("s"));
  col.addEventListener("pointerenter", () => {
    readout.textContent = T("res.read").replace("{a}", Math.round(a * 100)).replace("{b}", Math.round(b * 100));
  });
  plot.append(col);
});
plot.addEventListener("pointerleave", () => { readout.textContent = ""; });
if (!still) {
  $("drop").classList.add("is-wait");
  new IntersectionObserver(([e], io) => {
    if (e.isIntersecting) { io.disconnect(); $("drop").classList.remove("is-wait"); }
  }, { threshold: 0.35 }).observe(plot);
}
})();
