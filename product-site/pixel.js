/* The pixel version of the page (/?pixel). Until the visitor presses "Let OwnVoice listen", the
   page is coarse: square blocks, a pixel typeface, shapes knocked out of line. That stands for
   slurred speech. Pressing it resolves the page step by step into the smooth version, which
   stands for what OwnVoice does to the voice. Pressing again brings the slurring back. */
(() => {
const root = document.documentElement;
if (!root.classList.contains("pixel")) return;

const GRAINS = [12, 7, 3];   // block sizes in px, coarse to fine; 0 means smooth
const STEP_MS = 170;
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const fixBtn = document.getElementById("fixBtn"), hud = document.querySelector(".hud");

// One mosaic filter per block size: keep one pixel per block, then grow it to fill the block.
document.querySelector(".px-defs defs").innerHTML = GRAINS.map((g) => `
  <filter id="px${g}" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
    <feFlood x="${g / 2}" y="${g / 2}" width="1" height="1"/>
    <feComposite width="${g}" height="${g}"/>
    <feTile result="grid"/>
    <feComposite in="SourceGraphic" in2="grid" operator="in"/>
    <feMorphology operator="dilate" radius="${Math.ceil(g / 2)}"/>
  </filter>`).join("");

const fonts = document.createElement("link");
fonts.rel = "stylesheet";
fonts.href = "https://fonts.googleapis.com/css2?family=Pixelify+Sans:wght@400..700&family=DotGothic16&display=swap";
document.head.append(fonts);

fixBtn.hidden = false;
hud.hidden = false;

let grain = GRAINS[0], run = 0;
function show(g) {
  grain = g;
  root.dataset.grain = g;
  const fixed = g === 0;
  if (fixed !== root.classList.contains("is-fixed")) {
    root.classList.toggle("is-fixed", fixed);
    dispatchEvent(new Event("ownvoice:refit"));   // the typeface changed, so lines rewrap
  }
}
// Walk the block size down (or back up) one step at a time, like a signal coming into focus.
function resolve(on) {
  fixBtn.setAttribute("aria-pressed", on);
  const path = on ? [...GRAINS.filter((g) => g < grain), 0]
                  : [...GRAINS].reverse().filter((g) => grain === 0 || g > grain);
  clearTimeout(run);
  if (!path.length) return;
  if (still) return show(path[path.length - 1]);
  const next = (i) => { show(path[i]); if (i + 1 < path.length) run = setTimeout(() => next(i + 1), STEP_MS); };
  next(0);
}
fixBtn.addEventListener("click", () => resolve(fixBtn.getAttribute("aria-pressed") !== "true"));
show(GRAINS[0]);
document.fonts?.ready.then(() => dispatchEvent(new Event("ownvoice:refit")));
})();
