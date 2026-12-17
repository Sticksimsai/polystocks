import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import type { FeedEvent } from "./api";
import WalletButton from "./WalletButton";
import { avatarStyle, initials } from "./avatar";

// ---------------- routing (clean paths: /markets, /docs/fees#limits, /t/elon) ----------------
// The host rewrites every path to index.html; old "#/..." links are converted on load.

export type Route = { page: "home"; anchor?: string } | { page: "terminal"; id: string } | { page: "leaderboard" } | { page: "markets" } | { page: "buybacks" } | { page: "docs"; slug: string; anchor?: string };

function parse(path: string, hash: string): Route {
  const h = path.replace(/^\/+|\/+$/g, "");
  const anchor = hash.replace(/^#/, "") || undefined;
  if (h.startsWith("t/")) return { page: "terminal", id: decodeURIComponent(h.slice(2)) };
  if (h === "leaderboard") return { page: "leaderboard" };
  if (h === "markets") return { page: "markets" };
  if (h === "buybacks") return { page: "buybacks" };
  if (h === "docs" || h.startsWith("docs/")) return { page: "docs", slug: h.slice(5) || "introduction", anchor };
  if (h.startsWith("home/")) return { page: "home", anchor: h.slice(5) };
  return { page: "home", anchor };
}

/** Turn a legacy "#/markets" or "#/docs/fees#x" URL into "/markets" / "/docs/fees#x" without a reload. */
function upgradeLegacyHash() {
  if (!location.hash.startsWith("#/")) return;
  const rest = location.hash.slice(2);
  const i = rest.indexOf("#");
  const path = "/" + (i < 0 ? rest : rest.slice(0, i));
  history.replaceState(null, "", path + (i < 0 ? "" : rest.slice(i)));
}
upgradeLegacyHash();

const current = () => parse(location.pathname, location.hash);

/** Client-side navigation to a site path ("/markets", "/docs/fees#limits"). */
export function navigate(to: string, replace = false) {
  if (to === location.pathname + location.hash) return;
  history[replace ? "replaceState" : "pushState"](null, "", to);
  dispatchEvent(new Event("ps:navigate"));
}

export function useRoute(): Route {
  const [route, setRoute] = useState(current);
  useEffect(() => {
    const on = () => {
      const r = current();
      setRoute(r);
      if ((r.page === "home" || r.page === "docs") && r.anchor) {
        setTimeout(() => document.getElementById(r.anchor!)?.scrollIntoView({ behavior: "smooth" }), 60);
      } else window.scrollTo(0, 0);
    };
    // Same-origin links navigate in place; new tabs, downloads and modified clicks behave normally.
    const click = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a");
      if (!a || (a.target && a.target !== "_self") || a.hasAttribute("download")) return;
      const raw = a.getAttribute("href") ?? "";
      if (!raw.startsWith("/") || raw.startsWith("//")) return;
      e.preventDefault();
      navigate(raw);
    };
    addEventListener("popstate", on);
    addEventListener("ps:navigate", on);
    document.addEventListener("click", click);
    return () => { removeEventListener("popstate", on); removeEventListener("ps:navigate", on); document.removeEventListener("click", click); };
  }, []);
  return route;
}

export const href = {
  home: "/",
  section: (id: string) => `/home/${id}`,
  terminal: (id: string) => `/t/${encodeURIComponent(id)}`,
  leaderboard: "/leaderboard",
  markets: "/markets",
  buybacks: "/buybacks",
  docs: (slug = "introduction") => `/docs/${slug}`,
};

// ---------------- formatting ----------------

export const usd = (n: number, digits = 0) =>
  (n < 0 ? "−$" : "$") + Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
export const compactUsd = (n: number) => "$" + Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 }).format(n);
export const signedUsd = (n: number) => (n >= 0 ? "+" : "") + usd(n);
/** Odds as Polymarket shows them: "<1" and ">99" instead of a misleading 0 or 100. */
export const odds = (p: number) => (p < 0.01 ? "<1" : p > 0.99 ? ">99" : String(Math.round(p * 100)));
export const pct = (n: number) => `${n >= 0 ? "+" : "−"}${Math.abs(n).toFixed(1)}%`;
const SUB = "₀₁₂₃₄₅₆₇₈₉";
/** Prices from $1,000s down to $0.0₆5 = $0.0000005 (subscript = zeros after the point, as on DEX screeners). */
export const price = (n: number) => {
  if (!Number.isFinite(n)) return "—";
  if (n >= 1) return "$" + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (n >= 0.001) return "$" + n.toFixed(n < 0.01 ? 5 : 4);
  if (n <= 0) return "$0";
  const zeros = Math.ceil(-Math.log10(n)) - 1; // zeros between the point and the first digit
  const digits = Math.round(n * 10 ** (zeros + 3)).toString().slice(0, 3).replace(/0+$/, "") || "0";
  return "$0.0" + String(zeros).split("").map((d) => SUB[+d]).join("") + digits;
};
export const sol = (n: number) => `${n.toLocaleString("en-US", { maximumFractionDigits: 2 })} SOL`;
export const compact = (n: number) => Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(n);

export function ago(iso: string | number, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 5) return "just now";
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

export function useNow(ms = 1000): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

/** Shared buyback countdown: random 20–70s like the engine's drip. Returns [secondsLeft, totalForThisCycle]. */
export function useCountdown(): [number, number] {
  const [s, setS] = useState(() => { const t = 20 + Math.floor(Math.random() * 51); return { n: t, total: t }; });
  useEffect(() => {
    const t = setInterval(() => setS((v) => {
      if (v.n > 1) return { ...v, n: v.n - 1 };
      const total = 20 + Math.floor(Math.random() * 51);
      return { n: total, total };
    }), 1000);
    return () => clearInterval(t);
  }, []);
  return [s.n, s.total];
}

/** Adds `.in` to every `.reveal` inside the returned ref when it scrolls into view. */
export function useReveal<T extends HTMLElement>(deps: unknown[] = []) {
  const ref = useRef<T>(null);
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const els = root.querySelectorAll<HTMLElement>(".reveal:not(.in)");
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); }
    }, { threshold: 0.12, rootMargin: "0px 0px -40px 0px" });
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return ref;
}

/** Animated count-up once `start` becomes true. */
export function useCountUp(target: number, start: boolean, ms = 1600): number {
  const [v, setV] = useState(0);
  useEffect(() => {
    if (!start) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { setV(target); return; }
    let raf = 0;
    const t0 = performance.now();
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / ms);
      setV(target * (1 - Math.pow(1 - k, 3)));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, start, ms]);
  return v;
}

// ---------------- icons ----------------

const PATHS: Record<string, string> = {
  search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4",
  arrow: "M7 17L17 7M9 7h8v8",
  right: "M5 12h14M13 6l6 6-6 6",
  ext: "M14 4h6v6M20 4l-9 9M19 14v6H4V5h6",
  wallet: "M3 7h15a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3H3zM3 7V5h13M16 13h2",
  coin: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9 9.5c0-1 1.3-1.8 3-1.8s3 .8 3 1.8-1.3 1.6-3 1.9-3 .9-3 1.9 1.3 1.8 3 1.8 3-.8 3-1.8M12 6.5v11",
  vault: "M4 5h16v14H4zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM4 19v2M20 19v2",
  news: "M4 5h13v14H6a2 2 0 0 1-2-2V5zM17 9h3v8a2 2 0 0 1-2 2M8 9h5M8 13h5",
  loop: "M17 2l3 3-3 3M4 11V9a4 4 0 0 1 4-4h12M7 22l-3-3 3-3M20 13v2a4 4 0 0 1-4 4H4",
  shield: "M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6l8-3z",
  fire: "M12 3c1 4 5 5 5 10a5 5 0 0 1-10 0c0-3 2-4 2-7 2 1 3 2 3 4",
  back: "M15 6l-6 6 6 6",
  pulse: "M3 12h4l3-8 4 16 3-8h4",
  bell: "M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15L6 16zM10 20a2 2 0 0 0 4 0",
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20a7.5 7.5 0 0 1 15 0",
  chev: "M9 6l6 6-6 6",
  xlogo: "M4 4l16 16M20 4L4 20",
  chart: "M4 19V5M4 19h16M8 15l4-4 3 3 5-6",
  check: "M5 12.5l4.5 4.5L19 7.5",
};

export function Icon({ name, size = 18, label }: { name: string; size?: number; label?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"
      role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <path d={PATHS[name] ?? ""} />
    </svg>
  );
}

export const LOGO_P = "M425,405 L630,403 C730,403 805,480 805,585 C805,650 778,705 732,745 C715,680 660,637 592,637 C525,637 470,680 455,752 L535,752 L512,882 L347,948 Z M676,550 A76,76 0 1 0 524,550 A76,76 0 1 0 676,550 Z";
export const LOGO_ARC = "M568,367 C620,300 690,272 745,272 C845,272 922,360 922,470 C922,555 885,625 830,662 C852,600 858,520 834,458 C795,378 690,330 568,367 Z";

/** The Popstock mark: a P holding a person, broadcasting. `animated` loops the signal. */
export function Logo({ size = 30, invert = false, animated = false }: { size?: number; invert?: boolean; animated?: boolean }) {
  return (
    <svg className={"logo" + (animated ? " logo-live" : "")} width={size} height={size} viewBox="330 250 610 720"
      aria-hidden="true" style={{ color: invert ? "#0A0A0A" : "#F4F4F2" }}>
      <g fill="currentColor">
        {animated && <path className="logo-ripple" d={LOGO_ARC} />}
        {animated && <path className="logo-ripple r2" d={LOGO_ARC} />}
        <path className="logo-arc" d={LOGO_ARC} />
        <path className="logo-p" fillRule="evenodd" d={LOGO_P} />
      </g>
    </svg>
  );
}

export function WhiteButton({ to, children, onClick }: { to?: string; children: ReactNode; onClick?: () => void }) {
  const inner = <>{children}<span className="arrow"><Icon name="arrow" size={16} /></span></>;
  return to
    ? <a className="btn btn-white" href={to}>{inner}</a>
    : <button type="button" className="btn btn-white" onClick={onClick}>{inner}</button>;
}

// ---------------- chrome ----------------

export function TopBar({ route }: { route: Route }) {
  const [q, setQ] = useState("");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.key === "/" && t?.tagName !== "INPUT" && t?.tagName !== "TEXTAREA") { e.preventDefault(); input.current?.focus(); }
    };
    addEventListener("keydown", on);
    return () => removeEventListener("keydown", on);
  }, []);
  return (
    <header className="topbar">
      <div className="page">
        <a className="brand" href={href.home}><Logo size={32} animated />Popstock</a>
        <nav className="nav" aria-label="Main">
          <a style={{ ["--d" as string]: ".05s" }} href={href.markets} aria-current={route.page === "markets" || route.page === "terminal" ? "page" : undefined}>Markets</a>
          <a style={{ ["--d" as string]: ".1s" }} href={href.section("wire")}>Live wire</a>
          <a style={{ ["--d" as string]: ".12s" }} href={href.buybacks} aria-current={route.page === "buybacks" ? "page" : undefined}>Buybacks</a>
          <a style={{ ["--d" as string]: ".2s" }} href={href.docs()} aria-current={route.page === "docs" ? "page" : undefined}>Docs</a>
        </nav>
        <form className="search" role="search" onSubmit={(e) => { e.preventDefault(); if (q.trim()) navigate(href.terminal(q.trim().toLowerCase().replace(/^\$/, "").split(" ")[0]!)); }}>
          <Icon name="search" size={18} />
          <label className="sr" htmlFor="q">Search people or tickers</label>
          <input ref={input} id="q" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" />
          <span className="kbd" aria-hidden="true">/</span>
        </form>
        <a className="iconbtn xlink" href={X_URL} target="_blank" rel="noreferrer" aria-label="Popstock on X (@UsePopStock)" title="@UsePopStock on X" style={{ ["--d" as string]: ".3s" }}>
          <svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg>
        </a>
        <button className="iconbtn" type="button" aria-label="Notifications"><Icon name="bell" size={20} /></button>
        <WalletButton />
      </div>
    </header>
  );
}

export function Avatar({ id, name, size = 36 }: { id: string; name: string; size?: number }) {
  return <span className="avatar" style={{ ...avatarStyle(id), width: size, height: size, fontSize: size * 0.34 }}>{initials(name)}</span>;
}

export function Sparkline({ values, width = 120, height = 36, fill = false }: { values: number[]; width?: number; height?: number; fill?: boolean }) {
  const gid = "sp" + useId().replace(/:/g, "");
  if (values.length < 2) return null;
  const min = Math.min(...values), max = Math.max(...values);
  const xy = values.map((v, i) => [(i / (values.length - 1)) * width, height - 3 - ((v - min) / (max - min || 1)) * (height - 6)] as const);
  const pts = xy.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const up = values[values.length - 1]! >= values[0]!;
  const c = up ? "#3DDC97" : "#FF6B6B";
  return (
    <svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true" style={{ display: "block", maxWidth: fill ? "none" : width }}>
      {fill && (
        <>
          <defs><linearGradient id={gid} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={c} stopOpacity=".25" /><stop offset="1" stopColor={c} stopOpacity="0" /></linearGradient></defs>
          <polygon points={`0,${height} ${pts} ${width},${height}`} fill={`url(#${gid})`} style={{ animation: "fadeUp 1.2s .4s ease both" }} />
        </>
      )}
      <polyline className="spark-line" pathLength={1} points={pts} fill="none" stroke={c} strokeWidth="1.8" vectorEffect="non-scaling-stroke" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function DemoNote({ demo, children }: { demo: boolean; children?: ReactNode }) {
  if (!demo) return null;
  return <span className="pill pill-warn" title="Shown until the first token launches">{children ?? "Preview data"}</span>;
}

export function FeedItem({ e, now }: { e: FeedEvent; now: number }) {
  const d = e.data as Record<string, unknown>;
  let tag = "BUYBACK", cls = "tag-buy", title = "", detail = "";
  if (e.type === "buyback") {
    title = `$${e.ticker} bought back ${sol(Number(d.sol))}`;
    detail = d.kind === "trade" ? "Paid for by a winning trade, then burned" : "Routine buyback, then burned";
  } else if (e.type === "halt") {
    tag = "PAUSED"; cls = "tag-halt";
    title = `${e.ticker} trader paused until midnight UTC`;
    detail = String(d.reason ?? "");
  } else {
    const side = String(d.side);
    tag = side.toUpperCase();
    cls = side === "long" ? "tag-long" : side === "short" ? "tag-short" : "tag-close";
    const pnl = d.pnlUsd as number | null;
    title = side === "close" && pnl != null
      ? `${e.ticker} trader closed ${d.market} at ${signedUsd(pnl)}`
      : `${e.ticker} trader went ${side} ${d.market}`;
    detail = String(d.reason ?? "");
  }
  return (
    <li>
      <span className={`tag ${cls}`}>{tag}</span>
      <a href={href.terminal(e.subject_id)} style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: "block", fontWeight: 500 }}>{title}</span>
        <span className="muted" style={{ display: "block", fontSize: 13, marginTop: 2 }}>{detail}</span>
      </a>
      <span className="muted num" style={{ fontSize: 12, whiteSpace: "nowrap" }}>{ago(e.created_at, now)}</span>
    </li>
  );
}

export const X_URL = "https://x.com/UsePopStock";

export function Footer() {
  const cols: [string, [string, string][]][] = [
    ["Product", [["Markets", href.markets], ["Buybacks", href.buybacks], ["Live wire", href.section("wire")], ["Leaderboard", href.leaderboard], ["How it works", href.section("how")]]],
    ["Learn", [["Introduction", href.docs("introduction")], ["Fees", href.docs("fees")], ["The AI trader", href.docs("ai-trader")], ["Risk limits", href.docs("risk")], ["Buybacks & burns", href.docs("buybacks")]]],
    ["Build", [["API reference", href.docs("api")], ["Data models", href.docs("data-models")], ["Architecture", href.docs("architecture")]]],
    ["More", [["FAQ", href.docs("faq")], ["Risks", href.docs("risks")], ["X (@UsePopStock)", X_URL]]],
  ];
  return (
    <footer className="foot">
      <div className="foot-top">
        <div className="foot-brand">
          <a className="brand" href={href.home}><Logo />Popstock</a>
          <p className="muted">Attention markets. One official token per person, backed by a treasury that trades their news.</p>
        </div>
        {cols.map(([h, links]) => (
          <div key={h} className="foot-col">
            <h4>{h}</h4>
            {links.map(([l, u]) => <a key={l} href={u} {...(u.startsWith("http") ? { target: "_blank", rel: "noreferrer" } : {})}>{l}</a>)}
          </div>
        ))}
      </div>
      <div className="foot-legal">
        <span>© {new Date().getFullYear()} Popstock</span>
        <span>Tokens are not shares and give no claim on any person or company. Nobody named here endorses or is affiliated with Popstock. Trading is risky; only use money you can afford to lose.</span>
      </div>
    </footer>
  );
}
