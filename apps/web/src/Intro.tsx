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
export const BOOT = SHOW_INTRO ? 1.15 : 0;
document.documentElement.style.setProperty("--boot", `${BOOT}s`);

export default function Intro() {
  const [stage, setStage] = useState<"in" | "out" | "gone">(SHOW_INTRO ? "in" : "gone");
  useEffect(() => {
    if (!SHOW_INTRO) return;
    const a = setTimeout(() => setStage("out"), 1050);
    const b = setTimeout(() => setStage("gone"), 1900);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, []);
  if (stage === "gone") return null;
  return (
    <div className={`intro${stage === "out" ? " out" : ""}`} aria-hidden="true">
      <div className="mark">
        <svg width="46" height="46" viewBox="0 0 32 32">
          <circle cx="16" cy="16" r="15" fill="#F4F4F2" />
          <path className="draw" d="M8 20.5l5-5 3.6 2.9L24 11" stroke="#0A0A0A" strokeWidth="2.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <span className="word">{"Polystocks".split("").map((c, i) => <span key={i} style={{ animationDelay: `${0.25 + i * 0.035}s` }}>{c}</span>)}</span>
      </div>
      <div className="bar" />
    </div>
  );
}
