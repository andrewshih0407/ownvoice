/* Homepage behaviour: severity slider, tone rows, exploded view, results plot.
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

/* ------------------------------------------------------------ hero slider */
const REF = "與地主做良性的溝通";
const CLIPS = [
  { src: "/samples/sample-clean.wav",       base: "與地主做人性的溝通", own: "與地主做人性的溝通" },
  { src: "/samples/sample-zh-mild.wav",     base: "與地主做人性的溝通", own: "與地主做人性的溝通" },
  { src: "/samples/sample-zh-moderate.wav", base: "與地主作良性的溝通", own: "與地主做人性的溝通" },
  { src: "/samples/sample-zh-severe.wav",   base: "與地主做人心的構同", own: "與地主做人性的溝通" },
];
const slider = $("severity"), player = $("player"), playBtn = $("playBtn");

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
  playBtn.classList.toggle("is-on", !player.paused);
  playBtn.setAttribute("aria-label", T(player.paused ? "hear.play" : "hear.stop"));
}
function describe() {
  const i = +slider.value;
  mark($("baseText"), CLIPS[i].base);
  mark($("ownText"), CLIPS[i].own);
  $("hearNote").textContent = T("hear.note" + i);
  slider.setAttribute("aria-valuetext", T("hear." + i));
  document.querySelectorAll(".dial-stops span").forEach((s, k) => s.classList.toggle("is-on", k === i));
  labelPlay();
}
function play() {
  player.src = CLIPS[+slider.value].src;
  player.play().catch((e) => {
    // Moving the slider mid-play aborts the old request; only real failures are shown.
    if (e.name !== "AbortError") $("hearNote").textContent = T("hear.err");
  });
}
slider.addEventListener("input", () => {
  const wasPlaying = !player.paused;
  describe();
  window.ownvoiceHero?.severity(+slider.value);   // the threads flatten and fray with the speech
  if (wasPlaying) play();
});
playBtn.addEventListener("click", () => (player.paused ? play() : player.pause()));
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

/* ------------------------------------- sections rise in as they arrive on screen */
const risers = document.querySelectorAll(".tone-head>*, .tones button, .results-head>*, .results-notes>*, .use>h2, .use-item>*, .code>*, .awards li, .awards>h2, .foot-top>*");
// Where scroll timelines exist, styles.css builds the page with the scroll instead.
const scrollBuilt = CSS.supports?.("animation-timeline: view()");
if (!still && !scrollBuilt) {
  const io = new IntersectionObserver((es) => es.forEach((e) => {
    if (!e.isIntersecting) return;
    io.unobserve(e.target);
    e.target.classList.add("in");
  }), { rootMargin: "0px 0px -12% 0px" });
  risers.forEach((el) => {
    // Siblings arrive a beat apart, so a row of things reads left to right.
    el.style.transitionDelay = Math.min([...el.parentNode.children].indexOf(el), 4) * 70 + "ms";
    el.classList.add("rv");
    io.observe(el);
  });
}

/* ------------------- the build note: which part of the page is being put together */
if (!still && scrollBuilt) {
  const parts = [...document.querySelectorAll("main>section[id]:not([hidden], #top), footer[id]")];
  const note = document.createElement("p");
  note.className = "build";
  note.setAttribute("aria-hidden", "true");   // decoration; the page itself carries the content
  note.innerHTML = "<span>build</span><b></b><span></span><i></i>";
  document.body.append(note);
  const [, name, count, bar] = note.children;
  const watch = new IntersectionObserver((es) => es.forEach((e) => {
    if (!e.isIntersecting) return;
    const i = parts.indexOf(e.target);
    name.textContent = "#" + e.target.id;
    count.textContent = `${i + 1}/${parts.length}`;
    bar.style.setProperty("--done", ((i + 1) / parts.length).toFixed(3));
  }), { rootMargin: "-50% 0px -50% 0px" });
  parts.forEach((el) => watch.observe(el));
  // Shown only between the end of the opening stage and the bottom of the page.
  const top = document.getElementById("top");
  addEventListener("scroll", () => {
    const past = top.getBoundingClientRect().bottom < innerHeight * 0.5;
    const end = innerHeight + scrollY >= document.documentElement.scrollHeight - 40;
    note.classList.toggle("is-on", past && !end);
  }, { passive: true });
}

/* ------------------------------------------------- one listener for scroll */
const nav = document.querySelector(".nav");
let lastY = scrollY, ticking = false;
function onScroll() {
  ticking = false;
  const y = scrollY;
  nav.classList.toggle("is-solid", y > 40);
  if (Math.abs(y - lastY) > 6) { nav.classList.toggle("is-away", y > lastY && y > 300); lastY = y; }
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
