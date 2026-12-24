/* Page motion: the opening, the hero (headline, rotating word, tile band), lines that rise out
   of masks, counters, and the footer field. Styles live in styles.css under ".moving", a class
   the page head sets only when reduced motion is off, so without it everything is finished. */
(() => {
const root = document.documentElement;
const moving = root.classList.contains("moving");
const still = !moving;
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const clamp = (x) => Math.min(1, Math.max(0, x));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const CJK = /[\u3400-\u9fff]/;

/* ------------------------------------------------ headline and rotating words */
const art = $(".h1-art");
let words = [], rot = null, current = 0;
function buildHeadline() {
  if (!art) return;
  words = T("hero.words").split("|");
  current = 0;
  art.replaceChildren(...T("hero.h1t").split("|").map((line, l) => {
    const outer = document.createElement("span"), inner = document.createElement("span");
    outer.className = "h1-line"; outer.style.setProperty("--l", l);
    const [before, after] = line.split("{w}");
    inner.append(before);
    if (after !== undefined) {
      rot = document.createElement("span");
      rot.className = "rot";
      rot.append(...words.map((w, i) => {
        const s = document.createElement("span");
        s.textContent = w;
        if (i === 0) s.className = "is-on";
        return s;
      }));
      inner.append(rot, after);
    }
    outer.append(inner);
    return outer;
  }));
  fitWord();
}
function fitWord() { if (rot) rot.style.width = rot.children[current].offsetWidth + "px"; }
function nextWord() {
  const spans = rot.children, next = (current + 1) % words.length;
  spans[current].className = "is-gone";
  spans[next].className = "is-on";
  const leaving = spans[current];
  setTimeout(() => { if (leaving.className === "is-gone") leaving.className = ""; }, 800);
  current = next;
  fitWord();
}

/* --------------------------------------------------------- the tile band */
const COLORS = ["var(--blue)", "var(--night)", "var(--voice)", "var(--amber)", "var(--haze)", "var(--tint)", "var(--blue-deep)"];
const SHAPES = ["s-circle", "s-q1", "s-q2", "s-q3", "s-q4", "s-half", "s-tri", "s-diamond", "s-square", "s-empty", "s-empty", "s-empty"];
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const tilesEl = $("#tiles"), playTile = $("#heroPlay");
let tiles = [];
function dress(t) {
  t.className = "tile " + pick(SHAPES);
  t.style.setProperty("--c", pick(COLORS));
}
function buildTiles() {
  if (!tilesEl) return;
  const cols = parseInt(getComputedStyle(tilesEl.parentNode).getPropertyValue("--cols")) || 11;
  const rows = 3, centre = cols + Math.floor(cols / 2);
  tiles = Array.from({ length: cols * rows - 1 }, () => {
    const t = document.createElement("span");
    t.setAttribute("aria-hidden", "true");
    t.append(document.createElement("i"));
    dress(t);
    return t;
  });
  tilesEl.replaceChildren(...tiles.slice(0, centre), playTile, ...tiles.slice(centre));
  // they pop in from the centre tile outwards
  tiles.forEach((t, k) => {
    const i = k < centre ? k : k + 1, dx = (i % cols) - Math.floor(cols / 2), dy = Math.floor(i / cols) - 1;
    t.style.setProperty("--td", (Math.hypot(dx, dy) * 45 + 150) + "ms");
  });
}
function shuffle() {
  for (const t of tiles) {
    if (Math.random() > 0.38) continue;
    t.classList.add("is-swap");
    setTimeout(() => { dress(t); t.style.setProperty("--td", "0s"); }, 300 + Math.random() * 160);
  }
}

/* the words and tiles change together every few seconds, while the hero is on screen,
   and come to rest on the first word after two rounds */
const ROUND_MS = 2600;
let heroSeen = true, swaps = 0, loop = 0;
function startRotation() {
  if (still || !rot) return;
  clearInterval(loop);
  loop = setInterval(() => {
    if (!heroSeen || document.hidden) return;
    nextWord(); shuffle();
    if (++swaps >= words.length * 2) clearInterval(loop);
  }, ROUND_MS);
}

/* ------------------------------------------------------------ the opening */
async function opening() {
  const el = $(".opening");
  if (!root.classList.contains("is-opening") || !el) { el?.remove(); return ready(); }
  const W = innerWidth, H = innerHeight, S = Math.min(70, W * 0.12);
  const [t, b, l, r] = $$(".op-line", el), dots = $$(".op-dot", el), mark = $(".op-mark", el), count = $(".op-count b", el);
  const set = (n, k, v) => n.style.setProperty(k, v);
  const frame = (top, bottom, left, right) => {
    set(t, "--y", top + "px"); set(b, "--y", bottom + "px");
    set(l, "--x", left + "px"); set(r, "--x", right + "px");
    [[left, top], [right, top], [left, bottom], [right, bottom]].forEach(([x, y], i) => {
      set(dots[i], "--x", x + "px"); set(dots[i], "--y", y + "px");
    });
  };
  frame(H / 2 - S, H / 2 + S, W / 2 - S, W / 2 + S);
  set(mark, "--x", W / 2 - 60 + "px"); set(mark, "--y", H / 2 - 60 + "px");
  await wait(60);
  for (const n of [t, b, l, r]) set(n, "--s", 1);
  dots.forEach((d) => set(d, "--o", 1));
  set(mark, "--ms", 0.9); set(mark, "--draw", 0);

  // the counter runs while the lines draw and the tone writes itself
  const t0 = performance.now(), COUNT_MS = 1400;
  await new Promise((done) => {
    const tick = (now) => {
      const p = clamp((now - t0) / COUNT_MS);
      count.textContent = String(Math.round(100 * (1 - (1 - p) ** 3))).padStart(3, "0");
      p < 1 ? requestAnimationFrame(tick) : done();
    };
    requestAnimationFrame(tick);
  });

  // the lines travel to the tile band, and the mark lands on the centre tile
  const band = tilesEl.getBoundingClientRect(), play = playTile.getBoundingClientRect();
  frame(band.top, band.bottom, play.left, play.right);
  set(mark, "--x", play.left + play.width / 2 - 60 + "px");
  set(mark, "--y", play.top + play.height / 2 - 60 + "px");
  set(mark, "--ms", play.width / 120);
  await wait(1050);
  el.classList.add("is-out");
  ready();
  try { sessionStorage.setItem("ownvoice.opened", "1"); } catch (e) { /* private mode: it plays again next visit */ }
  await wait(900);
  root.classList.remove("is-opening");
  el.remove();
}
function ready() {
  requestAnimationFrame(() => {
    root.classList.add("is-ready");
    $$(".hero .rise").forEach((n, i) => { n.style.setProperty("--d", 0.35 + i * 0.12 + "s"); n.classList.add("in"); });
    setTimeout(startRotation, 1800);
  });
}

/* --------------------------------- lines rise out of masks; small things out of blur */
function splitLines(el) {
  const text = el.textContent.replace(/\s+/g, " ").trim();
  const tokens = CJK.test(text) ? [...text] : text.split(" ").map((w, i, a) => (i < a.length - 1 ? w + " " : w));
  el.replaceChildren(...tokens.map((tk) => { const s = document.createElement("span"); s.textContent = tk; return s; }));
  const lines = [];
  let top = null;
  for (const s of el.children) {
    if (s.offsetTop !== top) { lines.push(""); top = s.offsetTop; }
    lines[lines.length - 1] += s.textContent;
  }
  el.replaceChildren(...lines.map((line, i) => {
    const ln = document.createElement("span"), inner = document.createElement("span");
    ln.className = "ln"; ln.style.setProperty("--l", i);
    inner.textContent = line;
    ln.append(inner);
    return ln;
  }));
}
const masks = () => $$(".mask");
function splitAll() { if (moving) masks().forEach(splitLines); }
const reveal = new IntersectionObserver((es) => es.forEach((e) => {
  if (!e.isIntersecting) return;
  reveal.unobserve(e.target);
  e.target.classList.add("in");
}), { rootMargin: "0px 0px -12% 0px" });

/* --------------------------------------------------------- counters count up */
const counter = new IntersectionObserver((es) => es.forEach((e) => {
  if (!e.isIntersecting) return;
  counter.unobserve(e.target);
  const to = +e.target.dataset.count, t0 = performance.now();
  const tick = (now) => {
    const p = clamp((now - t0) / 1400);
    e.target.textContent = Math.round(to * (1 - (1 - p) ** 4));
    if (p < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}), { threshold: 0.6 });

/* ------------------------------------------------------------ footer field */
/* squares that each hold one of two tones and drift as territories; a click sends a wave
   through them and swaps the pair of marks */
const MARKS = [["ˉ", "ˋ"], ["ˊ", "ˇ"], ["媽", "罵"], ["mā", "mà"]];
const P = Uint8Array.from({ length: 512 }, (_, i) => Math.abs(Math.sin(i * 12.9898 + 1) * 43758.5453) % 1 * 256);
const hash = (x, y) => P[(P[x & 255] + y) & 511] / 255;
const smooth = (t) => t * t * (3 - 2 * t);
function noise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), u = smooth(x - xi), v = smooth(y - yi);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function field() {
  const cv = $("#field");
  if (!cv) return;
  const ctx = cv.getContext("2d"), css = getComputedStyle(root);
  const BLUE = css.getPropertyValue("--blue").trim(), PAPER = css.getPropertyValue("--paper").trim();
  let cols = 0, rows = 0, cell = 0, w = 0, h = 0, raf = 0, seen = false;
  let alphabet = 0, waves = [], t = 0, last = performance.now(), wokeAt = last;
  const REST_MS = 20000;   // drifts to a stop after 20 s, so nothing moves forever
  function size() {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    w = cv.clientWidth; h = cv.clientHeight;
    cv.width = w * dpr; cv.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    cell = w < 760 ? 24 : 34;
    cols = Math.ceil(w / cell); rows = Math.ceil(h / cell);
    ctx.font = `600 ${cell * 0.62}px 'Instrument Sans', 'Noto Sans TC', sans-serif`;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
  }
  function draw(now) {
    raf = 0;
    const dt = Math.min(50, now - last); last = now;
    const energy = still ? 0 : clamp(1 - (now - wokeAt) / REST_MS);
    t += dt * 0.00022 * energy;
    waves = waves.filter((wv) => now - wv.at < 1600);
    const [a, b] = MARKS[alphabet];
    ctx.fillStyle = PAPER; ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      let v = noise(x * 0.17 + t, y * 0.17 - t * 0.6) > 0.5;
      for (const wv of waves) {
        const r = (now - wv.at) * 0.03, d = Math.hypot(x - wv.x, y - wv.y);
        if (Math.abs(d - r) < 1.4) v = !v;   // the ring flips every square it passes
      }
      if (v) { ctx.fillStyle = BLUE; ctx.fillRect(x * cell, y * cell, cell, cell); }
      ctx.fillStyle = v ? "rgb(255 255 255/.8)" : "rgb(36 72 224/.45)";
      ctx.fillText(v ? a : b, x * cell + cell / 2, y * cell + cell / 2);
    }
    if (seen && !document.hidden && (energy > 0 || waves.length)) raf = requestAnimationFrame(draw);
  }
  const kick = () => { if (!raf) raf = requestAnimationFrame(draw); };
  cv.addEventListener("pointerdown", (e) => {
    const box = cv.getBoundingClientRect();
    alphabet = (alphabet + 1) % MARKS.length;
    if (still) return kick();   // reduced motion: the marks swap, with no wave
    waves.push({ x: (e.clientX - box.left) / cell, y: (e.clientY - box.top) / cell, at: performance.now() });
    wokeAt = performance.now();
    kick();
  });
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (seen) { wokeAt = performance.now(); kick(); } }).observe(cv);
  addEventListener("resize", () => { size(); kick(); });
  document.addEventListener("visibilitychange", kick);
  document.fonts?.ready.then(() => { size(); kick(); });
  size();
  kick();
}

/* --------------------------------------------------------- in the news strip */
/* the row is doubled so it can loop; the copy is hidden from keyboards and screen readers */
function press() {
  const box = $("#press"), row = $(".press-row"), btn = $("#pressBtn");
  if (!moving || !box) return;
  const twin = row.cloneNode(true);
  twin.setAttribute("aria-hidden", "true");
  twin.querySelectorAll("a").forEach((a) => { a.tabIndex = -1; });
  row.after(twin);
  box.classList.add("is-moving");
  btn.hidden = false;
  btn.addEventListener("click", () => {
    btn.dataset.i18n = box.classList.toggle("is-paused") ? "press.play" : "press.pause";
    btn.textContent = window.T(btn.dataset.i18n);
  });
}

/* ------------------------------------------------------------------ start */
buildHeadline();
buildTiles();
if (moving) {
  splitAll();
  $$(".mask, .rise").forEach((n) => { if (!n.closest(".hero")) reveal.observe(n); });
  $$("[data-count]").forEach((n) => counter.observe(n));
  new IntersectionObserver(([e]) => { heroSeen = e.isIntersecting; }).observe($(".hero"));
  // siblings in a row arrive a beat apart
  $$(".results-notes .rise, .faq-list .rise, .awards .rise").forEach((n) => {
    n.style.setProperty("--d", [...n.parentNode.children].indexOf(n) * 0.08 + "s");
  });
}
opening();
press();
field();

// a new language rewrites the text: rebuild what was split
function relang() { buildHeadline(); splitAll(); }
addEventListener("ownvoice:lang", relang);
addEventListener("ownvoice:refit", () => { fitWord(); splitAll(); });   // pixel.js swapped the typeface
const applyI18n = window.applyI18n;   // the flatten button re-applies every translation
if (applyI18n) window.applyI18n = () => { applyI18n(); splitAll(); };
let lastW = innerWidth, resizing = 0;
addEventListener("resize", () => {
  clearTimeout(resizing);
  resizing = setTimeout(() => {
    fitWord();
    if (innerWidth === lastW) return;   // phones fire resize on scroll; only width changes rewrap text
    lastW = innerWidth;
    splitAll();
    const cols = getComputedStyle(tilesEl.parentNode).getPropertyValue("--cols");
    if (+cols !== (tiles.length + 1) / 3) buildTiles();
  }, 200);
});
document.fonts?.ready.then(() => { fitWord(); splitAll(); });
})();
