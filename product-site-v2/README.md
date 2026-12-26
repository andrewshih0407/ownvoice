# OwnVoice product site, v2 (redesign draft)

Built 2026-12-16. This is a **new copy**. The live site (`../product-site/`, deployed to
ownvoice.dev) was not modified, and nothing here has been deployed.

## Preview

```bash
cd product-site-v2 && python3 -m http.server 8080
# open http://127.0.0.1:8080/   (add ?lang=zh for Chinese)
```

Serve it from this folder as the web root. The page uses relative paths for its own files, and
root paths (`/research/`, `/downloads/…`, `/privacy/`) for the other pages. Copies of those pages
are included here (see "Files"), so every link also works in the local preview.

## What changed from v1

- **One landing page with a clear order:** hero, the problem (tones), how it works (3 steps plus
  the hear-the-difference clip), results, products (extension, app, research demo), privacy, team,
  closing call to action, footer. v1 had 7 nav items and 11 sections. v2 has 5 nav items
  (How it works, Results, Extension, App, Live demo), a language toggle and one button
  ("Get the extension"). On phones the links fold into a menu button.
- **Hero animation, ported from the research page** (`~/Developer/ownvoice/site/src`):
  - the iridescent WebGL background from `three/GradientPlane.tsx`, rewritten as about 40 lines
    of raw WebGL with the same fragment shader. It renders at half resolution and pauses when off
    screen. Without WebGL, a CSS gradient shows instead.
  - the four Mandarin tone contours from `three/ToneContour.tsx` (媽 mā, 麻 má, 馬 mǎ, 罵 mà),
    drawn on a 2D canvas. They flatten toward a straight line and recover on a 9-second cycle,
    with a meter and a "four words / one shape" badge. This is the effect dysarthria has on pitch.
- **The problem section** ports the minimal-pair slider from `components/ToneGallery.tsx`
  (買/賣, 書/樹, 統一/同一, 問/吻) as vanilla SVG. It sweeps by itself until you touch the slider.
- **Results now lead with real-patient numbers.** All numbers come from
  `~/Developer/ownvoice/docs/results.md`, each with its caveat:
  25% fewer character errors than stock Whisper (420 recordings, 21 speakers; healthy controls
  improved too; about 57% still wrong); 23% from a pre-registered 40-clip personal adapter
  (0.181 → 0.139, 14 of 18 patients); 41% on *simulated* severe dysarthria.
- **Copy corrections against v1:** the footer said "MIT licensed". It now says PolyForm
  Noncommercial 1.0.0, and "open source" is replaced by "free for non-commercial use". Dropped
  "Under 1s to caption a second of speech" (no source in the repo; CLAUDE.md flags it). Dropped
  "Taiwanese Hokkien and Cantonese are next" (roadmap claim, not verified). Dropped v1's text
  saying results were not yet tested on patients (no longer true). The team is Andrew Shih,
  Alexander Du and Andy Lin. There is no competition wording.
- **The app is "coming soon to the App Store and Google Play"**, the speech model runs on the
  phone, and there are no speed claims, matching `privacy/index.html`.
- **Scroll reveal, focus rings, skip link, `aria-pressed` chips, alt text, landmarks** were added.
  `prefers-reduced-motion` turns off every loop and shows the static, unflattened contours.
- **v1's hidden live-caption section (`live.js`, `?api=`) was removed.** Chrome blocks an https page
  from reaching a local model server, so live captions are demoed in the extension and on
  /research/.

## Update 2026-12-16 (second pass)

- **App section** now lists what the app does: on-phone offline captions with no account, "not sure"
  marking on low-confidence captions, Show, history on the phone only, a weekly speech check-in
  (not a medical test), Read aloud with the phone's built-in voice. Still "coming soon to the App
  Store and Google Play"; no phone speeds. It links to `/privacy/`. Two real screenshots
  (`img/app/talk.webp`, `img/app/welcome.webp`) sit in a CSS phone frame. Edits to the images:
  status bar and the system notification banner cropped off, and the on-screen timing line
  ("7.4s . 6.4s") under the caption painted over so no phone speed shows. Old `img/app-talk.png` is unused.
- **Results** gained one line under the limits: on the 103 of 420 test clips with a character pair
  never seen in training the error cut was 54%, against 81% on the 317 familiar clips; tested on
  short smart-home commands, conversation is harder. Source: `~/Developer/ownvoice-research/openvocab/RESULTS.md`
  (exploratory-ish audit, one seed, 21 patients, greedy fold models vs stock).
- Footer already linked `/privacy/`; verified. Screenshots retaken (`_preview/`, plus `app-*.png`).

## Update 2026-12-16 (third pass): real app screenshots

- **App section now uses the real app's screens** from `~/Developer/ownvoice/mobile/docs/screens/`
  (`talk-empty`, `you-hub`, `personal-voice`; Chinese UI): Talk, You, Personal voice. Each is cropped
  (top 160 px of 1206x2622, which removes the iOS status bar) and resized to 600 px wide webp with
  `cwebp -crop 0 160 1206 2462 -resize 600 0`: `img/app/talk.webp`, `you.webp`, `personal.webp`
  (600x1225). The old mock-up `img/app/welcome.webp` is now unused and can be deleted. `checkin.png`
  and `onboarding-1.png` were not used (three screens fit the row).
- **Layout:** the three phones sit in a row under the copy, centred, 240 px each, from 760 px wide up.
  Below that it is a horizontal scroll-snap strip inside the card (`.phones`); the page itself does not
  scroll sideways. Each phone has a caption (Talk / You / Personal voice).
- **Copy:** the list now also says: Personal voice (record about 40 sentences, build your personal model
  on a computer, import it); the weekly check-in has an exportable summary and is not a medical test;
  no account. Still "Coming soon". No speed or availability claims. Alt text and captions are in both
  languages (`app.alt`, `app.alt2`, `app.alt3`, `app.cap1-3`, `app.t7`, `app.t8` in `i18n.js`).
- The Personal voice screenshot itself says 40 recordings cut errors "by about a quarter (research
  result, not guaranteed)". That matches the pre-registered 23% on held-out patients; keep that caveat if
  the screen text changes.
- Screenshots retaken in `_preview/app-{390,1440}-{en,zh}.png` (headless Chromium: no console errors,
  scrollWidth equals clientWidth). The sticky nav appears over the middle of these element screenshots;
  that is a capture artefact. Not tested on real devices.

## Files

| Path | Source |
|---|---|
| `index.html`, `styles.css`, `main.js`, `i18n.js` | new |
| `favicon*`, `apple-touch-icon.png`, `icon-*.png`, `og-image.jpg`, `samples/*.wav`, `vercel.json` | copied from `product-site/` |
| `img/app-talk.png` | `app/screens/2-talk.png`, with its baked-in drop shadow removed (CSS adds one) |
| `img/app-screens.jpg` | copied from v1 but **unused**; you can delete it |
| `research/index.html`, `assets/index-DJXzWCpR.js`, `assets/index-BfRqZd3V.css` | copied from `product-site/` (the research demo, built from `site/`) |
| `downloads/ownvoice-extension.zip`, `privacy/index.html` | copied from `product-site/` |
| `_preview/*.png` | screenshots at 390 px and 1440 px, EN and 中文, full page and hero, plus reduced motion |

## Swapping it in later (the owner decides)

These copies are a snapshot from 2026-12-16. If `product-site/` changes before the swap
(for example a new extension zip or research build), copy those files again first. One way to
swap:

1. Copy `product-site/.vercel/` into this folder. It is deliberately not copied here, so this
   folder cannot be deployed by accident.
2. Remove `_preview/`, `README.md` and the unused `img/app-screens.jpg` from the deploy, or leave
   them; they do no harm.
3. Deploy the way CLAUDE.md describes (the Vercel Root Directory is `product-site`, so this folder
   has to take that name, or be rsynced into a scratch folder as `product-site/`).
   Or replace the contents of `product-site/` with this folder and commit.

## Verified, and not verified

Verified on 2026-12-16 with Playwright (chrome-headless-shell 1255):

- The page renders at 390 px and 1440 px in English and Chinese, with no console errors and no
  horizontal scroll (scrollWidth equals clientWidth).
- The reduced-motion render has no errors and shows static contours.

Not verified:

- Real devices (iOS Safari, Android Chrome), Firefox, and Safari's WebGL and `backdrop-filter`.
  Only headless Chromium was tested.
- Audio playback of the sample clips. The players render, but the clips were not played.
- The language toggle by clicking. Only `?lang=` was tested; both use the same `apply()` code path.
- Keyboard-only navigation and screen-reader output. The structure is in place but untested.
- Lighthouse and contrast tooling. Contrast was checked by hand against the palette only.
- Whether `downloads/ownvoice-extension.zip` (built 2026-10-20) has the latest extension code.
  Andrew's later extension changes may need `scripts/pack-extension.sh` run again.
- The phone app's on-device claim. It is taken from the brief and from `privacy/index.html`, not
  tested here.

## QA 2026-12-17

Tested with Playwright (headless Chromium 1255) against `python3 -m http.server 8090`, at 375, 768
and 1440 px. Screenshots: `qa/home-375.png`, `qa/home-1440.png`.

Passed: no horizontal scroll at any width on `/`, `/privacy/`, `/research/`; 16 px gutters at 375 px;
all internal links and anchors resolve (no 404s); the 中文/English button and the mobile menu work
(h1, `<html lang>` and `<title>` switch); `prefers-reduced-motion` leaves no running animation or
transition; every image has alt text; `/` has one h1; focus ring is a 3 px outline (skip link verified);
og:url/og:image point at www.ownvoice.dev; no Hackathon/WAICY/Finalist wording; `privacy/index.html` is
byte-identical to `product-site/privacy/index.html` (not recopied); real-patient numbers carry their
caveats; the app is "coming soon"; no phone speeds; read-aloud is the phone's built-in voice.

Fixed:
- Results subtitle said every number was measured on speakers the model "had never heard". Untrue for
  the personalised result, which uses 40 of each patient's own recordings. Reworded (EN and 中文).
- Added `<link rel="canonical">` and `twitter:title` / `twitter:description`.
- "App Store / Google Play coming soon" pills were at 55% opacity (about 4:1 contrast); now 80%.

Open issues:
- `privacy/index.html` has two h1s (English and Chinese are both visible on one page), and no meta
  description, canonical or OG tags. It matches the live copy, so left alone.
- `/research/` (copied from live) logs `/health` 404 on a static host, and a WebGL error in headless
  Chromium (no GPU). Expected; not retested with a GPU. It also logged ERR_TOO_MANY_REDIRECTS once
  on the local server (not investigated; may be the python server's directory redirect).
- Contrast checked on a few elements only, not with a tool. Dark-section focus rings (cobalt on ink)
  not checked. Audio clips not played. Firefox, Safari and real devices untested.
- `downloads/ownvoice-extension.zip` is from 2026-10-20; may be stale.
