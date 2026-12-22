/* The hero, drawn on the GPU with WebGL2.
   Two layers of the same scene: on top, the ribbon of the sample sentence as slurred speech
   (orange, frayed, flattened); underneath, the same sentence spoken clearly, white on blue.
   The cursor leaves a liquid trail that reveals the clear layer, the way OwnVoice makes the
   speech readable wherever it listens. Scrolling grows that liquid until the screen is blue,
   and the clear ribbon becomes the line that the listening slider flattens.
   Passes per frame: liquid trail (quarter size), thread layer A, thread layer B, one composite. */
(() => {
const canvas = document.getElementById("gl");
const stage = document.getElementById("top");
const gl = canvas.getContext("webgl2", { antialias: false, alpha: false });
if (!gl) { document.documentElement.classList.add("no-gl"); return; }

const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const small = innerWidth < 760;
const STRANDS = small ? 120 : 220, SEGS = small ? 140 : 200;

// Pitch of the clean sample sentence in semitones around its mean, 48 steps, smoothed.
const PITCH = [-0.68,-1.53,-1.97,-1.97,-1.41,-1.22,-0.02,2.86,3.98,2.34,-0.61,-2.41,-2.43,-1.60,-0.88,-1.44,-1.21,1.81,3.60,4.99,5.78,5.06,3.84,1.07,-0.69,0.53,-0.50,-1.77,-0.66,1.87,1.87,-0.58,-1.47,-1.43,-1.29,-1.15,-1.01,-0.62,0.44,0.94,-0.07,-1.09,-0.78,0.37,-0.53,-2.01,-2.84,-3.48];
// Per severity: pitch range kept (project's measured average pitch variation, relative to
// clear), clip length relative to clear (measured durations), and how frayed the line looks.
const SEV = [[1, 1, 0], [0.725, 1.113, 0.05], [0.5, 1.335, 0.11], [0.461, 1.668, 0.2]];
const SLURRED = [0.461, 1.668, 0.13];   // the top layer: severe, slightly less frayed so it stays legible

const THREADS_VS = `#version 300 es
precision highp float;
in vec2 aPos;            // x: position along the thread 0..1, y: side -1 or 1
in vec4 aRnd;            // x: place across the ribbon 0..1, yzw: random
uniform float uRest, uLine, uT, uIntro, uListen, uAmp, uLen, uFray, uAspect, uDpr, uWarm;
uniform vec2 uRes, uPtr;
uniform float uPitch[48];
out vec4 vCol; out float vEdge; out float vHalf;

float pitchAt(float s) {
  // Catmull-Rom through the samples, so the contour has no corners.
  float f = clamp(s, 0., 1.) * 47.; int i = int(floor(f)); float u = fract(f);
  float a = uPitch[max(i - 1, 0)], b = uPitch[i], c = uPitch[min(i + 1, 47)], d = uPitch[min(i + 2, 47)];
  return b + .5 * u * (c - a + u * (2. * a - 5. * b + 4. * c - d + u * (3. * (b - c) + d - a)));
}
vec3 pathAt(float s) {
  float k = aRnd.x, t = uT;
  float X = 1.89 * uAspect * 1.12;
  float yc = mix(uRest, uLine, uListen);
  float sp = (s - .5) / uLen + .5;
  float amp = .062 * uAmp * mix(1., .8, uListen);
  float y = yc + pitchAt(sp) * amp + sin(s * 5.5 + t * .45) * .05 * (1. - uListen);
  float th = 1.05 * sin(s * 3.2 + t * .22) + .45;
  float v = (k - .5) * mix(.75, .22, uListen);
  vec3 clear = vec3((s - .5) * 2. * X, y + v * cos(th), v * sin(th));
  clear.y += sin(s * 11. + aRnd.y * 6.28 + t * .8) * .012;
  // fray: speech that is harder to follow
  clear += uFray * vec3(0., sin(s * 37. + aRnd.z * 60. + t * 1.3), sin(s * 29. + aRnd.w * 50.)) * (.35 + .65 * aRnd.y);
  // the tangle it starts from
  vec3 f = 3. + aRnd.yzw * 6.;
  vec3 knot = vec3(clear.x + sin(s * f.x + aRnd.z * 6.28 + t * .3) * .3, yc + sin(s * f.y * 1.7 + aRnd.w * 6.28 + t * .4) * .42, sin(s * f.z + aRnd.y * 6.28) * .9);
  float m = smoothstep(0., 1., clamp(uIntro * 1.8 - s * .5 - aRnd.y * .3, 0., 1.));
  vec3 p = mix(knot, clear, m);
  // the ribbon leans toward the pointer
  float near = exp(-pow(p.x - uPtr.x, 2.) * 2.2) * (1. - uListen);
  p.y += (uPtr.y - p.y) * near * .12;
  return p;
}
vec4 project(vec3 p) {
  float z = 6. - p.z;                    // camera at z = 6, looking down -z
  float f = 1. / tan(radians(17.5));
  return vec4(p.x * f / uAspect, p.y * f, 0., z);
}
void main() {
  float s = aPos.x;
  vec3 p = pathAt(s), q = pathAt(s + .004);
  vec4 a = project(p), b = project(q);
  vec2 sa = a.xy / a.w * uRes, sb = b.xy / b.w * uRes;
  vec2 n = normalize(vec2(sb.y - sa.y, sa.x - sb.x) + 1e-6);
  vHalf = 1.25 * mix(1., 1.6, uListen) * uDpr * .5 + 1.;
  vEdge = aPos.y * vHalf;
  a.xy += n * aPos.y * vHalf / uRes * a.w;
  gl_Position = a;
  // top layer: amber to orange with a few blue threads; clear layer: white with a few orange
  vec3 warm = aRnd.w > .9 ? vec3(.14, .28, .88) : mix(vec3(1., .77, .42), vec3(1., .42, .12), aRnd.x);
  vec3 cool = aRnd.w > .82 ? vec3(1., .6, .25) : vec3(1.);
  float shade = .82 + .18 * clamp(p.z * .8 + .5, 0., 1.);
  float settled = smoothstep(.2, 1., uIntro);
  vCol = vec4(mix(cool, warm * shade, uWarm), mix(.35, mix(.78, .62, uWarm), settled));
}`;
const THREADS_FS = `#version 300 es
precision highp float;
in vec4 vCol; in float vEdge; in float vHalf;
out vec4 o;
void main() {
  float a = clamp(vHalf - abs(vEdge), 0., 1.) * vCol.a;   // one pixel of soft edge
  o = vec4(vCol.rgb * a, a);
}`;
const QUAD_VS = `#version 300 es
out vec2 vUv;
void main() {
  vec2 p = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.);
  vUv = p * .5 + .5;
  gl_Position = vec4(p, 0., 1.);
}`;
// The liquid trail: last frame's trail, nudged along a slow swirl and fading, plus a soft
// capsule along the path the pointer took since the last frame.
const TRAIL_FS = `#version 300 es
precision highp float;
uniform sampler2D uPrev;
uniform vec2 uA, uB, uSize;
uniform float uR, uDecay, uOn, uT;
in vec2 vUv; out vec4 o;
float seg(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a, ba = b - a;
  return length(pa - ba * clamp(dot(pa, ba) / max(dot(ba, ba), 1e-4), 0., 1.));
}
void main() {
  vec2 swirl = vec2(sin(vUv.y * 9. + uT * .7), cos(vUv.x * 9. - uT * .6)) * .0018;
  float m = texture(uPrev, vUv + swirl).r - uDecay;
  m = max(m, uOn * (1. - smoothstep(uR * .3, uR, seg(vUv * uSize, uA, uB))));
  o = vec4(max(m, 0.), 0., 0., 1.);
}`;
const COMPOSE_FS = `#version 300 es
precision highp float;
uniform sampler2D uA, uB, uTrail, uText;
uniform vec2 uRes, uC;
uniform float uFill, uT, uCopy, uIntro, uShift, uRise;
in vec2 vUv; out vec4 o;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), f.x), f.y);
}
float trail(vec2 uv) { return texture(uTrail, uv).r; }
vec4 text(vec2 uv, float rise) {
  // red: headline, green: paragraph; each rises in on its own beat, then follows the scroll
  // (sampling higher up the texture moves the text down on screen)
  vec2 h = vec2(0., rise * (1. - smoothstep(.25, .7, uIntro)) - uShift);
  vec2 l = vec2(0., rise * (1. - smoothstep(.5, .95, uIntro)) - uShift);
  return vec4(texture(uText, uv + h).r * smoothstep(.25, .7, uIntro), texture(uText, uv + l).g * smoothstep(.5, .95, uIntro), 0., 0.) * uCopy;
}
void main() {
  vec2 uv = vUv, px = uv * uRes;
  float wob = noise(px / 110. + uT * .3) * .6 + noise(px / 43. - uT * .45) * .4;
  float m = trail(uv);
  // the scroll fill: a liquid disc from the last pointer position, its edge wobbling
  float d = length(px - uC) / length(uRes);
  float fill = uFill > 0. ? smoothstep(uFill * 1.25, uFill * 1.25 - .08, d + (wob - .5) * .06) : 0.;
  // a hard threshold on a soft field gives the liquid its edge; fwidth keeps that edge one pixel wide
  float field = max(m + (wob - .5) * .35 * min(m * 2., 1.), fill);
  float aa = fwidth(field) * .75 + 1e-4;
  float r = smoothstep(.42 - aa, .42 + aa, field);
  // where the liquid's edge is, the clear layer bends like light through a drop of water
  vec2 e = 1. / vec2(textureSize(uTrail, 0));
  vec2 g = vec2(trail(uv + vec2(e.x, 0.)) - trail(uv - vec2(e.x, 0.)), trail(uv + vec2(0., e.y)) - trail(uv - vec2(0., e.y)));
  vec2 bend = -g * smoothstep(.3, .42, field) * (1. - smoothstep(.42, .7, field)) * .05;

  vec4 ta = texture(uA, uv), tx = text(uv, uRise);
  vec3 A = vec3(.965, .969, .984) * (1. - ta.a) + ta.rgb;
  A = mix(A, vec3(.051, .086, .212), tx.r);
  A = mix(A, vec3(.325, .365, .514), tx.g);

  vec2 ub = uv + bend;
  vec4 tb = texture(uB, ub), ty = text(ub, uRise);
  vec3 B = mix(vec3(.204, .349, .941), vec3(.141, .282, .878), smoothstep(.0, .9, length(ub - vec2(.7, 1.))));
  B = B * (1. - tb.a) + tb.rgb;
  B = mix(B, vec3(1.), max(ty.r, ty.g * .9));

  o = vec4(mix(A, B, r), 1.);
}`;

function program(vs, fs) {
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src); gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
    gl.attachShader(p, sh);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u = {};
  for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) {
    const name = gl.getActiveUniform(p, i).name.replace("[0]", "");
    u[name] = gl.getUniformLocation(p, name);
  }
  return { p, u };
}
let TH, TR, CO;
try {
  TH = program(THREADS_VS, THREADS_FS);
  TR = program(QUAD_VS, TRAIL_FS);
  CO = program(QUAD_VS, COMPOSE_FS);
} catch (e) {
  // A GPU that cannot build the shaders gets the still image instead.
  document.documentElement.classList.add("no-gl");
  return;
}

/* -------------------------------------------------------------- geometry */
const threadsVao = gl.createVertexArray(), quadVao = gl.createVertexArray();
gl.bindVertexArray(threadsVao);
const strip = new Float32Array((SEGS + 1) * 4);
for (let i = 0; i <= SEGS; i++) strip.set([i / SEGS, -1, i / SEGS, 1], i * 4);
const rnd = new Float32Array(STRANDS * 4);
let seed = 7;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
for (let i = 0; i < STRANDS; i++) rnd.set([(i + rand()) / STRANDS, rand(), rand(), rand()], i * 4);
for (const [name, data, size, divisor] of [["aPos", strip, 2, 0], ["aRnd", rnd, 4, 1]]) {
  const loc = gl.getAttribLocation(TH.p, name);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
  gl.vertexAttribDivisor(loc, divisor);
}
gl.useProgram(TH.p);
gl.uniform1fv(TH.u.uPitch, PITCH);
gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

/* ---------------------------------------------------------- render targets */
function target(w, h) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const fb = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  return { tex, fb, w, h };
}
const TRAIL_SCALE = 4;
let layerA, layerB, trails = [], textTex = gl.createTexture();
const ink = document.createElement("canvas"), pen = ink.getContext("2d");

/* --------------------------------------------------------------- the text */
// The headline and paragraph are drawn into a texture so the liquid can recolour them.
// They stay in the page as real (transparent) text for screen readers, search and selection.
const copy = document.querySelector(".hero-copy");
const words = [[copy.querySelector("h1"), "#f00"], [copy.querySelector("p"), "#0f0"]];
function paintText() {
  const box = canvas.getBoundingClientRect();
  ink.width = canvas.width; ink.height = canvas.height;
  pen.fillStyle = "#000"; pen.fillRect(0, 0, ink.width, ink.height);
  pen.globalCompositeOperation = "lighter";
  const keep = copy.style.transform;
  copy.style.transform = "none";   // measure where the text sits when nothing is moving it
  const range = document.createRange();
  for (const [el, colour] of words) {
    const cs = getComputedStyle(el);
    pen.font = `${cs.fontWeight} ${parseFloat(cs.fontSize) * dpr}px ${cs.fontFamily}`;
    pen.letterSpacing = (parseFloat(cs.letterSpacing) || 0) * dpr + "px";
    pen.fillStyle = colour;
    const m = pen.measureText("Hg"), ascent = m.fontBoundingBoxAscent ?? m.actualBoundingBoxAscent;
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    // One character at a time: the page has already decided line breaks and kerning.
    for (let node; (node = walker.nextNode());) {
      for (let i = 0; i < node.data.length; i++) {
        if (!node.data[i].trim()) continue;
        range.setStart(node, i); range.setEnd(node, i + 1);
        const r = range.getClientRects()[0];
        if (r) pen.fillText(node.data[i], (r.left - box.left) * dpr, (r.top - box.top) * dpr + ascent);
      }
    }
  }
  copy.style.transform = keep;
  pen.globalCompositeOperation = "source-over";
  gl.bindTexture(gl.TEXTURE_2D, textTex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, ink);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
}

/* ----------------------------------------------------------------- state */
const S = {
  intro: still ? 1 : 0, fill: 0, listen: 0, copy: 1, amp: 1, len: 1, fray: 0,
  ptr: [0, -0.4], ptrGoal: [0, -0.4],
};
const SWAY = 8;   // seconds; the idle motion's time constant
let sev = SEV[0], visible = true, raf = 0, t0 = performance.now(), last = t0, dpr = 1;
let pointer = null, drawn = null, movedAt = -1e9, fillFrom = null;
let warm = true;   // the first frame runs every pass once, so the driver prepares them all before anyone scrolls

function size() {
  dpr = Math.min(devicePixelRatio || 1, small ? 1.5 : 2);
  const w = canvas.clientWidth, h = canvas.clientHeight;
  canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
  for (const t of [layerA, layerB, ...trails]) if (t) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fb); }
  layerA = target(canvas.width, canvas.height);
  layerB = target(canvas.width, canvas.height);
  const tw = Math.ceil(canvas.width / TRAIL_SCALE), th = Math.ceil(canvas.height / TRAIL_SCALE);
  trails = [target(tw, th), target(tw, th)];
  gl.useProgram(TH.p);
  gl.uniform1f(TH.u.uAspect, w / h);
  gl.uniform2f(TH.u.uRes, canvas.width / 2, canvas.height / 2);
  gl.uniform1f(TH.u.uDpr, dpr);
  // The ribbon rests halfway between the buttons and the bottom of the screen.
  // The listening line sits halfway between that section's heading and its controls.
  const toWorld = (y) => (1 - (y / h) * 2) * 6 * Math.tan(17.5 * Math.PI / 180);
  const cta = document.querySelector(".hero-cta").getBoundingClientRect();
  const head = document.querySelector(".listen h2").getBoundingClientRect(), box = document.querySelector(".console").getBoundingClientRect();
  gl.uniform1f(TH.u.uRest, toWorld((cta.bottom + h) / 2));
  gl.uniform1f(TH.u.uLine, toWorld((head.bottom + box.top) / 2));
  paintText();
}
const ease = (a, b, k) => a + (b - a) * k;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// Scroll position inside the pinned stage, 0 at the top and 1 when it lets go.
function progress() {
  const r = stage.getBoundingClientRect(), run = r.height - innerHeight;
  return run > 0 ? Math.min(1, Math.max(0, -r.top / run)) : 0;
}
function applyScroll() {
  const p = progress();
  S.fill = still ? +(p > 0.2) : smooth(0.04, 0.4, p);
  S.copy = 1 - (still ? +(p > 0.3) : smooth(0.22, 0.42, p));
  S.listen = still ? +(p > 0.5) : smooth(0.5, 0.7, p);
  stage.style.setProperty("--copy", S.copy);
  stage.style.setProperty("--flood", still ? +(p > 0.2) : smooth(0.3, 0.4, p));
  stage.style.setProperty("--listen", still ? +(p > 0.5) : smooth(0.58, 0.74, p));
  stage.classList.toggle("is-listening", p > 0.55);
  // the fill grows from wherever the pointer was when scrolling began
  if (S.fill === 0) fillFrom = null;
  else if (!fillFrom) fillFrom = pointer ? [...pointer] : [canvas.width / 2, canvas.height * 0.4];
}

function drawThreads(layer, warm, amp, len, fray) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, layer.fb);
  gl.viewport(0, 0, layer.w, layer.h);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.uniform1f(TH.u.uWarm, warm);
  gl.uniform1f(TH.u.uAmp, amp); gl.uniform1f(TH.u.uLen, len); gl.uniform1f(TH.u.uFray, fray);
  gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, (SEGS + 1) * 2, STRANDS);
}
function bindTex(unit, tex, loc) {
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.uniform1i(loc, unit);
}

function frame(now) {
  raf = 0;
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  // The sway slows to rest over about half a minute, so nothing on the page moves forever
  // (WCAG 2.2.2) and the graphics card can sleep. The pointer, scrolling and the slider still move it.
  const age = (now - t0) / 1000, t = still ? 0 : SWAY * (1 - Math.exp(-age / SWAY));
  if (!still) S.intro = Math.min(1, (now - t0) / 2600);      // combs straight over 2.6 s, whatever the frame rate
  S.amp = ease(S.amp, sev[0], 0.08); S.len = ease(S.len, sev[1], 0.08); S.fray = ease(S.fray, sev[2], 0.08);
  S.ptr[0] = ease(S.ptr[0], S.ptrGoal[0], 0.06); S.ptr[1] = ease(S.ptr[1], S.ptrGoal[1], 0.06);
  const trailLive = now - movedAt < 1600;

  gl.bindVertexArray(quadVao);
  gl.disable(gl.BLEND);
  if (trailLive || warm) {
    const [src, dst] = trails;
    gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fb);
    gl.viewport(0, 0, dst.w, dst.h);
    gl.useProgram(TR.p);
    bindTex(0, src.tex, TR.u.uPrev);
    const a = drawn || pointer || [0, 0], b = pointer || a;
    gl.uniform2f(TR.u.uA, a[0] / TRAIL_SCALE, a[1] / TRAIL_SCALE);
    gl.uniform2f(TR.u.uB, b[0] / TRAIL_SCALE, b[1] / TRAIL_SCALE);
    gl.uniform2f(TR.u.uSize, dst.w, dst.h);
    gl.uniform1f(TR.u.uR, Math.min(canvas.width, canvas.height) * 0.15 / TRAIL_SCALE);
    gl.uniform1f(TR.u.uDecay, 0.75 * dt);   // fades from full in about 1.3 s
    gl.uniform1f(TR.u.uOn, drawn && pointer && (drawn[0] !== pointer[0] || drawn[1] !== pointer[1]) && S.listen < 0.01 ? 1 : 0);
    gl.uniform1f(TR.u.uT, t + age * 0.3);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    trails = [dst, src];
    drawn = pointer && [...pointer];
  }

  gl.enable(gl.BLEND);
  gl.bindVertexArray(threadsVao);
  gl.useProgram(TH.p);
  gl.uniform1f(TH.u.uT, t);
  gl.uniform1f(TH.u.uIntro, S.intro);
  gl.uniform1f(TH.u.uListen, S.listen);
  gl.uniform2f(TH.u.uPtr, S.ptr[0], S.ptr[1]);
  if (S.fill < 0.999) drawThreads(layerA, 1, ...SLURRED);
  if (trailLive || S.fill > 0 || warm) drawThreads(layerB, 0, S.amp, S.len, S.fray);

  gl.disable(gl.BLEND);
  gl.bindVertexArray(quadVao);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.viewport(0, 0, canvas.width, canvas.height);
  gl.useProgram(CO.p);
  bindTex(0, layerA.tex, CO.u.uA);
  bindTex(1, layerB.tex, CO.u.uB);
  bindTex(2, trails[0].tex, CO.u.uTrail);
  bindTex(3, textTex, CO.u.uText);
  gl.uniform2f(CO.u.uRes, canvas.width, canvas.height);
  const c = fillFrom || [canvas.width / 2, canvas.height * 0.4];
  gl.uniform2f(CO.u.uC, c[0], c[1]);
  gl.uniform1f(CO.u.uFill, S.fill);
  gl.uniform1f(CO.u.uT, still ? 0 : age * 0.3);
  gl.uniform1f(CO.u.uCopy, S.copy);
  gl.uniform1f(CO.u.uIntro, S.intro);
  gl.uniform1f(CO.u.uShift, (1 - S.copy) * 60 / canvas.clientHeight);   // matches the paragraph's CSS lift
  gl.uniform1f(CO.u.uRise, 0.03);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  warm = false;

  const settling = Math.abs(S.amp - sev[0]) + Math.abs(S.fray - sev[2]) > 0.002 || S.intro < 1 || trailLive
    || Math.abs(S.ptr[0] - S.ptrGoal[0]) + Math.abs(S.ptr[1] - S.ptrGoal[1]) > 0.002;
  if (visible && (settling || (!still && age < SWAY * 4))) raf = requestAnimationFrame(frame);
}
const kick = () => { if (!raf && visible) raf = requestAnimationFrame(frame); };

function aim(x, y) {
  const box = canvas.getBoundingClientRect();
  if (y < box.top || y > box.bottom) return;
  pointer = [(x - box.left) * dpr, (box.bottom - y) * dpr];
  if (!still) movedAt = performance.now();
  const aspect = box.width / box.height;
  S.ptrGoal = [((x - box.left) / box.width - 0.5) * 2 * 1.89 * aspect, -((y - box.top) / box.height - 0.5) * 2 * 1.89];
  kick();
}

document.documentElement.classList.add("gl-on");   // before measuring: the page text stops animating
size();
applyScroll();
addEventListener("resize", () => { size(); applyScroll(); kick(); });
document.fonts?.ready.then(() => { size(); kick(); });   // the headline grows once its font arrives
addEventListener("ownvoice:lang", () => requestAnimationFrame(() => { size(); kick(); }));   // the other language wraps differently
addEventListener("scroll", () => { applyScroll(); kick(); }, { passive: true });
addEventListener("pointermove", (e) => { if (e.pointerType !== "touch") aim(e.clientX, e.clientY); }, { passive: true });
// On touch screens the finger paints the liquid as it moves, even while the page scrolls.
addEventListener("touchmove", (e) => aim(e.touches[0].clientX, e.touches[0].clientY), { passive: true });
addEventListener("touchstart", (e) => { drawn = null; aim(e.touches[0].clientX, e.touches[0].clientY); }, { passive: true });
new IntersectionObserver(([e]) => { visible = e.isIntersecting; kick(); }).observe(stage);
document.addEventListener("visibilitychange", () => { visible = !document.hidden; kick(); });
canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); document.documentElement.classList.replace("gl-on", "no-gl"); });

// Tabbing into the listening controls while they are still hidden brings them into view.
document.getElementById("listen").addEventListener("focusin", () => {
  if (!stage.classList.contains("is-listening")) document.getElementById("hear").scrollIntoView({ behavior: still ? "auto" : "smooth" });
});

// The slider in the listening section sets how hard the speech is to follow.
window.ownvoiceHero = { severity(i) { sev = SEV[i] || SEV[0]; kick(); } };
kick();
})();
