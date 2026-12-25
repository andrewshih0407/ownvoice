import { useEffect, useRef, useState } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

gsap.registerPlugin(ScrollTrigger);

// Horizontal-slide "journey" through the measured evidence, pinned and scrubbed
// by scroll. Reduced motion / small screens → stacked cards.
//
// Every figure here comes from runs/ (real-patient 4-fold cross-validation and the
// personalization run): stock Whisper-small and OwnVoice scored on the SAME clips.
const PANELS = [
  { n: "01", key: "The gap to close", metric: "0.750", note: "Stock Whisper-small on 21 Mandarin dysarthric patients: 75 character errors per 100 characters. On severe speech it makes more than one error per character.", cls: "g--cobalt" },
  { n: "02", key: "After training on real patients", metric: "−79%", note: "Character error rate 0.750 → 0.159. Every patient is scored by a model that never heard them or their test sentences (4-fold, speaker- and text-disjoint).", cls: "g--violet" },
  { n: "03", key: "Severe improves too", metric: "1.160 → 0.339", note: "All six severe patients improved (−71%); mild −90%, moderate −79%. Severe is still the hardest: about one character in three is wrong.", cls: "g--tangerine" },
  { n: "04", key: "Tone, finally", metric: "−94%", note: "Our tone metric STER fell 0.101 → 0.006. Trained on simulated speech alone, tone barely moved (−0.004); real patient speech is what fixed it.", cls: "g--marigold" },
  { n: "05", key: "One model per person", metric: "−23%", note: "A small LoRA adapter (about 15 MB per person) trained on 40 of a patient's own recordings cut errors a further 23% on top of the real-patient model: pre-registered, 14 of 18 patients better, and another patient's recordings did not help. 160 recordings: CER 0.097. Fine-tuning the whole model instead: 40 clips −25%, 150 clips −47%.", cls: "g--grass" },
];

export function Evidence() {
  const root = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const [stage, setStage] = useState(0);
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    const isReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (isReduced || window.innerWidth < 820 || window.innerWidth === 0) {
      setReduced(true);
      return;
    }
    const ctx = gsap.context(() => {
      const panels = PANELS.length;
      const distance = () =>
        track.current ? track.current.scrollWidth - window.innerWidth : 0;
      gsap.to(track.current, {
        x: () => -distance(),
        ease: "none",
        scrollTrigger: {
          trigger: root.current,
          pin: true,
          scrub: 1,
          start: "top top",
          end: () => "+=" + distance(),
          invalidateOnRefresh: true,
          onUpdate: (self) => {
            const i = Math.min(panels - 1, Math.round(self.progress * (panels - 1)));
            setStage((prev) => (prev !== i ? i : prev));
          },
        },
      });
    }, root);
    return () => ctx.revert();
  }, []);

  if (reduced) {
    return (
      <section className="section" id="evidence">
        <div className="container">
          <p className="eyebrow" style={{ color: "var(--cobalt)" }}>The evidence</p>
          <h2 className="display-lg" style={{ marginBottom: "0.7em" }}>
            What the numbers say.
          </h2>
          <div className="grid grid--2">
            {PANELS.map((p) => (
              <div key={p.key} className={`tile ${p.cls}`}>
                <div className="stat">{p.metric}</div>
                <h3 style={{ margin: "0.2em 0" }}>{p.key}</h3>
                <p style={{ opacity: 0.92 }}>{p.note}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    );
  }

  return (
    <section id="evidence" ref={root} className="ev-root">
      <div className="ev-nav" aria-hidden="true">
        {PANELS.map((p, i) => (
          <div key={p.key} className={`ev-nav__item ${i === stage ? "is-on" : ""}`}>
            <span className="ev-nav__n">{p.n}</span>
            <span className="ev-nav__k">{p.key}</span>
          </div>
        ))}
        <div className="ev-nav__bar">
          <div className="ev-nav__fill" style={{ width: `${(stage / (PANELS.length - 1)) * 100}%` }} />
        </div>
      </div>

      <div className="ev-track" ref={track}>
        {PANELS.map((p) => (
          <div className={`ev-panel ${p.cls}`} key={p.key}>
            <div className="ev-panel__inner">
              <div className="ev-panel__n">{p.n}</div>
              <div className="ev-panel__metric">{p.metric}</div>
              <h3 className="ev-panel__title">{p.key}</h3>
              <p className="ev-panel__note">{p.note}</p>
            </div>
          </div>
        ))}
      </div>

      <style>{`
        .ev-root { position:relative; height:100vh; overflow:hidden; }
        .ev-nav { position:absolute; top:0; left:0; right:0; z-index:5;
          display:flex; gap:8px; padding:20px clamp(20px,5vw,72px); align-items:center; flex-wrap:wrap; }
        .ev-nav__item { display:flex; align-items:center; gap:6px; opacity:0.4;
          transition:opacity .3s; font-family:var(--font-body); }
        .ev-nav__item.is-on { opacity:1; }
        .ev-nav__n { font-family:var(--font-display); font-weight:900; font-size:0.9rem; }
        .ev-nav__k { font-weight:600; }
        .ev-nav__bar { position:absolute; left:0; bottom:0; height:3px; width:100%; background:rgba(20,17,15,0.12); }
        .ev-nav__fill { height:100%; background:var(--ink); transition:width .4s ease; }

        .ev-track { display:flex; height:100vh; width:500vw; }
        .ev-panel { width:100vw; height:100vh; flex-shrink:0; display:grid; place-items:center;
          padding:0 clamp(20px,6vw,90px); }
        .ev-panel.g--cobalt { background:var(--cobalt); }
        .ev-panel.g--violet { background:var(--violet); }
        .ev-panel.g--tangerine { background:var(--tangerine); }
        .ev-panel.g--marigold { background:var(--marigold); }
        .ev-panel.g--grass { background:var(--grass); }
        .ev-panel.g--sky { background:var(--sky); }
        .ev-panel.g--sky, .ev-panel.g--marigold { color:var(--ink); }
        .ev-panel:not(.g--sky):not(.g--marigold) { color:#fff; }
        .ev-panel__inner { width:100%; max-width:760px; text-align:center; }
        .ev-panel__n { font-family:var(--font-display); font-weight:900; font-size:clamp(1.4rem,3vw,2rem); opacity:0.5; }
        .ev-panel__metric { font-family:var(--font-display); font-weight:900;
          font-size:clamp(3rem,10vw,7rem); line-height:0.95; letter-spacing:-0.03em; margin:0.05em 0; }
        .ev-panel__title { font-size:clamp(1.6rem,4vw,3rem); margin:0.1em 0 0.5em; }
        .ev-panel__note { font-size:clamp(1rem,1.6vw,1.35rem); max-width:46ch; margin:0 auto; opacity:0.95; }
      `}</style>
    </section>
  );
}
