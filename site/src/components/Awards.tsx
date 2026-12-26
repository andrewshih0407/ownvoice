import { Reveal } from "./Reveal";

// Recognition the project has received. Add a row here when a new result is
// confirmed; the badge art is drawn from `mark`, so no logo files are needed.
const AWARDS = [
  {
    mark: "WAICY",
    title: "Global Finalist",
    event: "World Artificial Intelligence Competition for Youth (WAICY)",
    detail: "AI Showcase track",
    year: "2026",
    tone: "cobalt",
  },
  {
    mark: "PH",
    title: "Team of Excellence",
    event: "Presidential Hackathon, Taiwan",
    detail: "International Track · presented at the Presidential Office, Taipei",
    year: "2026",
    tone: "tangerine",
  },
];

function Medal({ mark }: { mark: string }) {
  const size = mark.length > 3 ? 15 : 24;
  return (
    <svg className="award__medal" viewBox="0 0 96 112" aria-hidden="true">
      <path d="M30 0h14l10 40H40zM52 0h14L56 40H42z" fill="currentColor" opacity="0.55" />
      <circle cx="48" cy="68" r="40" fill="var(--ink)" />
      <circle cx="48" cy="68" r="32" fill="none" stroke="currentColor" strokeWidth="3" />
      <text x="48" y="68" dy="0.35em" textAnchor="middle" fill="#fff"
        fontFamily="var(--font-display)" fontWeight="900" fontSize={size}>
        {mark}
      </text>
    </svg>
  );
}

export function Awards() {
  return (
    <section className="section" id="awards">
      <div className="container">
        <Reveal as="p" className="eyebrow">Recognition</Reveal>
        <Reveal as="h2" className="display-lg" delay={60} style={{ marginBottom: "0.8em" }}>
          Awards
        </Reveal>
        <ul className="awards">
          {AWARDS.map((a, i) => (
            <Reveal as="li" key={a.title + a.event} delay={i * 70}>
              <div className={`tile tile--${a.tone} award`}>
                <Medal mark={a.mark} />
                <div>
                  <p className="award__year">{a.year}</p>
                  <h3 className="award__title">{a.title}</h3>
                  <p className="award__event">{a.event}</p>
                  <p className="award__detail">{a.detail}</p>
                </div>
              </div>
            </Reveal>
          ))}
        </ul>
      </div>
      <style>{`
        .awards{list-style:none;margin:0;padding:0;display:grid;gap:20px;
          grid-template-columns:repeat(auto-fit,minmax(300px,1fr))}
        .award{display:flex;gap:22px;align-items:center;height:100%}
        .award__medal{width:84px;flex:none}
        .award__year{font-weight:700;letter-spacing:.12em;font-size:.8rem;opacity:.75}
        .award__title{font-family:var(--font-display);font-weight:900;
          font-size:clamp(1.4rem,2.4vw,1.9rem);letter-spacing:-0.02em;margin:.15em 0}
        .award__event{font-weight:600}
        .award__detail{opacity:.8;font-size:.95rem}
      `}</style>
    </section>
  );
}
