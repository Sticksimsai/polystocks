import { useEffect, useMemo, useState } from "react";
import type { SubjectRow, Wire } from "./api";
import { person } from "./demo";
import { Avatar, Icon, Logo, signedUsd, useCountUp } from "./ui";

const STEPS = [
  { key: "news", label: "News", ms: 2800 },
  { key: "odds", label: "Odds", ms: 2800 },
  { key: "call", label: "Call", ms: 3400 },
  { key: "profit", label: "Profit", ms: 3000 },
  { key: "buyback", label: "Buyback", ms: 3800 },
] as const;

/**
 * The hero's animated explainer: plays the platform loop as pop-up cards,
 * using the person's real latest headline and Polymarket odds when available.
 */
export default function TradeStory({ rows, wire }: { rows: SubjectRow[]; wire: Wire | null }) {
  const people = rows.slice(0, 3);
  const [who, setWho] = useState(0);
  const [step, setStep] = useState(0);
  const [paused, setPaused] = useState(false);
  const [cycle, setCycle] = useState(0);
  const reduce = useMemo(() => matchMedia("(prefers-reduced-motion: reduce)").matches, []);

  useEffect(() => {
    if (paused || reduce) return;
    const t = setTimeout(() => {
      if (step < STEPS.length - 1) setStep(step + 1);
      else { setStep(0); setCycle((c) => c + 1); setWho((w) => (w + 1) % Math.max(1, people.length)); }
    }, STEPS[step]!.ms);
    return () => clearTimeout(t);
  }, [step, paused, reduce, people.length]);

  const cur = people[who % Math.max(1, people.length)];
  if (!cur) return <div className="story" />;
  const p = person(cur.id);
  const first = cur.name.split(" ")[0];
  const perp = p?.markets[0] ?? "BTC";
  const headline = wire?.news.find((n) => n.person.id === cur.id);
  const market = wire?.markets.find((m) => m.person.id === cur.id);
  const outcome = market?.outcomes[0];
  const shown = reduce ? STEPS.length - 1 : step;
  const k = `${cycle}-${cur.id}`;

  const pick = (i: number) => { setStep(i); };

  return (
    <div
      className={`story${paused ? " paused" : ""}`}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      aria-label={`How it works, shown with ${cur.name}`}
    >
      <div className="story-top" role="tablist" aria-label="Choose a person">
        <Logo size={22} />
        {people.map((r, i) => (
          <button key={r.id} role="tab" aria-selected={i === who} onClick={() => { setWho(i); setStep(0); setCycle((c) => c + 1); }}>${r.ticker}</button>
        ))}
        <span className="grow" />
        <span className="pill hide-xs">{paused ? "Paused" : "How it works"}</span>
      </div>

      <div className="story-stage" aria-live="polite">
        <div className={`story-caption${shown === 0 ? "" : " hide"}`} aria-hidden="true">
          <div className="eyebrow">Watch one trade, start to finish</div>
          <div className="display" style={{ fontSize: 26, marginTop: 6 }}>From headline to<br />buyback in five steps</div>
        </div>
        {STEPS.slice(0, shown + 1).map((s, i) => {
          const age = shown - i;
          if (age > 2) return null;
          const cls = `pop${age === 1 ? " old" : age === 2 ? " older" : ""}`;
          return (
            <div key={`${k}-${s.key}`} className={cls}>
              {s.key === "news" && (
                <>
                  <div className="lbl"><span className="ico-sq"><Icon name="news" size={14} /></span>News breaks · {headline?.source ?? "Newswire"} · just now</div>
                  <div style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
                    <Avatar id={cur.id} name={cur.name} size={30} />
                    <h5 className="clamp2">{headline?.title ?? `${cur.name} makes headlines`}</h5>
                  </div>
                </>
              )}
              {s.key === "odds" && <OddsPop q={market?.question ?? `Markets on ${first ?? cur.name} react`} name={outcome?.name ?? "Yes"} to={outcome?.prob ?? 0.53} live={!!market} />}
              {s.key === "call" && <CallPop first={first ?? cur.name} perp={perp} active={age === 0} />}
              {s.key === "profit" && <ProfitPop perp={perp} active={age === 0} />}
              {s.key === "buyback" && <BuybackPop ticker={cur.ticker} />}
            </div>
          );
        })}
      </div>

      <div className="stepper">
        {STEPS.map((s, i) => (
          <button key={s.key} className={i < shown ? "done" : i === shown ? "now" : ""} style={{ ["--dur" as string]: `${s.ms}ms` }} onClick={() => pick(i)} aria-label={`Step ${i + 1}: ${s.label}`} aria-current={i === shown ? "step" : undefined}>
            <div className="trk"><span key={`${k}-${i}-${i === shown}`} /></div>{s.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function OddsPop({ q, name, to, live }: { q: string; name: string; to: number; live: boolean }) {
  const from = Math.max(0.02, to - 0.12);
  const [w, setW] = useState(from);
  useEffect(() => { const t = setTimeout(() => setW(to), 350); return () => clearTimeout(t); }, [to]);
  const pctNow = Math.round(w * 100);
  return (
    <>
      <div className="lbl"><span className="ico-sq"><Icon name="chart" size={14} /></span>Polymarket odds move{live ? " · live market" : ""}</div>
      <h5 className="clamp1">{q}</h5>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 10 }}>
        <span className="muted clamp1" style={{ fontSize: 13, flex: 1 }}>{name}</span>
        <span className="num muted" style={{ fontSize: 13, textDecoration: "line-through" }}>{Math.round(from * 100)}%</span>
        <strong className="num up">{pctNow}%</strong>
      </div>
      <div className="bar" style={{ marginTop: 8 }}><span style={{ width: `${w * 100}%`, transition: "width 1.4s cubic-bezier(.2,.8,.2,1)", animation: "none" }} /></div>
    </>
  );
}

function useTyped(text: string, active: boolean, speed = 22): string {
  const [n, setN] = useState(active ? 0 : text.length);
  useEffect(() => {
    if (!active) { setN(text.length); return; }
    setN(0);
    const t = setInterval(() => setN((x) => { if (x >= text.length) { clearInterval(t); return x; } return x + 1; }), speed);
    return () => clearInterval(t);
  }, [text, active, speed]);
  return text.slice(0, n);
}

function CallPop({ first, perp, active }: { first: string; perp: string; active: boolean }) {
  const text = `Coverage is positive and the odds are rising. Going long ${perp} at 3x with 5% of ${first}'s treasury.`;
  const typed = useTyped(text, active);
  const done = typed.length === text.length;
  return (
    <>
      <div className="lbl"><span className="ico-sq"><Icon name="pulse" size={14} /></span>The trader makes a call</div>
      <h5 className={done ? undefined : "typing"} style={{ fontWeight: 500, color: "#d8d8d4" }}>{typed}</h5>
      {done && (
        <div className="ticket cycle-in">
          <div><div className="k">Order</div><div className="v up">LONG {perp}-PERP</div></div>
          <div><div className="k">Size</div><div className="v">$9,200 · 3x</div></div>
          <div><div className="k">Status</div><div className="filled"><span className="chk"><Icon name="check" size={11} /></span>Filled</div></div>
        </div>
      )}
    </>
  );
}

function ProfitPop({ perp, active }: { perp: string; active: boolean }) {
  const v = useCountUp(2410, active, 2200);
  return (
    <>
      <div className="lbl"><span className="ico-sq"><Icon name="chart" size={14} /></span>{perp}-PERP moves in the trader's favour</div>
      <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 12 }}>
        <div className="big-pnl">{signedUsd(Math.round(active ? v : 2410))}</div>
        <svg className="mini-chart" width="150" height="48" viewBox="0 0 150 48" aria-hidden="true">
          <defs><linearGradient id="pg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#4ade80" stopOpacity=".3" /><stop offset="1" stopColor="#4ade80" stopOpacity="0" /></linearGradient></defs>
          <path className="ar" d="M0 42 L20 38 L38 40 L56 30 L74 33 L92 22 L110 24 L128 12 L150 6 L150 48 L0 48 Z" fill="url(#pg)" />
          <path className="ln" pathLength={1} d="M0 42 L20 38 L38 40 L56 30 L74 33 L92 22 L110 24 L128 12 L150 6" fill="none" stroke="#4ade80" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
      <div className="muted" style={{ fontSize: 13, marginTop: 4 }}>Unrealised profit · stop-loss and size limits always on</div>
    </>
  );
}

function BuybackPop({ ticker }: { ticker: string }) {
  const [phase, setPhase] = useState(0);
  useEffect(() => {
    const a = setTimeout(() => setPhase(1), 900);
    const b = setTimeout(() => setPhase(2), 2000);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, []);
  return (
    <>
      <div className="lbl"><span className="ico-sq"><Icon name="loop" size={14} /></span>Closed at a profit · 40% locked for holders</div>
      <div style={{ position: "relative", display: "flex", alignItems: "center", gap: 12 }}>
        {phase >= 1 && <span className="burst" aria-hidden="true">{Array.from({ length: 10 }, (_, i) => <i key={i} style={{ ["--a" as string]: `${i * 36}deg` }} />)}</span>}
        <span className="ico-sq" style={{ width: 44, height: 44, borderRadius: 12, background: phase >= 1 ? "var(--up)" : "#1c1c1c", color: phase >= 1 ? "#062312" : "var(--text)", transition: "background .4s, color .4s" }}>
          <Icon name="loop" size={20} />
        </span>
        <div>
          <div style={{ fontWeight: 600, fontSize: 17 }}>{phase >= 1 ? `Bought back 4.8 SOL of $${ticker}` : "Buying back…"}</div>
          <div className="muted" style={{ fontSize: 13 }}>{phase >= 2 ? <span className="cycle-in" style={{ display: "inline-flex", gap: 6, alignItems: "center" }}><span className="flame" style={{ color: "var(--warn)" }}><Icon name="fire" size={14} /></span>Tokens burned · supply down for good</span> : "Routed privately so bots can't front-run it"}</div>
        </div>
        {phase >= 2 && <span className="pill pill-up cycle-in" style={{ marginLeft: "auto" }}>${ticker} +3.1%</span>}
      </div>
    </>
  );
}
