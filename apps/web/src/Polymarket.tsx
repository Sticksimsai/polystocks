import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { PMarket, PMOutcome } from "./api";
import { odds } from "./ui";
import { SERIES } from "./Viz";

/* Polymarket building blocks: the source badge, an odds ring and 7-day odds charts. */

export const isBinary = (m: PMarket) => m.outcomes.length === 2 && /^yes$/i.test(m.outcomes[0]!.name);

/** The outcomes we chart, with their line colour. Binary markets chart "Yes" only. */
export function charted(m: PMarket): (PMOutcome & { color: string })[] {
  if (isBinary(m)) {
    const y = m.outcomes[0]!;
    return [{ ...y, color: "var(--up)" }];
  }
  return m.outcomes.slice(0, 3).map((o, i) => ({ ...o, color: SERIES[i]! }));
}

/** Polymarket's own favicon + name, so every odds card says where the number comes from. */
export function PMLogo({ size = 14, label = true }: { size?: number; label?: boolean }) {
  const [bad, setBad] = useState(false);
  return (
    <span className="pmlogo" title="Odds from Polymarket">
      {bad ? (
        <span className="pmlogo-f" style={{ width: size, height: size, fontSize: size * 0.62 }}>P</span>
      ) : (
        <img src="https://www.google.com/s2/favicons?domain=polymarket.com&sz=64" width={size} height={size} alt="" loading="lazy" onError={() => setBad(true)} />
      )}
      {label && <span>Polymarket</span>}
    </span>
  );
}

/** Colour for a probability: red at 0, amber in the middle, green at 1. */
export function oddsColor(p: number): string {
  const h = Math.round(Math.max(0, Math.min(1, p)) * 130);
  return `hsl(${h} 72% 56%)`;
}

/** Circular odds gauge. The arc sweeps in when it first renders. */
export function OddsRing({ p, size = 56, stroke = 5, label = "chance", big }: { p: number; size?: number; stroke?: number; label?: string; big?: boolean }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const [on, setOn] = useState(false);
  useEffect(() => { const t = requestAnimationFrame(() => setOn(true)); return () => cancelAnimationFrame(t); }, []);
  const col = oddsColor(p);
  return (
    <span className={`oring${big ? " big" : ""}`} style={{ width: size, height: size }} role="img" aria-label={`${odds(p)}% ${label}`}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,.08)" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={col} strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={on ? c * (1 - Math.max(0.005, p)) : c}
          transform={`rotate(-90 ${size / 2} ${size / 2})`} style={{ transition: "stroke-dashoffset 1.1s cubic-bezier(.2,.8,.2,1)", filter: `drop-shadow(0 0 6px ${col.replace("56%)", "56% / .45)")})` }} />
      </svg>
      <span className="oring-t"><b className="num">{odds(p)}%</b><small>{label}</small></span>
    </span>
  );
}

/** "+4.2 pts" 7-day move. */
export function Move({ d }: { d?: number | null }) {
  if (d == null || !Number.isFinite(d)) return null;
  const k = Math.abs(d) < 0.5 ? "flat" : d > 0 ? "up" : "down";
  return <span className={`pmove ${k}`}>{k === "up" ? "▲" : k === "down" ? "▼" : "•"} {Math.abs(d).toFixed(1)} pts <small>7d</small></span>;
}

interface Line { name: string; color: string; pts: [number, number][] }

function lines(m: PMarket): Line[] {
  const now = Math.floor(Date.now() / 1000);
  return charted(m)
    .filter((o) => o.history && o.history.length > 1)
    .map((o) => {
      const last = o.history![o.history!.length - 1]!;
      // Extend to "now" only when the series stops short (quiet markets); otherwise it already ends at the latest tick.
      const pts = now - last[0] > 3 * 3600 ? [...o.history!, [now, o.prob] as [number, number]] : o.history!;
      return { name: o.name, color: o.color, pts };
    });
}

function domain(ls: Line[], pad: number): [number, number, number, number] {
  let t0 = Infinity, t1 = -Infinity, lo = Infinity, hi = -Infinity;
  for (const l of ls) for (const [t, p] of l.pts) { t0 = Math.min(t0, t); t1 = Math.max(t1, t); lo = Math.min(lo, p); hi = Math.max(hi, p); }
  lo = Math.max(0, lo - pad); hi = Math.min(1, hi + pad);
  if (hi - lo < 0.04) { const mid = (hi + lo) / 2; lo = Math.max(0, mid - 0.02); hi = Math.min(1, mid + 0.02); }
  return [t0, t1, lo, hi];
}

const path = (pts: [number, number][], x: (t: number) => number, y: (p: number) => number) =>
  pts.map(([t, p], i) => `${i ? "L" : "M"}${x(t).toFixed(1)},${y(p).toFixed(1)}`).join("");

/** Small 7-day odds chart for cards. Draws itself in when it mounts. */
export function OddsSpark({ m, h = 54 }: { m: PMarket; h?: number }) {
  const ls = useMemo(() => lines(m), [m]);
  const gid = useId().replace(/:/g, "");
  if (!ls.length) return null;
  const W = 300, H = h, P = 3;
  const [t0, t1, lo, hi] = domain(ls, 0.02);
  const x = (t: number) => P + ((t - t0) / Math.max(1, t1 - t0)) * (W - P * 2 - 4);
  const y = (p: number) => P + (1 - (p - lo) / (hi - lo)) * (H - P * 2);
  const single = ls.length === 1;
  return (
    <svg className="pspark" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
      {single && (
        <>
          <defs>
            <linearGradient id={`g${gid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor={ls[0]!.color} stopOpacity=".28" />
              <stop offset="1" stopColor={ls[0]!.color} stopOpacity="0" />
            </linearGradient>
          </defs>
          <path className="pspark-a" d={`${path(ls[0]!.pts, x, y)}L${x(t1).toFixed(1)},${H}L${x(t0).toFixed(1)},${H}Z`} fill={`url(#g${gid})`} />
        </>
      )}
      {ls.map((l, i) => (
        <g key={l.name}>
          <path className="pspark-l" d={path(l.pts, x, y)} fill="none" stroke={l.color} strokeWidth={2} vectorEffect="non-scaling-stroke" pathLength={1}
            style={{ animationDelay: `${i * 0.12}s` }} strokeLinejoin="round" strokeLinecap="round" />
        </g>
      ))}
    </svg>
  );
}

/** Full 7-day odds chart for the market pop-up: gridlines, axis, legend and a hover readout. */
export function OddsChart({ m }: { m: PMarket }) {
  const ls = useMemo(() => lines(m), [m]);
  const ref = useRef<SVGSVGElement>(null);
  const [hx, setHx] = useState<number | null>(null);
  const gid = useId().replace(/:/g, "");
  if (!ls.length) return <div className="pchart-empty">Odds history isn't available for this market yet.</div>;
  const W = 640, H = 210, L = 8, R = 44, T = 10, B = 24;
  const [t0, t1, lo0, hi0] = domain(ls, 0.04);
  const step = hi0 - lo0 > 0.5 ? 0.25 : hi0 - lo0 > 0.2 ? 0.1 : 0.05;
  const lo = Math.max(0, Math.floor(lo0 / step) * step), hi = Math.min(1, Math.ceil(hi0 / step) * step);
  const x = (t: number) => L + ((t - t0) / Math.max(1, t1 - t0)) * (W - L - R);
  const y = (p: number) => T + (1 - (p - lo) / Math.max(1e-6, hi - lo)) * (H - T - B);
  const ticks: number[] = []; for (let v = lo; v <= hi + 1e-9; v += step) ticks.push(Math.round(v * 100) / 100);
  const days: number[] = []; for (let d = Math.ceil(t0 / 86400) * 86400; d <= t1; d += 86400) days.push(d);

  // Hover: nearest point on each line to the pointer's time.
  const tAt = hx == null ? null : t0 + ((hx - L) / (W - L - R)) * (t1 - t0);
  const read = tAt == null ? null : ls.map((l) => {
    let best = l.pts[0]!;
    for (const pt of l.pts) if (Math.abs(pt[0] - tAt) < Math.abs(best[0] - tAt)) best = pt;
    return { l, pt: best };
  });
  const onMove = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    setHx(Math.max(L, Math.min(W - R, px)));
  };
  const rt = read?.[0]?.pt[0];
  const tipLeft = hx != null ? (hx / W) * 100 : 0;

  return (
    <div className="pchart">
      <div className="pchart-key">
        {ls.map((l) => (
          <span key={l.name}><i style={{ background: l.color }} />{l.name}<b className="num">{odds(l.pts[l.pts.length - 1]![1])}%</b></span>
        ))}
        <span className="pchart-range">Past 7 days</span>
      </div>
      <div className="pchart-plot">
        <svg ref={ref} viewBox={`0 0 ${W} ${H}`} onPointerMove={onMove} onPointerLeave={() => setHx(null)} role="img"
          aria-label={`Odds over the past week: ${ls.map((l) => `${l.name} now ${odds(l.pts[l.pts.length - 1]![1])}%`).join(", ")}`}>
          <defs>
            <linearGradient id={`pc${gid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor={ls[0]!.color} stopOpacity=".22" />
              <stop offset="1" stopColor={ls[0]!.color} stopOpacity="0" />
            </linearGradient>
          </defs>
          {ticks.map((v) => (
            <g key={v}>
              <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="rgba(255,255,255,.06)" />
              <text x={W - R + 8} y={y(v) + 4} className="pchart-ax">{Math.round(v * 100)}%</text>
            </g>
          ))}
          {days.map((d) => (
            <text key={d} x={x(d)} y={H - 6} textAnchor="middle" className="pchart-ax">{new Date(d * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</text>
          ))}
          {ls.length === 1 && <path className="pspark-a" d={`${path(ls[0]!.pts, x, y)}L${x(t1)},${H - B}L${x(t0)},${H - B}Z`} fill={`url(#pc${gid})`} />}
          {ls.map((l, i) => (
            <path key={l.name} className="pspark-l" d={path(l.pts, x, y)} fill="none" stroke={l.color} strokeWidth={2} pathLength={1}
              strokeLinejoin="round" strokeLinecap="round" style={{ animationDelay: `${i * 0.15}s` }} />
          ))}
          {ls.map((l) => { const e = l.pts[l.pts.length - 1]!; return <circle key={l.name} className="pchart-now" cx={x(e[0])} cy={y(e[1])} r={4} fill={l.color} stroke="#0d0d0d" strokeWidth={2} />; })}
          {hx != null && read && (
            <g>
              <line x1={x(rt!)} x2={x(rt!)} y1={T} y2={H - B} stroke="rgba(255,255,255,.35)" strokeDasharray="3 3" />
              {read.map(({ l, pt }) => <circle key={l.name} cx={x(pt[0])} cy={y(pt[1])} r={4.5} fill={l.color} stroke="#0d0d0d" strokeWidth={2} />)}
            </g>
          )}
          <rect x={L} y={T} width={W - L - R} height={H - T - B} fill="transparent" />
        </svg>
        {hx != null && read && (
          <div className="pchart-tip" style={{ left: `${tipLeft}%`, transform: `translateX(${tipLeft > 60 ? "-105%" : "8%"})` }}>
            <div className="pchart-tip-d">{new Date(rt! * 1000).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</div>
            {read.map(({ l, pt }) => <div key={l.name}><i style={{ background: l.color }} /><span className="clamp1">{l.name}</span><b className="num">{odds(pt[1])}%</b></div>)}
          </div>
        )}
      </div>
    </div>
  );
}
