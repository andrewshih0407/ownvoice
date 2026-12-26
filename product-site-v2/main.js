/* OwnVoice product site v2: behaviour. No build step, no dependencies.
 *
 * 1. Hero background: the research page's iridescent WebGL gradient
 *    (site/src/three/GradientPlane.tsx), ported from three.js to raw WebGL.
 *    Falls back to the CSS gradient on .hero when WebGL is unavailable.
 * 2. Hero visual: the four Mandarin tone contours (site/src/three/ToneContour.tsx)
 *    drawn on a 2D canvas. Each contour collapses toward its own mean and back,
 *    which is what dysarthric pitch flattening does.
 * 3. Problem section: the minimal-pair gallery with a flattening slider
 *    (site/src/components/ToneGallery.tsx), as vanilla SVG.
 * 4. Nav, scroll reveal, and the severity chips for the sample clip.
 *
 * prefers-reduced-motion: no animation loops run; every visual is drawn once
 * in its readable (unflattened) state, and the slider still works by hand.
 */
(function () {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const T = (k) => (window.T ? window.T(k) : k);
  const isZh = () => (window.getLang ? window.getLang() === "zh" : false);

  /* --------------------------------------------------------------- tones */
  // Normalised pitch over a syllable, t in [0,1] -> roughly [-1,1].
  // Same curves as the research site, so both pages show the same shapes.
  function toneCurve(tone, t) {
    switch (tone) {
      case 1: return 0.75;
      case 2: return -0.45 + 1.25 * t * t;
      case 3: return 0.1 - 1.5 * Math.sin(Math.PI * Math.min(t * 1.15, 1)) * (1 - t * 0.35);
      case 4: return 0.85 - 1.7 * t;
      default: return 0;
    }
  }
  function sampled(tone, n) {
    const raw = [];
    for (let i = 0; i <= n; i++) raw.push(toneCurve(tone, i / n));
    const mean = raw.reduce((a, b) => a + b, 0) / raw.length;
    return { raw, mean };
  }

  /* ------------------------------------------------------------------ nav */
  const nav = document.getElementById("nav");
  const links = document.getElementById("navLinks");
  const menuBtn = document.getElementById("menuBtn");
  const onScroll = () => nav.classList.toggle("is-scrolled", window.scrollY > 8);
  onScroll();
  window.addEventListener("scroll", onScroll, { passive: true });
  function setMenu(open) {
    links.classList.toggle("is-open", open);
    menuBtn.setAttribute("aria-expanded", String(open));
  }
  menuBtn.addEventListener("click", () => setMenu(!links.classList.contains("is-open")));
  links.addEventListener("click", (e) => { if (e.target.closest("a")) setMenu(false); });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && links.classList.contains("is-open")) { setMenu(false); menuBtn.focus(); }
  });
  window.matchMedia("(min-width:961px)").addEventListener("change", () => setMenu(false));

  /* --------------------------------------------------------------- reveal */
  const revealEls = document.querySelectorAll(".reveal");
  if (reduced || !("IntersectionObserver" in window)) {
    revealEls.forEach((el) => el.classList.add("is-in"));
  } else {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        if (!en.isIntersecting) return;
        const sibs = [...en.target.parentElement.children].filter((c) => c.classList.contains("reveal"));
        const i = Math.max(0, sibs.indexOf(en.target));
        en.target.style.transitionDelay = Math.min(i, 4) * 70 + "ms";
        en.target.classList.add("is-in");
        io.unobserve(en.target);
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -6% 0px" });
    revealEls.forEach((el) => io.observe(el));
  }

  // Animation loops run only while their element is on screen and the tab is visible.
  function visibility(el, cb) {
    let onScreen = true;
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; cb(); }).observe(el);
    }
    document.addEventListener("visibilitychange", cb);
    return () => onScreen && !document.hidden;
  }

  /* ------------------------------------------------- hero WebGL gradient */
  (function heroGradient() {
    const canvas = document.getElementById("heroBg");
    if (!canvas) return;
    const gl = canvas.getContext("webgl", { antialias: false, alpha: true, premultipliedAlpha: false });
    if (!gl) { canvas.remove(); return; }

    const vs = "attribute vec2 p;varying vec2 vUv;void main(){vUv=p*.5+.5;gl_Position=vec4(p,0.,1.);}";
    // Shader body unchanged from GradientPlane.tsx; only the plumbing differs.
    const fs = `precision highp float;varying vec2 vUv;uniform float uTime;
      vec3 cream=vec3(.956,.937,.902);vec3 cobalt=vec3(.243,.419,.878);vec3 violet=vec3(.541,.361,.965);
      vec3 pink=vec3(.953,.541,.690);vec3 sky=vec3(.384,.776,.910);vec3 marigold=vec3(.956,.690,.141);
      float noise(vec2 p){return sin(p.x)*cos(p.y);}
      void main(){vec2 uv=vUv;float t=uTime*.06;
        float n1=noise(uv*3.+vec2(t,t*.7));float n2=noise(uv*5.-vec2(t*.5,t));float n3=noise(uv*2.+vec2(-t,t*.3));
        float m=(n1+n2+n3)/3.;
        vec3 col=mix(cream,sky,smoothstep(-.6,.6,n1)*.5);
        col=mix(col,violet,smoothstep(-.4,.8,n2)*.35);
        col=mix(col,pink,smoothstep(0.,1.,n3)*.28);
        col=mix(col,cobalt,smoothstep(.3,1.,m)*.18);
        col=mix(col,marigold,smoothstep(.6,1.,n1*n3)*.10);
        float d=distance(uv,vec2(.5));col=mix(col,cream,smoothstep(.35,.95,d)*.55);
        col=mix(col,cream,smoothstep(.0,.6,uv.x)*(1.-smoothstep(.45,.75,uv.x))*.25);
        gl_FragColor=vec4(col,1.);}`;
    function sh(type, src) {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
    }
    const v = sh(gl.VERTEX_SHADER, vs), f = sh(gl.FRAGMENT_SHADER, fs);
    if (!v || !f) { canvas.remove(); return; }
    const prog = gl.createProgram();
    gl.attachShader(prog, v); gl.attachShader(prog, f); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { canvas.remove(); return; }
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "p");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const uTime = gl.getUniformLocation(prog, "uTime");

    // The gradient is soft, so it renders at half resolution and is scaled up.
    function size() {
      const w = Math.max(1, Math.round(canvas.clientWidth * 0.5));
      const h = Math.max(1, Math.round(canvas.clientHeight * 0.5));
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h); }
    }
    let t = 8, last = performance.now(), raf = 0;
    function frame(now) {
      const dt = Math.min(0.05, (now - last) / 1000); last = now; t += dt;
      size(); gl.uniform1f(uTime, t); gl.drawArrays(gl.TRIANGLES, 0, 3);
      raf = canAnimate() ? requestAnimationFrame(frame) : 0;
    }
    const canAnimate = visibility(canvas, () => {
      if (!reduced && canAnimate() && !raf) { last = performance.now(); raf = requestAnimationFrame(frame); }
    });
    window.addEventListener("resize", () => { if (reduced || !raf) { size(); gl.uniform1f(uTime, t); gl.drawArrays(gl.TRIANGLES, 0, 3); } });
    if (reduced) { size(); gl.uniform1f(uTime, t); gl.drawArrays(gl.TRIANGLES, 0, 3); }
    else raf = requestAnimationFrame(frame);
  })();

  /* ------------------------------------------------ hero tone contours */
  (function heroTones() {
    const canvas = document.getElementById("toneCanvas");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const fill = document.getElementById("toneFill");
    const state = document.getElementById("toneState");
    const ROWS = [
      { tone: 1, hz: "媽", py: "mā", en: "mother", color: "#3e6be0" },
      { tone: 2, hz: "麻", py: "má", en: "hemp", color: "#3fa85b" },
      { tone: 3, hz: "馬", py: "mǎ", en: "horse", color: "#d99a12" },
      { tone: 4, hz: "罵", py: "mà", en: "scold", color: "#ee6c34" },
    ];
    const N = 72;
    const curves = ROWS.map((r) => sampled(r.tone, N));
    let W = 0, H = 0, dpr = 1;

    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = canvas.clientWidth; H = canvas.clientHeight;
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    }
    function draw(k, time) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      const labelW = W < 420 ? 74 : 104;
      const x0 = labelW + 8, x1 = W - 10;
      const rowH = H / ROWS.length;
      const disp = getComputedStyle(document.documentElement).getPropertyValue("--display") || "sans-serif";
      ROWS.forEach((r, i) => {
        const cy = rowH * i + rowH / 2;
        const A = rowH * 0.3; // vertical scale of one contour
        // baseline
        ctx.strokeStyle = "rgba(20,17,15,.08)"; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(x0, cy); ctx.lineTo(x1, cy); ctx.stroke();
        // label
        ctx.fillStyle = r.color; ctx.textBaseline = "middle";
        ctx.font = `900 ${W < 420 ? 26 : 32}px ${disp}`;
        ctx.fillText(r.hz, 0, cy - 7);
        ctx.fillStyle = "#4a443d"; ctx.font = `600 ${W < 420 ? 12.5 : 14}px ${disp}`;
        const sub = isZh() ? r.py : `${r.py} · ${r.en}`;
        ctx.fillText(sub, 0, cy + (W < 420 ? 17 : 21));
        // contour, centred on its row and squeezed toward its own mean by k
        const { raw, mean } = curves[i];
        const pts = raw.map((v, j) => [x0 + (j / N) * (x1 - x0), cy - (v - mean) * (1 - k) * A]);
        ctx.lineCap = "round"; ctx.lineJoin = "round";
        [[10, 0.12], [3.2, 0.95]].forEach(([lw, a]) => {
          ctx.globalAlpha = a; ctx.strokeStyle = r.color; ctx.lineWidth = lw;
          ctx.beginPath();
          pts.forEach(([x, y], j) => (j ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
          ctx.stroke();
        });
        ctx.globalAlpha = 1;
        // a pitch marker riding each contour
        if (time !== null) {
          const ph = (((time * 0.32 + i * 0.13) % 1) + 1) % 1;
          const j = Math.round(ph * N);
          const [mx, my] = pts[j];
          ctx.fillStyle = r.color; ctx.beginPath(); ctx.arc(mx, my, 5, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(mx, my, 2, 0, Math.PI * 2); ctx.fill();
        }
      });
      if (fill) fill.style.width = (k * 100).toFixed(1) + "%";
      if (state) {
        const bad = k > 0.7;
        state.classList.toggle("is-bad", bad);
        const txt = T(bad ? "tones.bad" : "tones.ok");
        if (state.textContent !== txt) state.textContent = txt;
      }
    }

    resize();
    let raf = 0, t0 = performance.now(), paused = 0, pauseStart = 0;
    // Flattening follows a slow sine with holds at both ends, so a visitor
    // sees the healthy shapes and the collapsed lines long enough to read them.
    function kAt(s) {
      const ph = (s % 9) / 9; // 9 s cycle
      const ease = (x) => 0.5 - 0.5 * Math.cos(Math.PI * x);
      if (ph < 0.22) return 0;
      if (ph < 0.5) return 0.94 * ease((ph - 0.22) / 0.28);
      if (ph < 0.72) return 0.94;
      return 0.94 * (1 - ease((ph - 0.72) / 0.28));
    }
    function frame(now) {
      const s = Math.max(0, (now - t0 - paused) / 1000); // rAF time can precede t0
      draw(kAt(s), s);
      raf = canAnimate() ? requestAnimationFrame(frame) : 0;
    }
    const canAnimate = visibility(canvas, () => {
      if (reduced) return;
      if (canAnimate() && !raf) { paused += performance.now() - pauseStart; raf = requestAnimationFrame(frame); }
      else if (!canAnimate()) pauseStart = performance.now();
    });
    window.addEventListener("resize", () => { resize(); if (reduced) draw(0, null); });
    document.addEventListener("ov:lang", () => {
      canvas.setAttribute("aria-label", T("tones.aria"));
      if (reduced || !raf) draw(reduced ? 0 : kAt((performance.now() - t0 - paused) / 1000), null);
    });
    const go = () => { resize(); if (reduced) draw(0, null); else if (!raf) raf = requestAnimationFrame(frame); };
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(go); else go();
    go();
  })();

  /* ----------------------------------------------- minimal-pair gallery */
  (function pairs() {
    const grid = document.getElementById("pairGrid");
    const slider = document.getElementById("flatten");
    const out = document.getElementById("flattenOut");
    if (!grid || !slider) return;
    const PAIRS = [
      { syl: "mai", a: ["買", "mǎi", 3, "buy", "買進"], b: ["賣", "mài", 4, "sell", "賣出"], color: "#ee6c34" },
      { syl: "shu", a: ["書", "shū", 1, "book", "書本"], b: ["樹", "shù", 4, "tree", "樹木"], color: "#3fa85b" },
      { syl: "tong yi", a: ["統一", "tǒng yī", 3, "unify", "統合"], b: ["同一", "tóng yī", 2, "the same", "相同"], color: "#3e6be0" },
      { syl: "wen", a: ["問", "wèn", 4, "ask", "詢問"], b: ["吻", "wěn", 3, "kiss", "親吻"], color: "#8a5cf6" },
    ];
    const VW = 260, VH = 96, NS = 40;
    function path(tone, k) {
      const { raw, mean } = sampled(tone, NS);
      return raw.map((v, i) => {
        const y = mean + (v - mean) * (1 - k);
        const px = 6 + (i / NS) * (VW - 12);
        const py = VH / 2 - y * (VH / 2 - 8);
        return (i ? "L" : "M") + px.toFixed(1) + "," + py.toFixed(1);
      }).join(" ");
    }
    grid.innerHTML = PAIRS.map((p, i) => `
      <div class="pair${i === 0 ? " pair--lead" : ""}">
        <div class="pair__head"><span class="pair__syl">${p.syl}</span><span class="pair__v" data-v>distinct</span></div>
        <svg viewBox="0 0 ${VW} ${VH}" preserveAspectRatio="none" role="img" aria-label="Pitch contours of ${p.a[1]} and ${p.b[1]}">
          <line x1="6" y1="${VH / 2}" x2="${VW - 6}" y2="${VH / 2}" stroke="rgba(20,17,15,.12)" vector-effect="non-scaling-stroke" />
          <path data-a fill="none" stroke="${p.color}" stroke-width="3.5" stroke-linecap="round" vector-effect="non-scaling-stroke" />
          <path data-b fill="none" stroke="#14110f" stroke-width="3" stroke-linecap="round" stroke-dasharray="6 5" vector-effect="non-scaling-stroke" />
        </svg>
        <div class="pair__words">
          <div class="pair__w"><span class="pair__hz" lang="zh-TW" style="color:${p.color}">${p.a[0]}</span><span class="pair__py">${p.a[1]}</span><span class="pair__gl" data-g="a"></span></div>
          <div class="pair__vs" data-vs>vs</div>
          <div class="pair__w"><span class="pair__hz" lang="zh-TW">${p.b[0]}</span><span class="pair__py">${p.b[1]}</span><span class="pair__gl" data-g="b"></span></div>
        </div>
      </div>`).join("");
    const cards = [...grid.children];

    function render(k) {
      const bad = k > 0.72;
      cards.forEach((c, i) => {
        const p = PAIRS[i];
        c.querySelector("[data-a]").setAttribute("d", path(p.a[2], k));
        c.querySelector("[data-b]").setAttribute("d", path(p.b[2], k));
        const v = c.querySelector("[data-v]");
        v.classList.toggle("is-bad", bad);
        v.textContent = T(bad ? "pair.bad" : "pair.ok");
      });
      out.textContent = Math.round(k * 100) + "%";
    }
    function labels() {
      cards.forEach((c, i) => {
        const p = PAIRS[i];
        c.querySelector('[data-g="a"]').textContent = isZh() ? p.a[4] : p.a[3];
        c.querySelector('[data-g="b"]').textContent = isZh() ? p.b[4] : p.b[3];
        c.querySelector("[data-vs]").textContent = T("pair.vs");
      });
      render(slider.value / 100);
    }

    // Sweep on its own while on screen, until the visitor takes the slider.
    let auto = !reduced, raf = 0, t0 = 0;
    function frame(now) {
      if (!t0) t0 = now;
      const k = (Math.sin((now - t0) / 1000 * 0.55 - Math.PI / 2) * 0.5 + 0.5) * 0.95;
      slider.value = Math.round(k * 100);
      render(k);
      raf = auto && canAnimate() ? requestAnimationFrame(frame) : 0;
    }
    const canAnimate = visibility(grid, () => { if (auto && canAnimate() && !raf) raf = requestAnimationFrame(frame); });
    const stop = () => { auto = false; cancelAnimationFrame(raf); raf = 0; };
    slider.addEventListener("pointerdown", stop);
    slider.addEventListener("keydown", stop);
    slider.addEventListener("input", () => { stop(); render(slider.value / 100); });
    document.addEventListener("ov:lang", labels);
    labels();
  })();

  // Install steps start open on wide screens (they fill the card's right
  // column) and collapsed on phones, where they would push the app down.
  const inst = document.getElementById("install");
  if (inst && window.innerWidth < 900) inst.open = false;

  /* ------------------------------------------------------ sample chips */
  (function chips() {
    const player = document.getElementById("player");
    if (!player) return;
    document.querySelectorAll(".chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        document.querySelectorAll(".chip").forEach((c) => { c.classList.remove("is-on"); c.setAttribute("aria-pressed", "false"); });
        chip.classList.add("is-on"); chip.setAttribute("aria-pressed", "true");
        const wasPlaying = !player.paused;
        player.src = chip.dataset.src;
        if (wasPlaying) player.play().catch(() => {});
      });
    });
  })();
})();
