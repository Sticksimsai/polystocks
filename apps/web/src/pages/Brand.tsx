import { useEffect, useState } from "react";
import { FONT_OPTIONS, applyFont, currentFontId, loadFont } from "../fonts";
import { Icon, href, useReveal } from "../ui";

export default function Brand() {
  const [current, setCurrent] = useState(currentFontId());
  const ref = useReveal<HTMLDivElement>([]);
  useEffect(() => { FONT_OPTIONS.forEach(loadFont); }, []);

  const use = (id: string) => { applyFont(id); setCurrent(id); };

  return (
    <div className="page" ref={ref} style={{ paddingBottom: 96 }}>
      <div className="section-title reveal" style={{ marginTop: 48 }}>
        <div>
          <div className="kicker-chip"><span className="dot" />Brand</div>
          <h2>Type options</h2>
          <p>Six pairings for the Polystocks brand. Press “Try on site” to switch the whole site to that font, then browse. It's saved in this browser only.</p>
        </div>
        <a className="btn btn-sm" href={href.home}>Back to site <Icon name="right" size={14} /></a>
      </div>

      <div className="brand-grid">
        {FONT_OPTIONS.map((f, i) => {
          const on = current === f.id;
          return (
            <article key={f.id} className={`card spot lift brand-card reveal d${(i % 3) + 1}${on ? " on" : ""}`}>
              <header>
                <span className="num dim" style={{ fontSize: 13, fontWeight: 600 }}>{String(i + 1).padStart(2, "0")}</span>
                <span style={{ fontWeight: 600 }}>{f.name}</span>
                {on && <span className="pill pill-up" style={{ marginLeft: "auto" }}><span className="dot" />In use</span>}
              </header>
              <div style={{ fontFamily: f.display, fontSize: 40, fontWeight: 600, letterSpacing: "-0.03em", lineHeight: 1 }}>Polystocks</div>
              <div style={{ fontFamily: f.display, fontSize: 28, fontWeight: 600, letterSpacing: "-0.03em", lineHeight: 1.05, margin: "14px 0 10px" }}>Trade the people moving markets</div>
              <p style={{ fontFamily: f.body, color: "var(--muted)", margin: 0 }}>Every name gets one official token. Its treasury trades their news and buys the token back with every win.</p>
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", margin: "16px 0", fontFamily: f.mono }}>
                <span className="cp call">CALL ▲</span>
                <strong style={{ fontFamily: f.mono, fontSize: 20 }}>$ELON $0.0412</strong>
                <span className="up" style={{ fontFamily: f.mono }}>+18.4%</span>
              </div>
              <p className="muted" style={{ fontSize: 13, margin: "0 0 16px" }}>{f.vibe}</p>
              <button type="button" className={`btn btn-sm ${on ? "" : "btn-light"}`} onClick={() => use(f.id)} disabled={on}>{on ? "Using this font" : "Try on site"}</button>
            </article>
          );
        })}
      </div>
    </div>
  );
}
