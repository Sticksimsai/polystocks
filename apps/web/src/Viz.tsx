import { useEffect, useId, useRef, useState, type ReactNode } from "react";

/* Small, dependency-free SVG charts for dashboards. Categorical colours come
 * from the validated dark-surface slots (dataviz palette), always in this order. */
export const SERIES = ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b", "#0aac23", "#9887ef", "#eb6263"];

/** True once the element has scrolled into view (charts animate in then). */
export function useInView<T extends Element>(): [React.RefObject<T>, boolean] {
  const ref = useRef<T>(null);
  const [on, setOn] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { setOn(true); return; }
    const io = new IntersectionObserver(([e]) => { if (e?.isIntersecting) { setOn(true); io.disconnect(); } }, { threshold: 0.2 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return [ref, on];
}

export interface Slice { label: string; value: number; color?: string; note?: string }

/** Donut with animated sweep, 2px surface gaps, hover focus and a legend that doubles as the table view. */
export function Donut({ data, fmt, center, size = 200, thick = 26 }: { data: Slice[]; fmt: (v: number) => string; center: { value: string; label: string }; size?: number; thick?: number }) {
  const [ref, on] = useInView<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const total = data.reduce((a, d) => a + d.value, 0) || 1;
  const r = (size - thick) / 2;
  const C = 2 * Math.PI * r;
  const gap = data.length > 1 ? 2 : 0;
  let acc = 0;
  const h = hover != null ? data[hover] : null;
  return (
    <div className="donut" ref={ref}>
      <div className="donut-fig" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={data.map((d) => `${d.label} ${fmt(d.value)}`).join(", ")}>
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#1c1c1c" strokeWidth={thick} />
          {data.map((d, i) => {
            const len = (d.value / total) * C;
            const seg = Math.max(0, len - gap);
            const off = acc;
            acc += len;
            return (
              <circle key={d.label} cx={size / 2} cy={size / 2} r={r} fill="none"
                stroke={d.color ?? SERIES[i % SERIES.length]} strokeWidth={hover === i ? thick + 6 : thick}
                strokeDasharray={`${on ? seg : 0} ${C}`} strokeDashoffset={-off}
                transform={`rotate(-90 ${size / 2} ${size / 2})`}
                style={{ transition: `stroke-dasharray 1.1s cubic-bezier(.22,1,.36,1) ${0.12 * i}s, stroke-width .2s`, opacity: hover != null && hover !== i ? 0.35 : 1, cursor: "pointer" }}
                onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} />
            );
          })}
        </svg>
        <div className="donut-c">
          <b className="num">{h ? `${Math.round((h.value / total) * 1000) / 10}%` : center.value}</b>
          <span>{h ? h.label : center.label}</span>
        </div>
      </div>
      <ul className="donut-k">
        {data.map((d, i) => (
          <li key={d.label} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} className={hover === i ? "on" : undefined}>
            <i style={{ background: d.color ?? SERIES[i % SERIES.length] }} />
            <span className="lbl">{d.label}{d.note && <small>{d.note}</small>}</span>
            <b className="num">{fmt(d.value)}</b>
            <span className="pc num">{Math.round((d.value / total) * 1000) / 10}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const nice = (max: number) => {
  if (max <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(max)));
  const m = max / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p;
};

/** Area/line over time with a drawn-in line, crosshair and tooltip. */
export function AreaViz({ data, fmt, color = "#d28e05", label, height = 240 }: { data: { t: number; v: number }[]; fmt: (v: number) => string; color?: string; label: string; height?: number }) {
  const [ref, on] = useInView<HTMLDivElement>();
  const [i, setI] = useState<number | null>(null);
  const gid = useId().replace(/:/g, "");
  const W = 600, H = 200;
  const max = nice(Math.max(...data.map((d) => d.v), 0));
  const x = (k: number) => (k / Math.max(1, data.length - 1)) * W;
  const y = (v: number) => H - (v / max) * H;
  const line = data.map((d, k) => `${k ? "L" : "M"}${x(k).toFixed(1)},${y(d.v).toFixed(1)}`).join("");
  const area = `${line}L${W},${H}L0,${H}Z`;
  const p = i != null ? data[i] : null;
  return (
    <div className="viz" ref={ref} style={{ height }}>
      <div className="viz-plot"
        onMouseMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); setI(Math.round(((e.clientX - r.left) / r.width) * (data.length - 1))); }}
        onMouseLeave={() => setI(null)}>
        {[1, 0.5, 0].map((g) => <div key={g} className="viz-grid" style={{ top: `${(1 - g) * 100}%` }}><span className="num">{fmt(max * g)}</span></div>)}
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={label} style={{ clipPath: on ? "inset(-10px -10px -10px -10px)" : "inset(-10px 100% -10px -10px)", transition: "clip-path 1.6s cubic-bezier(.22,1,.36,1)" }}>
          <defs><linearGradient id={gid} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={color} stopOpacity=".35" /><stop offset="1" stopColor={color} stopOpacity="0" /></linearGradient></defs>
          <path d={area} fill={`url(#${gid})`} />
          <path d={line} fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" />
        </svg>
        {p && i != null && <>
          <div className="viz-x" style={{ left: `${(i / Math.max(1, data.length - 1)) * 100}%` }} />
          <div className="viz-dot" style={{ left: `${(i / Math.max(1, data.length - 1)) * 100}%`, top: `${(1 - p.v / max) * 100}%`, background: color }} />
          <div className="viz-tip" style={{ left: `${Math.min(82, Math.max(18, (i / Math.max(1, data.length - 1)) * 100))}%` }}>
            <span>{new Date(p.t).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span><b className="num">{fmt(p.v)}</b>
          </div>
        </>}
      </div>
      <div className="viz-axis">
        {[0, Math.floor(data.length / 2), data.length - 1].map((k) => data[k] && <span key={k}>{new Date(data[k]!.t).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span>)}
      </div>
    </div>
  );
}

/** Vertical bars growing from the baseline, staggered, with a hover tooltip. */
export function Bars({ data, fmt, color = "#d28e05", label, height = 220 }: { data: { t: number; v: number }[]; fmt: (v: number) => string; color?: string; label: string; height?: number }) {
  const [ref, on] = useInView<HTMLDivElement>();
  const [i, setI] = useState<number | null>(null);
  const max = nice(Math.max(...data.map((d) => d.v), 0));
  return (
    <div className="viz" ref={ref} style={{ height }}>
      <div className="viz-plot bars" role="img" aria-label={label} onMouseLeave={() => setI(null)}>
        {[1, 0.5, 0].map((g) => <div key={g} className="viz-grid" style={{ top: `${(1 - g) * 100}%` }}><span className="num">{fmt(max * g)}</span></div>)}
        <div className="bars-row">
          {data.map((d, k) => (
            <div key={d.t} className="bar-hit" onMouseEnter={() => setI(k)}>
              <div className="bar" style={{ height: `${(d.v / max) * 100}%`, background: color, transform: on ? "scaleY(1)" : "scaleY(0)", transitionDelay: `${k * 0.035}s`, opacity: i != null && i !== k ? 0.45 : 1 }} />
              {i === k && <div className="viz-tip bar-tip"><span>{new Date(d.t).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span><b className="num">{fmt(d.v)}</b></div>}
            </div>
          ))}
        </div>
      </div>
      <div className="viz-axis">
        {[0, Math.floor(data.length / 2), data.length - 1].map((k) => data[k] && <span key={k}>{new Date(data[k]!.t).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span>)}
      </div>
    </div>
  );
}

/** Count-up number that starts when scrolled into view. */
export function Count({ value, fmt }: { value: number; fmt: (v: number) => string }) {
  const [ref, on] = useInView<HTMLSpanElement>();
  const [v, setV] = useState(0);
  useEffect(() => {
    if (!on) return;
    let raf = 0;
    const t0 = performance.now();
    const step = (n: number) => { const k = Math.min(1, (n - t0) / 1500); setV(value * (1 - Math.pow(1 - k, 3))); if (k < 1) raf = requestAnimationFrame(step); };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [on, value]);
  return <span ref={ref} className="num">{fmt(on ? v : 0)}</span>;
}

export function Panel({ title, sub, right, children, className }: { title: string; sub?: string; right?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`dpanel reveal ${className ?? ""}`}>
      <header><div><h3>{title}</h3>{sub && <p>{sub}</p>}</div>{right}</header>
      {children}
    </section>
  );
}
