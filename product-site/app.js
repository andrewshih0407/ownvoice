/* Homepage behaviour: listening levels, tone tiles, exploded view, results plot, card deck.
   Everything here is static. The transcripts are recorded output of Whisper small
   and OwnVoice (runs/asr_v1) on these four clips; nothing is computed live. */
(() => {
const $ = (id) => document.getElementById(id);
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const small = innerWidth < 760;
const saveData = navigator.connection?.saveData;

/* A pre-rendered image sequence drawn to one canvas; it paints only on change. */
function sequence(canvas, dir, count) {
  const ctx = canvas.getContext("2d");
  // shortcut: sized once at load, so a phone holds small frames; a window enlarged later looks softer until reload.
  const width = Math.min(canvas.width, small ? 900 : Math.ceil(canvas.clientWidth * devicePixelRatio) || canvas.width);
  canvas.height = Math.round(canvas.height * width / canvas.width);
  canvas.width = width;
  const frames = [];
  let want = -1, shown = -1;
  const show = (i) => {
    want = i;
    // Until a frame has loaded, use the nearest one that has.
    let best = -1;
    for (let k = 0; k < count; k++) if (frames[k] && (best < 0 || Math.abs(k - i) < Math.abs(best - i))) best = k;
    if (best < 0 || best === shown) return;
    shown = best;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(frames[best], 0, 0, canvas.width, canvas.height);
  };
  const load = async (order) => {
    const one = async (k) => {
      try {
        // Decoded here, off the main thread, so drawing a frame later is only a copy.
        const res = await fetch(`${dir}/${String(k).padStart(2, "0")}.webp`);
        frames[k] = await createImageBitmap(await res.blob(), { resizeWidth: width, resizeQuality: "high" });
      } catch (e) { return; }   // a missing frame falls back to its neighbour
      if (want >= 0) show(want);
    };
    const queue = [...order];
    await Promise.all(Array.from({ length: 4 }, async () => { while (queue.length) await one(queue.shift()); }));
  };
  return { show, load };
}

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

/* ---------------------------------------------- exploded view, by scrolling */
const APART_FRAMES = 32;
const apart = $("apart"), layers = sequence($("apartCanvas"), "/img/apart", APART_FRAMES);
const labels = [...document.querySelectorAll(".apart-list li")];
const clamp = (x) => Math.min(1, Math.max(0, x));
function scrub() {
  const box = apart.getBoundingClientRect(), run = box.height - innerHeight;
  const p = still || run <= 0 ? 1 : clamp(-box.top / run);
  layers.show(Math.round(clamp((p - 0.08) / 0.62) * (APART_FRAMES - 1)));
  labels.forEach((li, i) => li.style.setProperty("--o", still ? 1 : clamp((p - 0.34 - i * 0.12) / 0.12)));
}
new IntersectionObserver(([e], io) => {
  if (!e.isIntersecting) return;
  io.disconnect();
  scrub();
  const last = APART_FRAMES - 1, all = Array.from({ length: APART_FRAMES }, (_, k) => k);
  if (still) return layers.load([last]);
  const coarse = (k) => k % 4 === 0 || k === last;
  layers.load(all.filter(coarse)).then(() => saveData || layers.load(all.filter((k) => !coarse(k))));
}, { rootMargin: "700px" }).observe(apart);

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
