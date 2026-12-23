/* The self-building version of the page (/?build). A swarm of cursors puts the page together the
   way a designer builds a frame, section by section as you scroll:
     guides are dragged out of the rulers, layout lines are drawn node by node with a pen,
     boxes are dragged out as gray placeholders (size showing) and styled later,
     text is typed into outlined text boxes,
     repeated items are duplicated from the one before, then retyped.
   The faster you scroll, the more cursors join. Content is only hidden visually, never removed;
   with reduced motion the page is simply finished. */
(() => {
const root = document.documentElement;
if (!root.classList.contains("build")) return;
if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;

const COLORS = ["#f24e1e", "#a259ff", "#1abcfe", "#0acf83", "#ff7262", "#ffc700", "#9747ff", "#e8467c", "#14ae5c", "#0d99ff", "#ff8a00", "#2448e0"];
const MIN_CURSORS = 8, MAX_CURSORS = 32, INTRO_CURSORS = 18;
const AUTO_START_S = 2.2, IDLE_LEAVE_S = 0.8, GRAY_HOLD_S = 0.9;
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const T = window.T || ((k) => k);
const box = (el) => { const r = el.getBoundingClientRect(); return { x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height }; };

/* ------------------------------------------------------------- the tasks */
const FILL = ".what, .results, .use, .hear-card";
const RECT = "img, canvas, video, .btn, .tile, .ring>*, .hub, .levels button, .play, .use-item, .use-pic, pre, .drop-plot, .foot-card, .foot-field";
const GROUP = ".heard>div, .faq details, .awards li, .apart-list li";
const TEXT = ".h1-art, h2, h3, p:not(.sr), dt, dd, li, summary, figcaption, .band-lab, .awards span";
const sections = [...document.querySelectorAll("main>section:not([hidden]), footer")];
const tasks = [], holder = new Map();   // element -> the task that puts it on the page
const task = (kind, el, sec, deps = [], extra = {}) => {
  const t = { kind, el, sec, deps: deps.filter(Boolean), state: "wait", ...extra };
  tasks.push(t);
  return t;
};
function container(el) {
  for (let up = el.parentElement; up; up = up.parentElement) if (holder.has(up)) return holder.get(up);
  return null;
}
function twin(el) {   // the sibling this one can be duplicated from
  const prev = el.previousElementSibling;
  return prev && prev.tagName === el.tagName && prev.classList[0] === el.classList[0] ? holder.get(prev) : null;
}
for (const sec of sections) {
  const first = sec.querySelector("h2, .h1-art") || sec.querySelector(TEXT) || sec;
  const gv = task("guide", sec, sec, [], { axis: "v", at: () => box(first).x });
  task("guide", sec, sec, [], { axis: "h", at: () => box(first).y });
  const band = sec.querySelector(".band");
  if (band) {
    band.classList.add("bt-nolines");
    for (const edge of ["top", "bottom"]) task("pen", band, sec, [], { edge, nodes: () => tileColumns(band) });
  } else {
    task("pen", sec, sec, [gv], { edge: "top", nodes: () => { const x = box(first).x; return [0, x, innerWidth / 2, innerWidth - x, innerWidth]; } });
  }
  if (sec.matches(FILL)) { holder.set(sec, task("fill", sec, sec)); sec.classList.add("bt-bare"); }
  for (const el of sec.querySelectorAll(`${FILL}, ${RECT}, ${GROUP}, ${TEXT}`)) {
    const up = container(el), from = twin(el);
    if (el.matches(FILL)) { holder.set(el, task("fill", el, sec, [up])); el.classList.add("bt-bare"); }
    else if (el.matches(RECT)) {
      const draw = task("draw", el, sec, [up, from], { from });
      holder.set(el, draw);
      task("style", el, sec, [draw]);
      el.classList.add("bt-wait", "bt-t");
    } else if (el.matches(GROUP)) holder.set(el, task("group", el, sec, [up, from], { from }));
    else if (!el.querySelector(TEXT)) { task("text", el, sec, [up]); el.classList.add("bt-wait", "bt-t"); }
  }
}
// a box is styled only once everything inside it is in place
for (const t of tasks) if (t.kind === "style") t.deps.push(...tasks.filter((x) => x.kind !== "style" && x.el !== t.el && t.el.contains(x.el)));
function tileColumns(band) {
  const cols = [...new Set([...band.querySelectorAll(".tile")].map((t) => Math.round(box(t).x)))].sort((a, b) => a - b);
  const r = box(band.querySelector(".tiles") || band);
  return [0, ...cols, r.x + r.w, innerWidth];
}
function finish(t) {
  if (t.state === "done") return;
  t.state = "done";
  t.end = time;
  const el = t.el;
  if (t.kind === "draw") { el.classList.remove("bt-wait"); el.classList.add("bt-gray"); el.style.clipPath = ""; }
  if (t.kind === "style") unGray(el);
  if (t.kind === "text") { el.classList.remove("bt-wait"); el.style.clipPath = ""; }
  if (t.kind === "fill") el.classList.remove("bt-bare");
  if (t.kind === "pen" && el.classList.contains("band") && tasks.every((x) => x.kind !== "pen" || x.el !== el || x.state === "done")) el.classList.remove("bt-nolines");
}
function unGray(el) {
  el.classList.remove("bt-wait");
  el.style.clipPath = "";
  el.style.transition = "background-color .35s, border-radius .35s, box-shadow .35s, color .35s";
  el.classList.remove("bt-gray");
  setTimeout(() => { el.style.transition = ""; }, 450);
}
// a keyboard user who reaches something not yet built gets it at once
document.addEventListener("focusin", (e) => {
  for (const t of tasks) if (t.el.contains(e.target) && t.kind !== "guide" && t.kind !== "pen") finish(t);
});

/* ------------------------------------------------------------ the layer */
const layer = document.createElement("div");
layer.className = "bt-layer";
layer.setAttribute("aria-hidden", "true");   // a show of the build; the page itself carries the content
document.body.append(layer);
// the layer spans the whole document and scrolls with it natively, so nothing drawn on it lags the page
new ResizeObserver(() => { layer.style.height = root.scrollHeight + "px"; }).observe(document.body);
const rulers = document.createElement("canvas"), logo = document.createElement("div");
rulers.className = "bt-rulers"; logo.className = "bt-logo";
rulers.setAttribute("aria-hidden", "true"); logo.setAttribute("aria-hidden", "true");
document.body.append(rulers, logo);   // these two stay put on screen
const rctx = rulers.getContext("2d");
const add = (cls, html = "", color) => {
  const n = document.createElement("div");
  n.className = cls;
  if (color) n.style.setProperty("--c", color);
  n.innerHTML = html;
  layer.append(n);
  return n;
};
const put = (n, x, y, w, h) => {   // doc coordinates in, screen out
  n.style.transform = `translate(${x}px,${y}px)`;
  if (w !== undefined) { n.style.width = Math.max(0, w) + "px"; n.style.height = Math.max(0, h) + "px"; }
};
const HANDLES = "<i></i><i></i><i></i><i></i>";

/* ---------------------------------------------------------- the cursors */
const SHAPES = {
  arrow: `<path class="fill" d="M4 3v15.5l4.2-4 3 6.4 2.8-1.2-3-6.3h6z"/>`,
  text: `<path class="halo" d="M7 3h8M11 3v16M7 19h8"/><path class="line" d="M7 3h8M11 3v16M7 19h8"/>`,
  cross: `<path class="halo" d="M11 3v16M3 11h16"/><path class="line" d="M11 3v16M3 11h16"/>`,
  pen: `<path class="fill" d="M3 19l2.5-8.5L13 4l5 5-6.5 7.5z"/><circle cx="9.5" cy="12.5" r="1.6" fill="#fff"/>`,
  ew: `<path class="halo" d="M3 11h16M3 11l4-4M3 11l4 4M19 11l-4-4M19 11l-4 4"/><path class="line" d="M3 11h16M3 11l4-4M3 11l4 4M19 11l-4-4M19 11l-4 4"/>`,
  ns: `<path class="halo" d="M11 3v16M11 3l-4 4M11 3l4 4M11 19l-4-4M11 19l4-4"/><path class="line" d="M11 3v16M11 3l-4 4M11 3l4 4M11 19l-4-4M11 19l4-4"/>`,
};
const OFFSET = { arrow: [-3, -2], pen: [-2, -19] };
const cursors = [];
let made = 0, workers = 0;
function makeCursor(x, y) {
  const color = COLORS[made++ % COLORS.length];
  const c = { x, y, color, el: add("bt-cur", "", color), shape: "", task: null, gen: null, idle: 0, leaving: false, worked: false, press: 0, angle: 0, hl: null, phase: rand(0, 6.3), orbit: rand(120, 140) };
  shape(c, "arrow");
  cursors.push(c);
  return c;
}
function shape(c, s) {
  if (c.shape === s) return;
  c.shape = s;
  const [dx, dy] = OFFSET[s] || [-11, -11];
  c.el.innerHTML = `<svg viewBox="0 0 22 22" style="left:${dx}px;top:${dy}px">${SHAPES[s]}</svg>`;
}

let tempo = 2, time = 0;
function* wait(s) { let t = 0; while (t < s) t += (yield) * tempo; }
function* moveTo(c, target, speed = 1, onStep) {
  const x0 = c.x, y0 = c.y;
  let p = target();
  const d = Math.hypot(p.x - x0, p.y - y0);
  const dur = clamp(0.12 + Math.sqrt(d) * 0.021, 0.14, 0.9) / speed;
  const bend = (Math.random() < 0.5 ? -1 : 1) * rand(0.04, 0.14) * Math.min(d, 600);   // hands move in arcs
  for (let t = 0; t < dur;) {
    t += (yield) * tempo;
    const k = ease(Math.min(1, t / dur)), b = Math.sin(Math.PI * k) * bend;
    p = target();
    const dx = p.x - x0, dy = p.y - y0, len = Math.hypot(dx, dy) || 1;
    c.x = x0 + dx * k - (dy / len) * b;
    c.y = y0 + dy * k + (dx / len) * b;
    onStep?.();
  }
  p = target(); c.x = p.x; c.y = p.y; onStep?.();
}
function* click(c) { c.press = 1; yield* wait(0.07); c.press = 0; }
function* glide(dur, step) {   // a straight drag, eased, calling step(k) every frame
  for (let k = 0; k < 1;) { k = Math.min(1, k + (yield) * tempo / dur); step(ease(k)); }
}

/* what each kind of task looks like */
function* pullGuide(c, t) {
  const line = add(`bt-guide ${t.axis}`);
  t.line = line;
  if (t.axis === "v") {
    shape(c, "ew");
    yield* moveTo(c, () => ({ x: scrollX + 9, y: clamp(c.y, scrollY + 80, scrollY + innerHeight - 80) }));
    c.press = 1;
    const y = c.y - scrollY;
    yield* moveTo(c, () => ({ x: t.at(), y: scrollY + y }), 0.8, () => put(line, c.x, 0));
  } else {
    shape(c, "ns");
    yield* moveTo(c, () => ({ x: clamp(c.x, scrollX + 80, scrollX + innerWidth - 80), y: scrollY + 9 }));
    c.press = 1;
    const x = c.x;
    yield* moveTo(c, () => ({ x, y: t.at() }), 0.8, () => put(line, 0, c.y));
  }
  c.press = 0;
  t.placed = true;
}
function* drawPen(c, t) {
  shape(c, "pen");
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", "bt-pen");
  layer.append(svg);
  t.svg = svg;
  const y = () => { const b = box(t.el); return t.edge === "top" ? b.y : b.y + b.h; };
  const nodes = t.nodes();
  t.placed = 0;
  t.draw = () => {   // redrawn every frame, so the line rides along with the page
    const yy = y(), xs = nodes.slice(0, t.placed);
    const tail = t.placed < nodes.length && c.task === t ? [`${c.x},${c.y}`] : [];
    svg.innerHTML = `<polyline points="${[...xs.map((x) => `${x},${yy}`), ...tail].join(" ")}"/>` + xs.map((x) => `<circle cx="${x}" cy="${yy}" r="3.5"/>`).join("");
  };
  for (let i = 0; i < nodes.length; i++) {
    yield* moveTo(c, () => ({ x: nodes[i], y: y() }), i ? 1.4 : 1);
    yield* click(c);
    t.placed = i + 1;
  }
}
function* dragOut(c, t) {   // a gray placeholder, dragged corner to corner
  if (t.from) return yield* duplicate(c, t, true);
  const el = t.el;
  shape(c, "cross");
  const sel = add("bt-box", HANDLES + `<b class="bt-badge"></b>`);
  yield* moveTo(c, () => box(el));
  c.press = 1;
  el.classList.add("bt-gray");
  const b0 = box(el);
  yield* glide(clamp(0.25 + Math.sqrt(b0.w * b0.h) / 900, 0.25, 1), (k) => {
    const b = box(el), w = b.w * k, h = b.h * k;
    c.x = b.x + w; c.y = b.y + h; c.hl = { x: b.x, y: b.y, w, h };
    el.style.clipPath = `inset(0 ${b.w - w}px ${b.h - h}px 0)`;
    put(sel, b.x, b.y, w, h);
    sel.lastChild.textContent = `${Math.round(w)} × ${Math.round(h)}`;
  });
  c.press = 0;
  finish(t);
  yield* wait(0.2);
  sel.remove(); c.hl = null;
}
function* duplicate(c, t, gray) {   // select the one before, alt-drag a copy into place
  shape(c, "arrow");
  const src = t.from.el, el = t.el;
  const sel = add("bt-box dup");
  yield* moveTo(c, () => { const b = box(src); return { x: b.x + b.w / 2, y: b.y + b.h / 2 }; });
  yield* click(c);
  const ghost = add(`bt-box dup${gray ? " ghost" : ""}`), gap = add("bt-gap");
  const a = box(src);
  put(sel, a.x, a.y, a.w, a.h);
  c.press = 1;
  yield* glide(0.45, (k) => {
    const s = box(src), d = box(el), x = s.x + (d.x - s.x) * k, y = s.y + (d.y - s.y) * k;
    put(sel, s.x, s.y, s.w, s.h);
    put(ghost, x, y, d.w, d.h);
    c.x = x + d.w / 2; c.y = y + d.h / 2;
    const across = Math.abs(d.x - s.x) > Math.abs(d.y - s.y);
    gap.textContent = Math.max(0, Math.round(across ? x - (s.x + s.w) : y - (s.y + s.h)));
    put(gap, across ? s.x + s.w + 2 : s.x + s.w / 2, across ? s.y + s.h / 2 - 7 : s.y + s.h + 2);
  });
  c.press = 0;
  finish(t);
  yield* wait(0.15);
  sel.remove(); ghost.remove(); gap.remove();
}
function* group(c, t) {   // a frame for the item; copies come from the one before
  if (t.from) return yield* duplicate(c, t, false);
  shape(c, "cross");
  const sel = add("bt-box dup");
  yield* moveTo(c, () => box(t.el));
  c.press = 1;
  yield* glide(0.4, (k) => { const b = box(t.el); put(sel, b.x, b.y, b.w * k, b.h * k); c.x = b.x + b.w * k; c.y = b.y + b.h * k; });
  c.press = 0;
  yield* wait(0.1);
  sel.remove();
}
function* restyle(c, t) {   // click the gray box; it takes on its real colour, corners and shadow
  shape(c, "arrow");
  const sel = add("bt-box", HANDLES);
  yield* moveTo(c, () => { const b = box(t.el); return { x: b.x + b.w * 0.5, y: b.y + Math.min(b.h / 2, 40) }; });
  const b = box(t.el);
  put(sel, b.x, b.y, b.w, b.h);
  yield* click(c);
  finish(t);
  yield* wait(0.2);
  sel.remove();
}
function lineHeight(el) {
  const cs = getComputedStyle(el), v = parseFloat(cs.lineHeight);
  return Number.isNaN(v) ? parseFloat(cs.fontSize) * 1.2 : v;
}
function* typeText(c, t) {
  shape(c, "text");
  const el = t.el, lh = lineHeight(el), frame = add("bt-box"), caret = add("bt-caret");
  caret.style.height = lh * 0.8 + "px";
  yield* moveTo(c, () => { const b = box(el); return { x: b.x + 4, y: b.y + lh / 2 }; });
  yield* click(c);
  const dur = Math.min(3.5, 0.15 + el.textContent.trim().length * rand(0.012, 0.03));
  yield* glide(dur, (k) => {
    const b = box(el), lines = Math.max(1, Math.round(b.h / lh)), pos = Math.min(k * lines, lines - 1e-6);
    const i = Math.floor(pos), x = (pos - i) * b.w, y = i * lh;
    el.style.clipPath = `polygon(0 0,100% 0,100% ${y}px,${x}px ${y}px,${x}px ${y + lh}px,0 ${y + lh}px)`;
    put(frame, b.x, b.y, b.w, Math.min(b.h, y + lh));
    put(caret, b.x + x, b.y + y + lh * 0.1);
    c.x = b.x + x + 6; c.y = b.y + y + lh * 0.55;
  });
  finish(t);
  caret.remove();
  yield* wait(0.12);
  frame.remove();
}
function* fill(c, t) {
  shape(c, "arrow");
  yield* moveTo(c, () => { const b = box(t.el); return { x: b.x + 60, y: clamp(b.y + 60, scrollY + 90, scrollY + innerHeight - 90) }; });
  yield* click(c);
}
function* hold() { for (;;) yield; }   // a cursor with nothing to do stays where it is, then leaves
function* leave(c) {
  shape(c, "arrow");
  const right = c.x - scrollX > innerWidth / 2;
  yield* moveTo(c, () => ({ x: scrollX + (right ? innerWidth + 80 : -80), y: c.y }), 0.8);
}
const RUN = { guide: pullGuide, pen: drawPen, draw: dragOut, style: restyle, group, text: typeText, fill };
function* work(c, t) { yield* RUN[t.kind](c, t); finish(t); }

/* ------------------------------------------------------------ scheduling */
let open = [], openAt = -1;
function available() {   // measured a few times a second, not every frame
  if (time - openAt < 0.12) return open;
  openAt = time;
  open = [];
  for (const t of tasks) {
    if (t.state !== "wait" || !t.deps.every((d) => d.state === "done")) continue;
    if (t.kind === "style" && time - t.deps[0].end < GRAY_HOLD_S) continue;   // placeholders stay gray for a beat
    const r = t.el.getBoundingClientRect();
    if (t.kind !== "guide" && t.kind !== "pen" && (!r.width || !r.height)) { finish(t); continue; }   // not shown at this size, or closed
    if (r.top > innerHeight + 40) continue;   // not reached yet
    t.top = r.top; t.bottom = r.bottom;
    open.push(t);
  }
  return open;
}
function pick(c, list) {   // on screen first, then what was skipped above; nearest first
  let best = null, score = Infinity;
  for (const t of list) {
    const above = t.bottom < 0 ? 1 : 0;
    const s = above * 1e6 + Math.abs(Math.max(t.top, 0) + scrollY - c.y) * 0.4 + (above ? -t.top : Math.max(t.top, 0)) * 0.6;
    if (s < score) { score = s; best = t; }
  }
  return best;
}

/* ---------------------------------------------------------------- rulers */
function drawRulers() {
  const dpr = Math.min(devicePixelRatio || 1, 2), W = innerWidth, H = innerHeight, R = 18;
  if (rulers.width !== W * dpr || rulers.height !== H * dpr) { rulers.width = W * dpr; rulers.height = H * dpr; }
  rctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  rctx.clearRect(0, 0, W, H);
  rctx.fillStyle = "#2c2c2c";
  rctx.fillRect(0, 0, W, R); rctx.fillRect(0, 0, R, H);
  rctx.fillStyle = "rgb(13 153 255/.35)";   // what is being drawn shows on the rulers
  for (const c of cursors) if (c.hl) {
    rctx.fillRect(c.hl.x - scrollX, 0, c.hl.w, R);
    rctx.fillRect(0, c.hl.y - scrollY, R, c.hl.h);
  }
  rctx.strokeStyle = "#5c5c5c"; rctx.fillStyle = "#8c8c8c"; rctx.font = "500 9px Instrument Sans, system-ui, sans-serif";
  rctx.beginPath();
  for (let x = 0; x < W; x += 10) { const big = x % 100 === 0; rctx.moveTo(x + 0.5, R); rctx.lineTo(x + 0.5, R - (big ? 8 : 4)); if (big && x) rctx.fillText(x, x + 3, 9); }
  for (let y = Math.floor(scrollY / 10) * 10; y < scrollY + H; y += 10) {
    const sy = y - scrollY + 0.5, big = y % 100 === 0;
    rctx.moveTo(R, sy); rctx.lineTo(R - (big ? 8 : 4), sy);
    if (big && sy > R) { rctx.save(); rctx.translate(9, sy - 3); rctx.rotate(-Math.PI / 2); rctx.fillText(y, 0, 0); rctx.restore(); }
  }
  rctx.stroke();
  rctx.fillStyle = "#2c2c2c"; rctx.fillRect(0, 0, R, R);
}

/* ------------------------------------------------------------- the loop */
let started = false, flockFrom = 0, spawnWait = 0, vel = 0, lastScroll = scrollY, last = performance.now(), busyUntil = 0;
const start = () => {
  if (started) return;
  started = true;
  logo.classList.add("gone");
  for (const c of cursors) { c.gen = null; c.angle = 0; }
};
addEventListener("scroll", () => { if (scrollY > 4) start(); }, { passive: true });
addEventListener("keydown", start);
for (let i = 0; i < INTRO_CURSORS; i++) {
  const c = makeCursor(scrollX + innerWidth / 2, scrollY + innerHeight / 2);
  c.phase = (i / INTRO_CURSORS) * Math.PI * 2;
  c.orbit = rand(95, 110);
}
function ring(c, dt, cx, cy, spin) {   // the swarm circles a point, arrows pointing along the circle
  const a = c.phase + time * spin, k = Math.min(1, dt * 4);
  c.x += (cx + Math.cos(a) * c.orbit - c.x) * k;
  c.y += (cy + Math.sin(a) * c.orbit - c.y) * k;
  c.angle = (a * 180) / Math.PI + 90 + 135;
}
const countLine = document.createElement("p");
countLine.className = "bt-count";
const sayCount = () => { countLine.textContent = T("build.count").replace("{n}", workers); };
addEventListener("ownvoice:lang", () => countLine.isConnected && sayCount());

function schedule(dt) {
  const list = available(), busy = cursors.filter((c) => c.task).length;
  tempo = clamp(1.4 + vel / 1100 + (list.length / Math.max(1, cursors.length)) * 0.4, 1.4, 3.5);
  const want = clamp(MIN_CURSORS + Math.floor(vel / 40) + Math.floor(list.length / 2), MIN_CURSORS, MAX_CURSORS);
  spawnWait -= dt;
  if (cursors.filter((c) => !c.leaving).length < want && list.length > busy && spawnWait <= 0) {
    makeCursor(scrollX + (Math.random() < 0.5 ? -40 : innerWidth + 40), scrollY + rand(0.2, 0.8) * innerHeight);
    spawnWait = 0.035;
  }
  for (const c of cursors) {
    if (c.task || c.leaving) continue;
    const t = pick(c, list);
    if (!t) continue;
    list.splice(list.indexOf(t), 1);
    t.state = "active";
    c.task = t; c.gen = work(c, t); c.idle = 0;
    if (!c.worked) { c.worked = true; workers++; }
  }
}
function step(c, dt) {
  if (!c.task) {
    c.idle += dt;
    if (!c.leaving && c.idle > IDLE_LEAVE_S) { c.leaving = true; c.gen = leave(c); }
    c.gen ??= hold();
  }
  if (!c.gen.next(dt).done) return true;
  c.task = null; c.gen = null; c.hl = null;
  if (!c.leaving) return true;
  c.el.remove();
  cursors.splice(cursors.indexOf(c), 1);
  return false;
}
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now; time += dt;
  vel = Math.max(vel * Math.exp(-dt * 1.2), (Math.abs(scrollY - lastScroll) / Math.max(dt, 0.001)) * 0.3);
  lastScroll = scrollY;
  if (!started && time > AUTO_START_S) start();
  const allDone = tasks.every((t) => t.state === "done");

  if (!started) for (const c of cursors) ring(c, dt, scrollX + innerWidth / 2, scrollY + innerHeight / 2, 0.5);
  else if (allDone) {
    if (!flockFrom) { flockFrom = time; document.querySelector(".foot-card>div")?.append(countLine); sayCount(); }
    for (const c of cursors) if (!c.leaving) { c.leaving = true; c.gen = leave(c); }   // done: everyone heads off
  } else schedule(dt);

  for (const c of [...cursors]) {
    if (((started && !allDone) || c.leaving) && !step(c, dt)) continue;
    c.el.style.transform = `translate(${c.x}px,${c.y}px) rotate(${c.angle}deg) scale(${1 - c.press * 0.15})`;
  }
  for (const t of tasks) {
    t.draw?.();
    if (t.line && t.placed) put(t.line, t.axis === "v" ? t.at() : 0, t.axis === "v" ? 0 : t.at());
    // guides and pen lines are scaffolding: they fade once their section is built
    if ((t.line || t.svg) && !t.faded && tasks.every((x) => x.sec !== t.sec || x.state === "done" || x === t)) {
      t.faded = true;
      (t.line || t.svg).style.opacity = 0;
    }
  }
  if (cursors.some((c) => c.task && c.task.kind !== "style")) busyUntil = time + 0.8;
  rulers.classList.toggle("on", started && time < busyUntil);
  if (rulers.classList.contains("on")) drawRulers();
  if (flockFrom && !cursors.length) { layer.remove(); rulers.remove(); logo.remove(); return; }   // everyone has gone home
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
})();
