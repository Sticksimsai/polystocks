import { useEffect, useId, useState, type ReactNode } from "react";
import type { FeedEvent } from "./api";
import { avatarStyle, initials } from "./demo";

// ---------------- routing (hash based: works on any static host) ----------------

export type Route = { page: "home" } | { page: "terminal"; id: string } | { page: "leaderboard" };

function parse(hash: string): Route {
  const h = hash.replace(/^#\/?/, "");
  if (h.startsWith("t/")) return { page: "terminal", id: decodeURIComponent(h.slice(2)) };
  if (h === "leaderboard") return { page: "leaderboard" };
  return { page: "home" };
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parse(location.hash));
  useEffect(() => {
    const on = () => { setRoute(parse(location.hash)); window.scrollTo(0, 0); };
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);
  return route;
}

export const href = {
  home: "#/",
  terminal: (id: string) => `#/t/${encodeURIComponent(id)}`,
  leaderboard: "#/leaderboard",
};

// ---------------- formatting ----------------

export const usd = (n: number, digits = 0) =>
  (n < 0 ? "−$" : "$") + Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
export const compactUsd = (n: number) => "$" + Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 }).format(n);
export const signedUsd = (n: number) => (n >= 0 ? "+" : "") + usd(n);
export const pct = (n: number) => `${n >= 0 ? "▲" : "▼"} ${Math.abs(n).toFixed(1)}%`;
export const price = (n: number) => "$" + (n < 1 ? n.toFixed(n < 0.01 ? 5 : 4) : n.toFixed(2));
export const sol = (n: number) => `${n.toLocaleString("en-US", { maximumFractionDigits: 2 })} SOL`;
export const compact = (n: number) => Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(n);

export function ago(iso: string | number, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  return `${Math.floor(s / 86400)}d`;
}

/** Re-render every `ms` so relative times stay fresh. */
export function useNow(ms = 1000): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

/** Shared buyback countdown: random 20–70s like the engine's drip. */
export function useCountdown(): number {
  const [n, setN] = useState(() => 20 + Math.floor(Math.random() * 51));
  useEffect(() => {
    const t = setInterval(() => setN((v) => (v <= 1 ? 20 + Math.floor(Math.random() * 51) : v - 1)), 1000);
    return () => clearInterval(t);
  }, []);
  return n;
}

// ---------------- icons ----------------

const PATHS: Record<string, string> = {
  home: "M3 11l9-8 9 8M5 10v10h14V10",
  chart: "M4 19V5M4 19h16M8 15l4-4 3 3 5-6",
  trophy: "M8 4h8v5a4 4 0 0 1-8 0V4zM4 5h4M16 5h4M5 5a3 3 0 0 0 3 4M19 5a3 3 0 0 1-3 4M12 13v4M8 20h8",
  pulse: "M3 12h4l3-8 4 16 3-8h4",
  search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4",
  copy: "M9 9h11v11H9zM5 15H4V4h11v1",
  ext: "M14 4h6v6M20 4l-9 9M19 14v6H4V5h6",
  wallet: "M3 7h15a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3H3zM3 7V5h13M16 13h2",
  bolt: "M13 3L4 14h7l-1 7 9-11h-7l1-7z",
  shield: "M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6l8-3z",
  x: "M4 4l16 16M20 4L4 20",
  send: "M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z",
  book: "M4 5a2 2 0 0 1 2-2h14v16H6a2 2 0 0 0-2 2V5zM4 19a2 2 0 0 1 2-2h14",
  fire: "M12 3c1 4 5 5 5 10a5 5 0 0 1-10 0c0-3 2-4 2-7 2 1 3 2 3 4",
  back: "M15 6l-6 6 6 6",
  expand: "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5",
};

export function Icon({ name, size = 18, label }: { name: keyof typeof PATHS | string; size?: number; label?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"
      role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <path d={PATHS[name] ?? ""} />
    </svg>
  );
}

export function Logo({ size = 28 }: { size?: number }) {
  const gid = "lg" + useId().replace(/:/g, "");
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <defs>
        <radialGradient id={gid} cx="35%" cy="30%">
          <stop offset="0" stopColor="#F5D0FE" />
          <stop offset=".5" stopColor="#A855F7" />
          <stop offset="1" stopColor="#3B0F75" />
        </radialGradient>
      </defs>
      <circle cx="16" cy="16" r="14" fill={`url(#${gid})`} />
      <path d="M8.5 19.5l4.5-4.5 3.5 2.8 6.5-7.3" stroke="#fff" strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// ---------------- chrome ----------------

export function TopBar({ route }: { route: Route }) {
  const [q, setQ] = useState("");
  return (
    <header className="topbar">
      <div className="wrap">
        <a className="brand" href={href.home}><Logo />Polystocks</a>
        <nav className="nav" aria-label="Main">
          <a href={href.home} aria-current={route.page === "home" ? "page" : undefined}>Markets</a>
          <a href={href.terminal("elon")} aria-current={route.page === "terminal" ? "page" : undefined}>Terminal</a>
          <a href={href.leaderboard} aria-current={route.page === "leaderboard" ? "page" : undefined}>AI leaderboard</a>
        </nav>
        <div className="grow" />
        <form className="search" role="search" onSubmit={(e) => { e.preventDefault(); if (q.trim()) location.hash = href.terminal(q.trim().toLowerCase().replace(/^\$/, "")); }}>
          <Icon name="search" size={16} />
          <label className="sr" htmlFor="q">Search people or tickers</label>
          <input id="q" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search people or $TICKER" />
        </form>
        <button className="btn btn-glow" type="button"><Icon name="wallet" size={16} />Connect</button>
      </div>
    </header>
  );
}

export function Rail({ route }: { route: Route }) {
  const items: [string, string, string, boolean][] = [
    ["home", "Markets", href.home, route.page === "home"],
    ["chart", "Terminal", href.terminal("elon"), route.page === "terminal"],
    ["trophy", "AI leaderboard", href.leaderboard, route.page === "leaderboard"],
    ["pulse", "Live feed", href.home + "#feed", false],
  ];
  return (
    <nav className="rail" aria-label="Sections">
      <a href={href.home} aria-label="Polystocks home" style={{ marginBottom: 10 }}><Logo size={30} /></a>
      {items.map(([icon, label, to, on]) => (
        <a key={label} href={to} aria-label={label} title={label} aria-current={on ? "page" : undefined}><Icon name={icon} /></a>
      ))}
      <div className="spacer" />
      <a href="https://x.com" aria-label="X" title="X"><Icon name="x" /></a>
      <a href="https://t.me" aria-label="Telegram" title="Telegram"><Icon name="send" /></a>
      <a href="https://github.com/Sticksimsai/polystocks" aria-label="Docs" title="Docs"><Icon name="book" /></a>
    </nav>
  );
}

/** Scrolling strip of the latest AI calls, like a news wire. */
export function Ticker({ feed }: { feed: FeedEvent[] }) {
  const now = useNow(5000);
  const items = feed.filter((e) => e.type !== "buyback").slice(0, 10);
  if (!items.length) return null;
  const loop = [...items, ...items];
  return (
    <div className="ticker" aria-label="Latest AI calls">
      <div className="ticker-track">
        {loop.map((e, i) => (
          <a key={i} className="tick" href={href.terminal(e.subject_id)} aria-hidden={i >= items.length ? true : undefined} tabIndex={i >= items.length ? -1 : undefined}>
            <div className="tick-top">
              <span className="avatar" style={{ ...avatarStyle(e.subject_id), width: 22, height: 22, fontSize: 9 }}>{initials(e.ticker)}</span>
              <strong>{e.ticker} AI</strong>
              <span className="muted mono" style={{ fontSize: 11 }}>{describeShort(e)}</span>
              <span className="tick-time">{ago(e.created_at, now)}</span>
            </div>
            <p>{String(e.data.reason ?? "")}</p>
          </a>
        ))}
      </div>
    </div>
  );
}

function describeShort(e: FeedEvent): string {
  if (e.type === "halt") return "paused";
  const d = e.data as { side?: string; market?: string };
  return `${(d.side ?? "").toUpperCase()} ${d.market ?? ""}`;
}

export function Avatar({ id, name, size = 38 }: { id: string; name: string; size?: number }) {
  return <span className="avatar" style={{ ...avatarStyle(id), width: size, height: size, fontSize: size * 0.34 }}>{initials(name)}</span>;
}

export function Sparkline({ values, width = 120, height = 32 }: { values: number[]; width?: number; height?: number }) {
  if (values.length < 2) return null;
  const min = Math.min(...values), max = Math.max(...values);
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * width},${height - 3 - ((v - min) / (max - min || 1)) * (height - 6)}`).join(" ");
  const up = values[values.length - 1]! >= values[0]!;
  const c = up ? "#34D399" : "#F87171";
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      <polyline points={pts} fill="none" stroke={c} strokeWidth="1.8" style={{ filter: `drop-shadow(0 0 4px ${c}88)` }} />
    </svg>
  );
}

export function Orb({ size }: { size?: number }) {
  return (
    <div className="orb" style={size ? { width: size, height: size } : undefined} aria-hidden="true">
      <div className="halo" /><div className="ring" /><div className="ring r2" /><div className="core" />
    </div>
  );
}

export function DemoNote({ demo, children }: { demo: boolean; children?: ReactNode }) {
  if (!demo) return null;
  return <span className="pill pill-warn" title="Shown until the first token launches">{children ?? "Demo data"}</span>;
}

export function FeedItem({ e, now }: { e: FeedEvent; now: number }) {
  const d = e.data as Record<string, unknown>;
  let tag = "BUY", cls = "tag-buy", title = "", detail = "";
  if (e.type === "buyback") {
    title = `$${e.ticker} bought back ${sol(Number(d.sol))}`;
    detail = d.kind === "trade" ? "Instant buyback from a winning trade · burned" : "Drip buyback · burned";
  } else if (e.type === "halt") {
    tag = "HALT"; cls = "tag-halt";
    title = `${e.ticker} AI paused until 00:00 UTC`;
    detail = String(d.reason ?? "");
  } else {
    const side = String(d.side);
    tag = side.toUpperCase();
    cls = side === "long" ? "tag-long" : side === "short" ? "tag-short" : "tag-close";
    const pnl = d.pnlUsd as number | null;
    title = side === "close" && pnl != null
      ? `${e.ticker} AI closed ${d.market} ${signedUsd(pnl)}`
      : `${e.ticker} AI · ${side} ${d.market} ${usd(Number(d.notionalUsd))}`;
    detail = String(d.reason ?? "");
  }
  return (
    <li>
      <span className={`tag ${cls}`}>{tag}</span>
      <a href={href.terminal(e.subject_id)} style={{ flex: 1, minWidth: 0, color: "inherit" }}>
        <span style={{ display: "block", fontWeight: 500 }}>{title}</span>
        <span className="muted" style={{ display: "block", fontSize: 13, marginTop: 2 }}>{detail}</span>
      </a>
      <span className="mono muted" style={{ fontSize: 12 }}>{ago(e.created_at, now)}</span>
    </li>
  );
}
