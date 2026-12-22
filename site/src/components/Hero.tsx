import ribbon from "../assets/ribbon.webp";
import { scrollToId } from "../lib/scroll";

// Hero: the pitch of one sentence, pre-rendered as a ribbon (same art as the homepage).
export function Hero() {
  return (
    <header className="hero">
      <img className="hero__art" src={ribbon} width={1600} height={760} alt="" />

      <div className="hero__content container">
        <p className="eyebrow reveal is-in">
          Research
        </p>
        <h1 className="hero__title display-xl">
          When speech fails, <em>tone</em> fails first.
          <br />
          And in Mandarin, tone <em>is</em> the word.
        </h1>
        <p className="lead hero__lead">
          A speech pipeline for Mandarin speakers with dysarthria that scores tone
          errors separately from other mistakes.
        </p>
        {/* Buttons, not <a href="#demo">. Under HashRouter the fragment is the
            route, so an anchor hash would navigate instead of scrolling. */}
        <div className="hero__cta">
          <button className="btn" onClick={() => scrollToId("demo")}>
            Hear the problem
          </button>
          <button
            className="btn btn--ghost"
            onClick={() => scrollToId("code")}
          >
            View the code
          </button>
        </div>
      </div>

      <div className="hero__scroll" aria-hidden="true">
        <span>Scroll</span>
        <span className="hero__scroll-line" />
      </div>

      <style>{`
        .hero {
          position: relative; min-height: 100vh; display: flex;
          align-items: flex-start; overflow: hidden;
          background: linear-gradient(#2448e0 45%, #1a34ae); color: #fff;
        }
        .hero__art { position: absolute; left: -4vw; bottom: 0; width: 108vw; max-width: none; height: min(36vw, 42vh); z-index: 0; }
        .hero__content { position: relative; z-index: 2;
          padding: clamp(96px, 13vh, 140px) clamp(20px,5vw,72px) 42vh; }
        .hero .eyebrow, .hero .lead, .hero__scroll { color: #dbe3ff; }
        .hero .btn { background: #fff; color: var(--ink); }
        .hero .btn--ghost { background: transparent; color: #fff; box-shadow: inset 0 0 0 2px #fff; }
        .hero__title { margin: 0.3em 0 0.5em; max-width: none; font-size: clamp(2.1rem, min(4.2vw, 8.4vh), 4.2rem); }
        .hero__title em {
          font-family: var(--font-display); font-style: italic; font-weight: 800;
          letter-spacing: -0.02em;
        }
        .hero__lead { margin-bottom: 2em; }
        .hero__cta { display: flex; gap: 14px; flex-wrap: wrap; }
        .hero__scroll {
          position: absolute; bottom: 28px; left: 50%; transform: translateX(-50%);
          z-index: 2; display: flex; flex-direction: column; align-items: center;
          gap: 8px; font-size: 0.75rem; letter-spacing: 0.2em; text-transform: uppercase;
          }
        .hero__scroll-line {
          width: 1px; height: 42px;
          background: linear-gradient(#fff, transparent);
          animation: scrollpulse 1.8s ease-in-out infinite;
        }
        @keyframes scrollpulse { 0%,100%{opacity:.3} 50%{opacity:1} }
        @media (prefers-reduced-motion: reduce) {
          .hero__scroll-line { animation: none; }
        }
      `}</style>
    </header>
  );
}
