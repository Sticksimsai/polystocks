import { LOGO_ARC, LOGO_P } from "./ui";
import { useEffect, useState } from "react";

/** Show the intro once per browser session (and never with reduced motion). */
function decide(): boolean {
  try {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
    if (sessionStorage.getItem("ps-intro")) return false;
    sessionStorage.setItem("ps-intro", "1");
    return true;
  } catch {
    return false;
  }
}

export const SHOW_INTRO = decide();
/** Seconds the rest of the page waits before its entrance animations. */
export const BOOT = SHOW_INTRO ? 1.95 : 0;
document.documentElement.style.setProperty("--boot", `${BOOT}s`);

export default function Intro() {
  const [stage, setStage] = useState<"in" | "out" | "gone">(SHOW_INTRO ? "in" : "gone");
  useEffect(() => {
    if (!SHOW_INTRO) return;
    const a = setTimeout(() => setStage("out"), 1850);
    const b = setTimeout(() => setStage("gone"), 2750);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, []);
  if (stage === "gone") return null;
  return (
    <div className={`intro${stage === "out" ? " out" : ""}`} aria-hidden="true">
      <div className="glow" />
      <div className="stage">
        <svg className="intro-mark" viewBox="330 250 610 720">
          <g fill="currentColor">
            <path className="ir" d={LOGO_ARC} />
            <path className="ir r2" d={LOGO_ARC} />
            <path className="ia" d={LOGO_ARC} />
            <path className="ip" fillRule="evenodd" d={LOGO_P} />
          </g>
        </svg>
        <span className="word">{"Popstocks".split("").map((c, i) => <span key={i} style={{ animationDelay: `${0.7 + i * 0.045}s` }}>{c}</span>)}</span>
        <span className="tag">Attention markets</span>
      </div>
      <div className="bar"><i /></div>
    </div>
  );
}
