import { useEffect, useState } from "react";
import { FUND_DEFAULT, fetchFund, type Fund } from "./api";
import { useInView } from "./Viz";

type Mech = Fund["mechanics"];
const usd = (n: number, d = 2) => "$" + n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });

/** Fund mechanics from the engine's own API, so the docs can't drift from what's running. Falls back to the published defaults. */
let cache: Promise<Fund | null> | null = null;
export function useMechanics(): { m: Mech; live: boolean; at: Date | null } {
  const [s, set] = useState<{ m: Mech; live: boolean; at: Date | null }>({ m: FUND_DEFAULT, live: false, at: null });
  useEffect(() => {
    cache ??= fetchFund("elon");
    let alive = true;
    cache.then((f) => { if (alive && f?.mechanics) set({ m: f.mechanics, live: true, at: new Date() }); });
    return () => { alive = false; };
  }, []);
  return s;
}

/* ---------------- Animated fee flow ---------------- */

export function FeeFlow() {
  const { m } = useMechanics();
  const [ref, on] = useInView<HTMLDivElement>();
  const trade = 100;
  const fee = (trade * m.feeTotalBps) / 10000;
  const ray = (trade * m.feeRaydiumBps) / 10000;
  const ours = (trade * m.feeOursBps) / 10000;
  const t = (ours * m.split.treasuryBps) / 10000, l = (ours * m.split.liquidityBps) / 10000, p = (ours * m.split.platformBps) / 10000;
  const node = (x: number, y: number, w: number, title: string, val: string, cls = "", d = 0) => (
    <g className={`ff-node ${cls}`} style={{ transitionDelay: `${d}s` }} transform={`translate(${x} ${y})`}>
      <rect width={w} height="58" rx="12" />
      <text x="14" y="23" className="ff-t">{title}</text>
      <text x="14" y="44" className="ff-v">{val}</text>
    </g>
  );
  const wire = (d: string, delay: number, cls = "") => <path className={`ff-wire ${cls}`} d={d} style={{ animationDelay: `${delay}s` }} />;
  return (
    <figure className={`ff${on ? " on" : ""}`} ref={ref}>
      <svg viewBox="0 0 760 330" role="img" aria-label={`A $100 trade pays ${fee}% in fees: ${usd(ray)} to Raydium and ${usd(ours)} to Popstocks, split ${usd(t)} treasury, ${usd(l)} pool, ${usd(p)} platform.`}>
        {wire("M150 165 C 200 165, 200 70, 250 70", 0)}
        {wire("M150 165 C 200 165, 200 230, 250 230", 0.2)}
        {wire("M410 230 C 470 230, 470 70, 540 70", 0.4, "t")}
        {wire("M410 230 C 470 230, 470 165, 540 165", 0.6, "l")}
        {wire("M410 230 C 470 230, 470 262, 540 262", 0.8, "p")}
        {node(10, 136, 140, "Your trade", usd(trade, 0), "", 0)}
        {node(250, 41, 160, "Raydium LP fee", `${usd(ray)} · ${m.feeRaydiumBps / 100}%`, "muted", 0.15)}
        {node(250, 201, 160, "Creator fee (SOL)", `${usd(ours)} · ${m.feeOursBps / 100}%`, "", 0.3)}
        {node(540, 41, 210, "Treasury", `${usd(t)} · ${m.split.treasuryBps / 100}%`, "t", 0.45)}
        {node(540, 136, 210, "Pool liquidity, locked", `${usd(l)} · ${m.split.liquidityBps / 100}%`, "l", 0.6)}
        {node(540, 233, 210, "Platform", `${usd(p)} · ${m.split.platformBps / 100}%`, "p", 0.75)}
      </svg>
      <figcaption>A $100 buy or sell. The {m.feeTotalBps / 100}% fee is taken by the pool itself, so it applies on every route, including Jupiter and bots.</figcaption>
    </figure>
  );
}

/* ---------------- The loop ---------------- */

const LOOP = ["Trade", "Fee in SOL", "Treasury", "AI trades news", "Profit locked", "Buy back", "Burn"];
export function Loop() {
  const [i, setI] = useState(0);
  const [ref, on] = useInView<HTMLDivElement>();
  useEffect(() => {
    if (!on || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(() => setI((x) => (x + 1) % LOOP.length), 1100);
    return () => clearInterval(t);
  }, [on]);
  const R = 120, c = 160;
  return (
    <figure className="dloop" ref={ref}>
      <svg viewBox="0 0 320 320" role="img" aria-label={`The loop: ${LOOP.join(", then ")}, then back to trading.`}>
        <circle cx={c} cy={c} r={R} className="dloop-ring" />
        <circle cx={c} cy={c} r={R} className="dloop-run" pathLength={LOOP.length} strokeDasharray={`1 ${LOOP.length}`} strokeDashoffset={-i + 0.5}
          transform={`rotate(-90 ${c} ${c})`} />
        {LOOP.map((l, k) => {
          const a = (k / LOOP.length) * Math.PI * 2 - Math.PI / 2;
          const x = c + Math.cos(a) * R, y = c + Math.sin(a) * R;
          return (
            <g key={l} className={`dloop-n${k === i ? " on" : ""}`}>
              <circle cx={x} cy={y} r="9" />
              <text x={x + (Math.cos(a) >= 0 ? 16 : -16)} y={y + 4} textAnchor={Math.abs(Math.cos(a)) < 0.2 ? "middle" : Math.cos(a) > 0 ? "start" : "end"} dy={Math.abs(Math.cos(a)) < 0.2 ? (Math.sin(a) < 0 ? -16 : 22) : 0}>{l}</text>
            </g>
          );
        })}
        <text x={c} y={c - 4} textAnchor="middle" className="dloop-c">{LOOP[i]}</text>
        <text x={c} y={c + 18} textAnchor="middle" className="dloop-s">step {i + 1} of {LOOP.length}</text>
      </svg>
    </figure>
  );
}

/* ---------------- Calculators ---------------- */

function Field({ label, value, onChange, min, max, step, fmt }: { label: string; value: number; onChange: (v: number) => void; min: number; max: number; step: number; fmt: (v: number) => string }) {
  return (
    <label className="calc-f">
      <span>{label}<b className="num">{fmt(value)}</b></span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} style={{ ["--p" as string]: `${((value - min) / (max - min)) * 100}%` }} />
    </label>
  );
}

export function FeeCalc() {
  const { m } = useMechanics();
  const [amt, setAmt] = useState(200);
  const fee = (amt * m.feeTotalBps) / 10000;
  const ours = (amt * m.feeOursBps) / 10000;
  const rows: [string, number, string][] = [
    ["Treasury", (ours * m.split.treasuryBps) / 10000, "#338ced"],
    ["Pool liquidity (locked)", (ours * m.split.liquidityBps) / 10000, "#e76624"],
    ["Platform", (ours * m.split.platformBps) / 10000, "#00a888"],
    ["Raydium LP", (amt * m.feeRaydiumBps) / 10000, "#d28e05"],
  ];
  return (
    <div className="calc">
      <div className="calc-h"><b>Fee calculator</b><span className="muted sm">Drag to change the trade size</span></div>
      <Field label="Trade size" value={amt} onChange={setAmt} min={10} max={5000} step={10} fmt={(v) => usd(v, 0)} />
      <div className="calc-bar" role="img" aria-label="Fee split">
        {rows.map(([l, v, c]) => <i key={l} style={{ flex: v, background: c }} title={`${l}: ${usd(v)}`} />)}
      </div>
      <ul className="calc-rows">
        {rows.map(([l, v, c]) => <li key={l}><i style={{ background: c }} /><span>{l}</span><b className="num">{usd(v)}</b></li>)}
        <li className="tot"><span>Total fee ({m.feeTotalBps / 100}%)</span><b className="num">{usd(fee)}</b></li>
      </ul>
    </div>
  );
}

export function FloorCalc() {
  const { m } = useMechanics();
  const [treasury, setT] = useState(50_000);
  const [burned, setB] = useState(3);
  const [price, setP] = useState(0.00006);
  const left = 1_000_000_000 * (1 - burned / 100);
  const backing = treasury / left;
  const disc = Math.max(0, (1 - price / backing) * 100);
  const full = m.floor.fullDiscountBps / 100;
  const mult = price >= backing ? 1 : 1 + Math.min(disc, full) / full * (m.floor.maxMultiplier - 1);
  const angle = -90 + ((mult - 1) / (m.floor.maxMultiplier - 1)) * 180;
  const sci = (v: number) => (v < 0.001 ? `$${v.toFixed(7)}` : `$${v.toFixed(5)}`);
  return (
    <div className="calc">
      <div className="calc-h"><b>Backing floor calculator</b><span className="muted sm">See how the drip speeds up below backing</span></div>
      <div className="calc-2">
        <div>
          <Field label="Treasury equity" value={treasury} onChange={setT} min={1000} max={500000} step={1000} fmt={(v) => usd(v, 0)} />
          <Field label="Supply burned" value={burned} onChange={setB} min={0} max={50} step={0.5} fmt={(v) => `${v}%`} />
          <Field label="Market price" value={price} onChange={setP} min={0.00001} max={0.0002} step={0.000001} fmt={sci} />
        </div>
        <div className="gauge">
          <svg viewBox="0 0 200 120" role="img" aria-label={`Drip multiplier ${mult.toFixed(2)} times`}>
            <path d="M20 100 A80 80 0 0 1 180 100" className="g-track" />
            <path d="M20 100 A80 80 0 0 1 180 100" className="g-fill" pathLength={1} strokeDasharray="1" strokeDashoffset={1 - (mult - 1) / (m.floor.maxMultiplier - 1)} />
            <line x1="100" y1="100" x2="100" y2="34" className="g-needle" style={{ transform: `rotate(${angle}deg)` }} />
            <circle cx="100" cy="100" r="6" fill="#f4f4f2" />
          </svg>
          <b className="num">{mult.toFixed(2)}×</b><span>drip buyback speed</span>
        </div>
      </div>
      <ul className="calc-rows">
        <li><span>Backing per token = equity ÷ tokens left</span><b className="num">{sci(backing)}</b></li>
        <li><span>Price vs backing</span><b className={`num ${price >= backing ? "up" : "down"}`}>{price >= backing ? "+" : "−"}{Math.abs((price / backing - 1) * 100).toFixed(1)}%</b></li>
        <li><span>Where locked profits go</span><b>{price < backing ? "100% buy back and burn" : `${100 - m.profitLiquidityBps / 100}% buy back · ${m.profitLiquidityBps / 100}% to pool`}</b></li>
      </ul>
    </div>
  );
}

export function ImpactCalc() {
  const { m } = useMechanics();
  const [pool, setPool] = useState(500);
  const [buy, setBuy] = useState(100);
  const f = m.feeTotalBps / 10000;
  // Constant product: price moves by ((x + dx(1-f)) / x)^2 − 1 for the marginal price after the trade.
  const dx = buy * (1 - f);
  const after = Math.pow((pool + dx) / pool, 2) - 1;
  const avg = dx / pool;
  const pts = Array.from({ length: 40 }, (_, i) => { const b = (i / 39) * 1000; const d = b * (1 - f); return [b, (Math.pow((pool + d) / pool, 2) - 1) * 100] as const; });
  const maxY = Math.max(...pts.map((p) => p[1]));
  const path = pts.map(([b, y], i) => `${i ? "L" : "M"}${(b / 1000) * 300},${110 - (y / maxY) * 100}`).join("");
  return (
    <div className="calc">
      <div className="calc-h"><b>Price impact on a constant-product pool</b><span className="muted sm">Why a deeper pool means calmer prices</span></div>
      <div className="calc-2">
        <div>
          <Field label="SOL side of the pool (USD)" value={pool} onChange={setPool} min={500} max={100000} step={500} fmt={(v) => usd(v, 0)} />
          <Field label="Your buy (USD)" value={buy} onChange={setBuy} min={10} max={1000} step={10} fmt={(v) => usd(v, 0)} />
        </div>
        <svg className="imp" viewBox="0 0 300 120" role="img" aria-label={`A ${usd(buy, 0)} buy into a ${usd(pool, 0)} pool moves the price about ${(after * 100).toFixed(1)}%`}>
          <path d={path} className="imp-l" />
          <circle cx={(buy / 1000) * 300} cy={110 - ((after * 100) / maxY) * 100} r="5" className="imp-d" />
          <text x="4" y="12" className="imp-t">price move</text>
          <text x="296" y="118" textAnchor="end" className="imp-t">buy size → $1,000</text>
        </svg>
      </div>
      <ul className="calc-rows">
        <li><span>Price after your buy</span><b className="num up">+{(after * 100).toFixed(1)}%</b></li>
        <li><span>Average price you pay vs before</span><b className="num">+{(avg * 100).toFixed(1)}%</b></li>
      </ul>
    </div>
  );
}

/* ---------------- Live config ---------------- */

export function LiveConfig() {
  const { m, live, at } = useMechanics();
  const rows: [string, string, string][] = [
    ["Fee per trade", `${m.feeTotalBps / 100}%`, "feeTotalBps"],
    ["Raydium LP share", `${m.feeRaydiumBps / 100}%`, "feeRaydiumBps"],
    ["Creator fee (ours, in SOL)", `${m.feeOursBps / 100}%`, "feeOursBps"],
    ["→ Treasury", `${m.split.treasuryBps / 100}%`, "split.treasuryBps"],
    ["→ Pool liquidity", `${m.split.liquidityBps / 100}%`, "split.liquidityBps"],
    ["→ Platform", `${m.split.platformBps / 100}%`, "split.platformBps"],
    ["Profit locked for buybacks", `${m.profitLockBps / 100}%`, "profitLockBps"],
    ["…of which to pool (above floor)", `${m.profitLiquidityBps / 100}%`, "profitLiquidityBps"],
    ["Max drip multiplier", `${m.floor.maxMultiplier}×`, "floor.maxMultiplier"],
    ["Full speed at", `${m.floor.fullDiscountBps / 100}% under backing`, "floor.fullDiscountBps"],
    ["Drip interval", `${m.drip.minSec}–${m.drip.maxSec}s`, "drip"],
    ["LP locked", m.lpLocked ? "Yes, forever" : "No", "lpLocked"],
  ];
  return (
    <div className="lcfg">
      <div className="lcfg-h">
        <span className={`lcfg-s${live ? " on" : ""}`}><i />{live ? "Live from the engine" : "Published defaults"}</span>
        <span className="muted sm">{live && at ? `Fetched ${at.toLocaleTimeString("en-GB")} from GET /v1/fund/elon` : "The engine's API couldn't be reached; showing the documented values."}</span>
      </div>
      <div className="dtbl"><table><thead><tr><th>Setting</th><th>Value</th><th>Key</th></tr></thead>
        <tbody>{rows.map(([a, b, c]) => <tr key={c}><td>{a}</td><td><b className="num">{b}</b></td><td><code className="ic">{c}</code></td></tr>)}</tbody>
      </table></div>
    </div>
  );
}
