// Brand type options. The Brand page previews them; choosing one applies it
// site-wide (saved in this browser) so you can judge it on real pages.

export interface FontOption {
  id: string;
  name: string;
  vibe: string;
  display: string;
  body: string;
  mono: string;
  css: string;
}

const g = (q: string) => `https://fonts.googleapis.com/css2?${q}&display=swap`;

export const FONT_OPTIONS: FontOption[] = [
  { id: "tight", name: "Inter Tight + Inter", vibe: "Clean fintech. Neutral, dense, very readable. What the site uses now.", display: "'Inter Tight'", body: "Inter", mono: "Inter", css: g("family=Inter:wght@400;500;600&family=Inter+Tight:wght@500;600;700") },
  { id: "grotesk", name: "Space Grotesk + JetBrains Mono", vibe: "Crypto terminal. Quirky geometric headlines with code-like numbers.", display: "'Space Grotesk'", body: "Inter", mono: "'JetBrains Mono'", css: g("family=Space+Grotesk:wght@500;600;700&family=JetBrains+Mono:wght@400;600&family=Inter:wght@400;500;600") },
  { id: "editorial", name: "Instrument Serif + Inter", vibe: "Editorial newsroom. Serif headlines that feel like a front page.", display: "'Instrument Serif'", body: "Inter", mono: "Inter", css: g("family=Instrument+Serif:ital@0;1&family=Inter:wght@400;500;600") },
  { id: "unbounded", name: "Unbounded + Manrope", vibe: "Loud web3. Wide, rounded display type that owns a timeline screenshot.", display: "Unbounded", body: "Manrope", mono: "Manrope", css: g("family=Unbounded:wght@500;600;700&family=Manrope:wght@400;500;600;700") },
  { id: "sora", name: "Sora + IBM Plex Mono", vibe: "Modern trading desk. Soft geometric shapes, precise mono figures.", display: "Sora", body: "Sora", mono: "'IBM Plex Mono'", css: g("family=Sora:wght@400;500;600;700&family=IBM+Plex+Mono:wght@400;500;600") },
  { id: "bricolage", name: "Bricolage Grotesque + Geist Mono", vibe: "Characterful and current. Ink-trap details, friendly but sharp.", display: "'Bricolage Grotesque'", body: "Geist", mono: "'Geist Mono'", css: g("family=Bricolage+Grotesque:opsz,wght@12..96,500;12..96,600;12..96,700&family=Geist:wght@400;500;600&family=Geist+Mono:wght@400;600") },
];

const loaded = new Set<string>();
export function loadFont(f: FontOption): void {
  if (loaded.has(f.id)) return;
  loaded.add(f.id);
  const l = document.createElement("link");
  l.rel = "stylesheet";
  l.href = f.css;
  document.head.appendChild(l);
}

export function currentFontId(): string {
  try { return localStorage.getItem("ps-font") ?? "tight"; } catch { return "tight"; }
}

export function applyFont(id: string): void {
  const f = FONT_OPTIONS.find((x) => x.id === id) ?? FONT_OPTIONS[0]!;
  loadFont(f);
  const r = document.documentElement.style;
  r.setProperty("--display", `${f.display}, Inter, system-ui, sans-serif`);
  r.setProperty("--body", `${f.body}, Inter, system-ui, sans-serif`);
  r.setProperty("--mono", `${f.mono}, ui-monospace, monospace`);
  try { localStorage.setItem("ps-font", f.id); } catch { /* private mode */ }
}
