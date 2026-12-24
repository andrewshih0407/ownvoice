/* Builds buildpage.html on screen. Every element marked data-b is put in place by a cursor:
     line  drawn with a pen          box   dragged out as a gray placeholder, styled a moment later
     text  typed into a text box     path  traced with a pen
     fill  a section background poured in
   Cursors move at an ordinary hand speed; the page goes up quickly because many work at once.
   They build in reading order, a little ahead of the reader, and leave when there is nothing left.
   Content is only clipped, never removed, so screen readers and keyboards always get the page;
   with reduced motion this script does nothing and the page is simply there. */
(() => {
const root = document.documentElement;
if (!root.classList.contains("bt")) return;

const COLORS = ["#f24e1e", "#a259ff", "#1abcfe", "#0acf83", "#ff7262", "#ffc700", "#9747ff", "#e8467c", "#14ae5c", "#0d99ff", "#ff8a00", "#2448e0"];
const MAX_AGENTS = 40;
const AHEAD = 1.6;          // build down to this many screen heights below the top of the view
const START_S = 0.35, SPAWN_GAP_S = 0.05, IDLE_LEAVE_S = 0.8, GRAY_HOLD_S = 0.6;
const TYPE_CPS = 38;        // characters a second, per cursor
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const T = window.T || ((k) => k);
const box = (el) => { const r = el.getBoundingClientRect(); return { x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height }; };

/* ------------------------------------------------------------------ tasks */
const tasks = [], made = new Map();   // element -> the task that puts it on the page
const bySection = new Map();          // section -> its tasks, so a finished section can drop its frame lines
const add = (kind, el, deps, extra) => {
  const t = { kind, el, deps: deps.filter(Boolean), state: "wait", ...extra };
  tasks.push(t);
  const sec = el.closest(".s, .nav");
  if (sec) { if (!bySection.has(sec)) bySection.set(sec, []); bySection.get(sec).push(t); }
  return t;
};
for (const el of document.querySelectorAll("[data-b]")) {
  const kind = el.dataset.b;
  const up = made.get(el.parentElement?.closest("[data-b]"));
  // everything in a section waits for the section's first line, so each section starts as a frame
  const firstLine = el.closest(".s, .nav")?.querySelector('[data-b="line"]');
  const frame = kind !== "line" && kind !== "fill" && firstLine ? made.get(firstLine) : null;   // a fill comes first: its lines sit on it
  if (kind === "box") {
    const draw = add("draw", el, [up, frame]);
    made.set(el, draw);
    add("style", el, [draw], { draw });
    el.classList.add(el.querySelector("[data-b]") ? "bt-shell" : "bt-leaf");
  } else {
    made.set(el, add(kind, el, [up, frame]));
  }
  if (kind === "path") el.style.setProperty("--len", el.getTotalLength());
  el.classList.add("bt-wait");
}

let time = 0;
function finish(t) {
  if (t.state === "done") return;
  t.state = "done";
  t.end = time;
  const el = t.el;
  const sec = el.closest(".s, .nav");
  if (sec && bySection.get(sec)?.every((x) => x.state === "done")) sec.classList.add("bt-built");
  el.style.clipPath = "";
  if (t.kind === "draw") { el.classList.add("bt-gray"); el.classList.remove("bt-wait"); return; }
  if (t.kind === "style") {
    el.classList.add("bt-styling");
    el.classList.remove("bt-gray", "bt-wait");
    setTimeout(() => el.classList.remove("bt-styling"), 500);
    return;
  }
  if (t.kind === "fill") el.classList.add("bt-fillin");
  if (t.kind === "path") { el.style.strokeDashoffset = ""; el.style.strokeDasharray = ""; }
  el.classList.remove("bt-wait");
}
// someone tabbing ahead of the build gets what they reach at once
document.addEventListener("focusin", (e) => {
  for (const t of tasks) if (t.el.contains(e.target)) finish(t);
});

/* ------------------------------------------------------------------ layer */
const layer = document.createElement("div");
layer.className = "bt-layer";
layer.setAttribute("aria-hidden", "true");   // a show of the build; the page itself carries the content
document.body.append(layer);
// the layer spans the whole document and scrolls with it, so nothing drawn on it lags the page
new ResizeObserver(() => { layer.style.height = root.scrollHeight + "px"; }).observe(document.body);
const rulers = document.createElement("canvas");
rulers.className = "bt-rulers";
rulers.setAttribute("aria-hidden", "true");
document.body.append(rulers);
const rctx = rulers.getContext("2d");
const mark = (cls, html = "") => { const n = document.createElement("div"); n.className = cls; n.innerHTML = html; layer.append(n); return n; };
const put = (n, x, y, w, h) => {
  n.style.transform = `translate(${x}px,${y}px)`;
  if (w !== undefined) { n.style.width = Math.max(0, w) + "px"; n.style.height = Math.max(0, h) + "px"; }
};
const HANDLES = "<i></i><i></i><i></i><i></i>";

/* ---------------------------------------------------------------- cursors */
const SHAPES = {
  arrow: `<path class="fill" d="M4 3v15.5l4.2-4 3 6.4 2.8-1.2-3-6.3h6z"/>`,
  text: `<path class="halo" d="M7 3h8M11 3v16M7 19h8"/><path class="line" d="M7 3h8M11 3v16M7 19h8"/>`,
  cross: `<path class="halo" d="M11 3v16M3 11h16"/><path class="line" d="M11 3v16M3 11h16"/>`,
  pen: `<path class="fill" d="M3 19l2.5-8.5L13 4l5 5-6.5 7.5z"/><circle cx="9.5" cy="12.5" r="1.6" fill="#fff"/>`,
};
const OFFSET = { arrow: [-3, -2], pen: [-2, -19] };   // where each shape's hot spot sits
const agents = [];
let spawned = 0, workers = 0;
function spawn(x, y) {
  const el = mark("bt-cur");
  el.style.setProperty("--c", COLORS[spawned++ % COLORS.length]);
  const a = { x, y, el, shape: "", task: null, gen: null, idle: 0, leaving: false, worked: false, press: 0 };
  shape(a, "arrow");
  agents.push(a);
  return a;
}
function shape(a, s) {
  if (a.shape === s) return;
  a.shape = s;
  const [dx, dy] = OFFSET[s] || [-11, -11];
  a.el.innerHTML = `<svg viewBox="0 0 22 22" style="left:${dx}px;top:${dy}px">${SHAPES[s]}</svg>`;
}

function* wait(s) { for (let t = 0; t < s;) t += yield; }
function* moveTo(a, target) {   // an unhurried hand: a slight arc, eased at both ends
  const x0 = a.x, y0 = a.y;
  let p = target();
  const d = Math.hypot(p.x - x0, p.y - y0);
  const dur = clamp(0.25 + Math.sqrt(d) * 0.018, 0.3, 0.9);
  const bend = (Math.random() < 0.5 ? -1 : 1) * rand(0.04, 0.12) * Math.min(d, 500);
  for (let t = 0; t < dur;) {
    t += yield;
    const k = ease(Math.min(1, t / dur)), b = Math.sin(Math.PI * k) * bend;
    p = target();
    const dx = p.x - x0, dy = p.y - y0, len = Math.hypot(dx, dy) || 1;
    a.x = x0 + dx * k - (dy / len) * b;
    a.y = y0 + dy * k + (dx / len) * b;
  }
  p = target(); a.x = p.x; a.y = p.y;
}
function* glide(dur, step) { for (let k = 0; k < 1;) { k = Math.min(1, k + (yield) / dur); step(ease(k)); } }
function* click(a) { a.press = 1; yield* wait(0.08); a.press = 0; }

function* drawLine(a, t) {
  shape(a, "pen");
  const el = t.el, b0 = box(el), down = b0.h > b0.w;
  yield* moveTo(a, () => box(el));
  a.press = 1;
  yield* glide(clamp((down ? b0.h : b0.w) / 1100, 0.35, 1.1), (k) => {
    const b = box(el);
    el.style.clipPath = down ? `inset(0 0 ${(1 - k) * 100}% 0)` : `inset(0 ${(1 - k) * 100}% 0 0)`;
    a.x = b.x + (down ? 0 : b.w * k); a.y = b.y + (down ? b.h * k : 0);
  });
  a.press = 0;
}
function* dragBox(a, t) {
  shape(a, "cross");
  const el = t.el, up = el.dataset.from === "bottom";
  const sel = mark("bt-box", HANDLES + `<b class="bt-badge"></b>`);
  yield* moveTo(a, () => { const b = box(el); return { x: b.x, y: up ? b.y + b.h : b.y }; });
  a.press = 1;
  el.classList.add("bt-gray");
  const b0 = box(el);
  yield* glide(clamp(0.3 + Math.sqrt(b0.w * b0.h) / 1100, 0.3, 0.8), (k) => {
    const b = box(el), w = b.w * k, h = b.h * k, y = up ? b.y + b.h - h : b.y;
    el.style.clipPath = up ? `inset(${b.h - h}px ${b.w - w}px 0 0)` : `inset(0 ${b.w - w}px ${b.h - h}px 0)`;
    put(sel, b.x, y, w, h);
    sel.lastChild.textContent = `${Math.round(w)} × ${Math.round(h)}`;
    a.x = b.x + w; a.y = up ? y : b.y + h;
  });
  a.press = 0;
  finish(t);
  yield* wait(0.15);
  sel.remove();
}
function* restyle(a, t) {   // click the placeholder; it takes on its colour, corners and shadow
  shape(a, "arrow");
  const sel = mark("bt-box", HANDLES);
  yield* moveTo(a, () => { const b = box(t.el); return { x: b.x + b.w / 2, y: b.y + Math.min(b.h / 2, 60) }; });
  const b = box(t.el);
  put(sel, b.x, b.y, b.w, b.h);
  yield* click(a);
  finish(t);
  yield* wait(0.12);
  sel.remove();
}
function lineHeight(el) {
  const cs = getComputedStyle(el), v = parseFloat(cs.lineHeight);
  return Number.isNaN(v) ? parseFloat(cs.fontSize) * 1.25 : v;
}
function* typeText(a, t) {
  shape(a, "text");
  const el = t.el, lh = lineHeight(el), frame = mark("bt-box"), caret = mark("bt-caret");
  caret.style.height = lh * 0.8 + "px";
  yield* moveTo(a, () => { const b = box(el); return { x: b.x, y: b.y + lh / 2 }; });
  yield* click(a);
  yield* glide(clamp(el.textContent.trim().length / TYPE_CPS, 0.3, 2.6), (k) => {
    const b = box(el), lines = Math.max(1, Math.round(b.h / lh)), pos = Math.min(k * lines, lines - 1e-6);
    const i = Math.floor(pos), x = (pos - i) * b.w, y = i * lh;
    el.style.clipPath = `polygon(0 0,100% 0,100% ${y}px,${x}px ${y}px,${x}px ${y + lh}px,0 ${y + lh}px)`;
    put(frame, b.x, b.y, b.w, Math.min(b.h, y + lh));
    put(caret, b.x + x, b.y + y + lh * 0.1);
    a.x = b.x + x + 5; a.y = b.y + y + lh * 0.55;
  });
  finish(t);
  caret.remove();
  yield* wait(0.1);
  frame.remove();
}
function* tracePath(a, t) {
  shape(a, "pen");
  const el = t.el, len = el.getTotalLength();
  const at = (k) => {
    const q = el.getPointAtLength(len * k), p = new DOMPoint(q.x, q.y).matrixTransform(el.getScreenCTM());
    return { x: p.x + scrollX, y: p.y + scrollY };
  };
  yield* moveTo(a, () => at(0));
  a.press = 1;
  yield* glide(0.7, (k) => { el.style.strokeDashoffset = len * (1 - k); const p = at(k); a.x = p.x; a.y = p.y; });
  a.press = 0;
}
function* pour(a, t) {
  shape(a, "arrow");
  yield* moveTo(a, () => { const b = box(t.el); return { x: b.x + 70, y: clamp(b.y + 70, scrollY + 90, scrollY + innerHeight - 90) }; });
  yield* click(a);
}
function* hold() { for (;;) yield; }   // nothing to do: stay put, then leave
function* leave(a) {
  shape(a, "arrow");
  const right = a.x - scrollX > innerWidth / 2;
  yield* moveTo(a, () => ({ x: scrollX + (right ? innerWidth + 60 : -60), y: a.y }));
}
const RUN = { line: drawLine, draw: dragBox, style: restyle, text: typeText, path: tracePath, fill: pour };
function* work(a, t) { yield* RUN[t.kind](a, t); finish(t); }

/* ------------------------------------------------------------- scheduling */
let open = [], openAt = -1;
function available() {   // measured a few times a second, not every frame
  if (time - openAt < 0.1) return open;
  openAt = time;
  open = [];
  for (const t of tasks) {
    if (t.state !== "wait" || !t.deps.every((d) => d.state === "done")) continue;
    if (t.kind === "style" && time - t.draw.end < GRAY_HOLD_S) continue;   // placeholders stay gray for a beat
    const r = t.el.getBoundingClientRect();
    if (!r.width && !r.height) { finish(t); continue; }   // not shown at this width
    if (r.top > innerHeight * AHEAD) continue;            // not reached yet
    t.top = r.top + scrollY;
    open.push(t);
  }
  return open.sort((p, q) => p.top - q.top);   // reading order
}
let spawnWait = 0;
function schedule(dt) {
  spawnWait -= dt;
  for (const t of available()) {
    if (t.state !== "wait") continue;
    const b = box(t.el), cx = b.x + b.w / 2, cy = b.y + Math.min(b.h, 200) / 2;
    let best = null, dist = Infinity;
    for (const a of agents) {
      if (a.task || a.leaving) continue;
      const d = Math.hypot(a.x - cx, a.y - cy);
      if (d < dist) { dist = d; best = a; }
    }
    if (!best) {
      if (agents.length >= MAX_AGENTS || spawnWait > 0) break;
      spawnWait = SPAWN_GAP_S;   // a new cursor comes in from the nearer side
      best = spawn(scrollX + (cx - scrollX < innerWidth / 2 ? -30 : innerWidth + 30), clamp(cy, scrollY + 40, scrollY + innerHeight - 40));
    }
    t.state = "active";
    best.task = t; best.gen = work(best, t); best.idle = 0;
    if (!best.worked) { best.worked = true; workers++; }
  }
}
function step(a, dt) {
  if (!a.task) {
    a.idle += dt;
    if (!a.leaving && a.idle > IDLE_LEAVE_S) { a.leaving = true; a.gen = leave(a); }
    a.gen ??= hold();
  }
  if (!a.gen.next(dt).done) return true;
  a.task = null; a.gen = null;
  if (!a.leaving) return true;
  a.el.remove();
  agents.splice(agents.indexOf(a), 1);
  return false;
}

/* ----------------------------------------------------------------- rulers */
function drawRulers() {
  const dpr = Math.min(devicePixelRatio || 1, 2), W = innerWidth, H = innerHeight, R = 18;
  if (rulers.width !== W * dpr || rulers.height !== H * dpr) { rulers.width = W * dpr; rulers.height = H * dpr; }
  rctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  rctx.clearRect(0, 0, W, H);
  rctx.fillStyle = "#2c2c2c";
  rctx.fillRect(0, 0, W, R); rctx.fillRect(0, 0, R, H);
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

/* ------------------------------------------------------------------- loop */
const count = document.getElementById("btCount");
const sayCount = () => { if (count) count.textContent = T("build.count").replace("{n}", workers); };
addEventListener("ownvoice:lang", () => count?.textContent && sayCount());
let last = performance.now(), ended = false;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now; time += dt;
  const allDone = tasks.every((t) => t.state === "done");
  if (allDone && !ended) {
    ended = true;
    root.classList.add("bt-done");
    sayCount();
    for (const a of agents) if (!a.task && !a.leaving) { a.leaving = true; a.gen = leave(a); }
  }
  if (time > START_S && !allDone) schedule(dt);
  for (const a of [...agents]) {
    if (!step(a, dt)) continue;
    a.el.style.transform = `translate(${a.x}px,${a.y}px) scale(${1 - a.press * 0.15})`;
  }
  const busy = agents.some((a) => a.task);
  rulers.classList.toggle("on", busy);
  if (busy) drawRulers();
  if (ended && !agents.length) { layer.remove(); setTimeout(() => rulers.remove(), 500); return; }   // everyone has gone
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
})();
