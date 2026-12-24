/* The liquid cursor: a small drop of glass that follows the pointer, stretches along the way
   it is moving and swells over anything you can click. Chromium bends what is under it with
   an SVG displacement map; other browsers get the same drop as frosted glass. Only for a fine
   pointer with motion allowed; touch and reduced motion keep the normal cursor. */
(() => {
const root = document.documentElement;
if (root.classList.contains("pixel") || root.classList.contains("build")) return;
if (!matchMedia("(hover: hover) and (pointer: fine)").matches) return;
if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;

const SIZE = 48, BEND = 16, FOLLOW = 0.32;
const HOT = "a,button,summary,label,[role=button],input[type=range],input[type=checkbox],input[type=radio]";
const TEXT = "input:not([type=range]):not([type=checkbox]):not([type=radio]),textarea,select,[contenteditable]";

/* Red and green carry the x and y shift per pixel, 128 meaning none: a gentle outward pull
   inside reads as magnification, and the rim pulls in hard the way a curved edge would. */
function dropMap(size) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d"), img = ctx.createImageData(size, size), r = size / 2;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = (x + 0.5 - r) / r, dy = (y + 0.5 - r) / r, d = Math.hypot(dx, dy);
    const e = Math.min(1, Math.max(0, (d - 0.5) / 0.5)), rim = e * e * (3 - 2 * e);
    const k = d > 1 ? 0 : -0.3 * d + rim * 0.8;
    const i = (y * size + x) * 4;
    img.data[i] = 128 + (d ? (dx / d) * k : 0) * 127;
    img.data[i + 1] = 128 + (d ? (dy / d) * k : 0) * 127;
    img.data[i + 2] = 128;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return c.toDataURL();
}

const NS = "http://www.w3.org/2000/svg";
const svg = document.createElementNS(NS, "svg");
svg.setAttribute("width", "0"); svg.setAttribute("height", "0");
svg.setAttribute("aria-hidden", "true");
svg.style.position = "absolute";
svg.innerHTML = `<filter id="ovDrop" x="0" y="0" width="${SIZE}" height="${SIZE}" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB">
  <feImage href="${dropMap(SIZE)}" x="0" y="0" width="${SIZE}" height="${SIZE}" result="raw"/>
  <feGaussianBlur in="raw" stdDeviation="1.2" result="map"/>
  <feDisplacementMap in="SourceGraphic" in2="map" scale="${BEND}" xChannelSelector="R" yChannelSelector="G"/>
</filter>`;
const drop = document.createElement("div");
drop.className = "drop-cursor";
drop.setAttribute("aria-hidden", "true");
document.body.append(svg, drop);
root.classList.add("has-drop");
// shortcut: Chromium is the only engine that takes an SVG filter as a backdrop; upgrade this test if Safari adds it.
if (CSS.supports("backdrop-filter", "url(#ovDrop)") && /Chrome\//.test(navigator.userAgent)) drop.classList.add("is-bent");

let tx = -99, ty = -99, x = tx, y = ty, size = 0.5, want = 0.5, press = 1, running = false;
function frame() {
  const vx = tx - x, vy = ty - y;
  x += vx * FOLLOW; y += vy * FOLLOW;
  size += (want - size) * 0.2;
  // stretch along the direction of travel, never more than 45% longer
  const speed = Math.min(Math.hypot(vx, vy) / 60, 0.45), angle = Math.atan2(vy, vx);
  drop.style.transform = `translate(${x}px,${y}px) rotate(${angle}rad) scale(${size * press * (1 + speed)},${size * press * (1 - speed * 0.6)})`;
  if (Math.abs(vx) + Math.abs(vy) + Math.abs(want - size) > 0.05) requestAnimationFrame(frame);
  else running = false;
}
const wake = () => { if (!running) { running = true; requestAnimationFrame(frame); } };

addEventListener("pointermove", (e) => {
  if (e.pointerType !== "mouse") return;
  tx = e.clientX; ty = e.clientY;
  if (!drop.classList.contains("is-on")) { x = tx; y = ty; }
  const t = e.target instanceof Element ? e.target : null;
  const typing = !!t?.closest(TEXT);
  drop.classList.toggle("is-on", !typing);
  const hot = !typing && !!t?.closest(HOT);
  drop.classList.toggle("is-hover", hot);
  want = hot ? 1 : 0.5;
  wake();
}, { passive: true });
addEventListener("pointerdown", () => { press = 0.8; wake(); });
addEventListener("pointerup", () => { press = 1; wake(); });
document.documentElement.addEventListener("pointerleave", () => drop.classList.remove("is-on"));
addEventListener("blur", () => drop.classList.remove("is-on"));
})();
