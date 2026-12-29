/* What the self-building page (buildpage.html) does besides being built: its own strings,
   the listening levels, the hero waveform and the results chart. Runs before build.js,
   so the bars it makes are built along with everything else. */
(() => {
const $ = (id) => document.getElementById(id);

/* -------------------------------------------------- strings only this page uses */
Object.assign(STR.en, {
  "bp.h1": "Captions for speech that is hard to understand",
  "bp.capLab": "Severe slurring, one sentence",
  "bp.s1": "Mandarin-speaking patients, each tested by a model that had never heard them",
  "bp.s4": "of syllables heard with the wrong tone, down from 10.1%",
  "bp.toneP": "In Mandarin, one syllable can mean four different words depending on its pitch. Many speech conditions flatten pitch, so these four start to sound alike. OwnVoice was trained to tell them apart anyway.",
  "bp.resP": "Each pair of bars is one patient. The pale bar is how many errors Whisper made per 100 characters. The blue bar is OwnVoice, listening to someone it had never heard.",
});
Object.assign(STR.zh, {
  "bp.h1": "為難以聽懂的說話產生字幕",
  "bp.capLab": "嚴重口齒不清，同一句話",
  "bp.s1": "位說中文的病人，每一位都由沒聽過他聲音的模型測試",
  "bp.s4": "的音節被聽錯聲調，原本是 10.1%",
  "bp.toneP": "中文裡，同一個音節因為聲調不同，可以是四個不同的字。很多說話障礙會讓聲調變平，這四個字聽起來就越來越像。OwnVoice 學會了把它們分開。",
  "bp.resP": "每一對長條是一位病人。淺色是 Whisper 每 100 字的錯誤數，藍色是 OwnVoice 聽一位從沒聽過的人時的錯誤數。",
});
applyI18n();

/* -------------------------------------------- listening: four levels of slurring */
// shortcut: copied from app.js (which expects the full homepage); keep the two in step if the clips change.
const REF = "與地主做良性的溝通";
const CLIPS = [
  { src: "/samples/sample-clean.wav",       base: "與地主做人性的溝通", own: "與地主做人性的溝通" },
  { src: "/samples/sample-zh-mild.wav",     base: "與地主做人性的溝通", own: "與地主做人性的溝通" },
  { src: "/samples/sample-zh-moderate.wav", base: "與地主作良性的溝通", own: "與地主做人性的溝通" },
  { src: "/samples/sample-zh-severe.wav",   base: "與地主做人心的構同", own: "與地主做人性的溝通" },
];
const player = $("player"), playBtn = $("playBtn"), heroPlay = $("heroPlay");
const levelBtns = [...document.querySelectorAll(".levels button")];
let level = 0, fromHero = false;
function mark(el, text) {   // every transcript has the reference's length, so characters compare by position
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
  heroPlay.classList.toggle("is-on", on && fromHero);
  heroPlay.setAttribute("aria-label", T(on && fromHero ? "hear.stop" : "hero.play"));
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
  player.play().catch((e) => { if (e.name !== "AbortError") $("hearNote").textContent = T("hear.err"); });
}
levelBtns.forEach((b, k) => b.addEventListener("click", () => {
  const wasPlaying = !player.paused && !fromHero;
  level = k;
  describe();
  if (wasPlaying) play(level, false);
}));
playBtn.addEventListener("click", () => (player.paused || fromHero ? play(level, false) : player.pause()));
heroPlay.addEventListener("click", () => (player.paused || !fromHero ? play(3, true) : player.pause()));   // the hero card plays the severe clip
for (const ev of ["play", "pause", "ended"]) player.addEventListener(ev, labelPlay);
describe();
addEventListener("ownvoice:lang", describe);

/* ------------------------------------------------- the hero card's waveform */
const WAVE_BARS = 32;
for (let i = 0; i < WAVE_BARS; i++) {
  const bar = document.createElement("i");
  // a few bursts of syllables with quiet gaps, fixed so the card looks the same every visit
  const h = 0.12 + 0.88 * Math.abs(Math.sin(i * 0.9) * Math.sin(i * 0.23 + 0.6));
  bar.style.height = Math.round(h * 100) + "%";
  bar.dataset.b = "box";
  bar.dataset.from = "bottom";
  $("wave").append(bar);
}

/* ------------------------------------------------------------ patient results */
// shortcut: copied from app.js. Character error rate per patient, [Whisper small, OwnVoice], sorted, no identifiers.
const PATIENTS = [[.2,.016],[.202,.008],[.346,.018],[.357,.042],[.393,.038],[.429,.064],[.431,.018],[.44,.033],[.498,.058],[.671,.077],[.808,.092],[.904,.366],[.984,.417],[.999,.188],[1.029,.072],[1.085,.209],[1.092,.313],[1.11,.252],[1.117,.391],[1.207,.339],[1.449,.323]];
const MAX_CER = 1.5;
for (const [a, b] of PATIENTS) {
  const col = document.createElement("div");
  col.className = "col";
  for (const [cls, v] of [["b-base", a], ["b-own", b]]) {
    const bar = document.createElement("i");
    bar.className = cls;
    bar.style.height = (v / MAX_CER) * 100 + "%";
    bar.title = Math.round(v * 100);
    bar.dataset.b = "box";
    bar.dataset.from = "bottom";
    col.append(bar);
  }
  $("plot").append(col);
}
})();
