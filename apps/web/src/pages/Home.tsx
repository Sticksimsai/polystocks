import { useEffect, useMemo, useRef, useState } from "react";
import { fetchFeed, fetchSubjects, type FeedEvent, type SubjectRow } from "../api";
import { candles, person, rng } from "../demo";
import Globe from "../Globe";
import {
  Avatar, DemoNote, Icon, Sparkline, WhiteButton, ago, href, pct, price, signedUsd, sol, usd, useCountUp, useCountdown, useNow, useReveal,
} from "../ui";

type Sort = "trending" | "bought" | "treasury";

const STEPS = [
  { icon: "coin", title: <>You buy <span className="serif">$ELON</span></>, body: "Every trade pays a small 1.5% fee." },
  { icon: "vault", title: <>80% funds <span className="serif">his treasury</span></>, body: "The other 20% keeps the platform running." },
  { icon: "news", title: <>It trades <span className="serif">his news</span></>, body: "Long on good headlines, short on bad, with strict risk caps." },
  { icon: "loop", title: <>Profits buy <span className="serif">$ELON back</span></>, body: "Every 20–70 seconds. Bought tokens are burned." },
];

export default function Home() {
  const [rows, setRows] = useState<SubjectRow[]>([]);
  const [feed, setFeed] = useState<FeedEvent[]>([]);
  const [demo, setDemo] = useState(true);
  const [sort, setSort] = useState<Sort>("trending");
  const [step, setStep] = useState(0);
  const now = useNow(1000);
  const [left, total] = useCountdown();
  const page = useReveal<HTMLDivElement>([rows.length]);
  const statsRef = useRef<HTMLDivElement>(null);
  const [statsIn, setStatsIn] = useState(false);

  useEffect(() => {
    let live = true;
    const load = async () => {
      const [s, f] = await Promise.all([fetchSubjects(), fetchFeed()]);
      if (!live) return;
      setRows(s.data); setFeed(f.data); setDemo(s.demo);
    };
    load();
    const t = setInterval(load, 15_000);
    return () => { live = false; clearInterval(t); };
  }, []);

  // Preview mode: keep the feed moving the way the engine would.
  useEffect(() => {
    if (!demo || !rows.length) return;
    const r = rng(String(Date.now()));
    const t = setInterval(() => {
      const s = rows[Math.floor(r() * rows.length)]!;
      if (s.halted) return;
      setFeed((f): FeedEvent[] => [{ type: "buyback" as const, subject_id: s.id, ticker: s.ticker, created_at: new Date().toISOString(), data: { kind: "drip", sol: +(0.4 + r() * 1.8).toFixed(2) } }, ...f].slice(0, 40));
    }, 3800);
    return () => clearInterval(t);
  }, [demo, rows]);

  useEffect(() => {
    const t = setInterval(() => setStep((s) => (s + 1) % STEPS.length), 1500);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    const el = statsRef.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => { if (e?.isIntersecting) { setStatsIn(true); io.disconnect(); } }, { threshold: 0.4 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const sorted = useMemo(() => {
    const by: Record<Sort, (a: SubjectRow, b: SubjectRow) => number> = {
      trending: (a, b) => Math.abs(b.dayChangePct) - Math.abs(a.dayChangePct),
      bought: (a, b) => b.boughtBack24hSol - a.boughtBack24hSol,
      treasury: (a, b) => b.equityUsd - a.equityUsd,
    };
    return [...rows].sort(by[sort]);
  }, [rows, sort]);

  const totalTreasury = rows.reduce((s, r) => s + r.equityUsd, 0);
  const totalBought = rows.reduce((s, r) => s + r.boughtBack24hSol, 0);
  const cTreasury = useCountUp(totalTreasury, statsIn);
  const cBought = useCountUp(totalBought, statsIn);
  const cTokens = useCountUp(rows.length, statsIn, 900);

  const labels = useMemo(() => rows.slice(0, 6).map((r) => `$${r.ticker}`), [rows]);
  const recent = feed.slice(0, 3);
  const elon = rows.find((r) => r.id === "elon") ?? rows[0];
  const elonCandles = useMemo(() => (elon ? candles(elon.id, 60, 3600).map((c) => c.close) : []), [elon?.id]);

  const headline = ["Trade", "the", "people"];

  return (
    <div ref={page}>
      {/* ---------------- HERO ---------------- */}
      <section className="hero wrap" aria-labelledby="h">
        <div className="eyebrow">One person · One token · One trader working for holders</div>
        <h1 id="h">
          {headline.map((w, i) => <span key={w} className="hero-word" style={{ animationDelay: `${0.1 + i * 0.09}s` }}>{w}&nbsp;</span>)}
          <span className="serif hero-word" style={{ animationDelay: ".45s" }}>moving the markets.</span>
        </h1>
        <div className="hero-globe">
          <Globe labels={labels.length ? labels : ["$ELON", "$TRUMP", "$JENSEN", "$SWIFT"]} ariaLabel="Globe of official tokens, each orbiting with its ticker" />
        </div>
        <p className="lead reveal">Every public figure gets one official token. A trader works their news around the clock, and every profit buys that token back.</p>
        <div className="hero-cta reveal d1">
          <WhiteButton to={href.section("people")}>Explore markets</WhiteButton>
          <a className="link-arrow" href={href.section("how")}>How it works <Icon name="right" size={14} /></a>
        </div>
        <div className="scroll-hint" aria-hidden="true">Scroll to explore<span /></div>
      </section>

      {/* ---------------- STATS ---------------- */}
      <section className="wrap section" aria-label="Platform totals">
        <div className="stats reveal" ref={statsRef}>
          <div className="stat"><div className="v num">{usd(cTreasury)}</div><div className="k">held in treasuries</div></div>
          <div className="stat"><div className="v num">{cBought.toFixed(1)} SOL</div><div className="k">bought back & burned today</div></div>
          <div className="stat"><div className="v num">{Math.round(cTokens)}</div><div className="k">official tokens, one per person</div></div>
        </div>
        {demo && <p className="muted" style={{ textAlign: "center", fontSize: 12, marginTop: 14 }}>Preview figures. Live numbers appear when the first token launches.</p>}
      </section>

      {/* ---------------- HOW ---------------- */}
      <section id="how" className="wrap section" aria-labelledby="how-h">
        <div className="section-head">
          <div className="eyebrow reveal">How it works</div>
          <h2 id="how-h" className="reveal d1">A simple loop. <span className="serif">Constant buybacks.</span></h2>
          <p className="reveal d2">Using Elon as the example. Every person on Polystocks works the same way.</p>
        </div>
        <div className="flow">
          <div className="flow-line" aria-hidden="true"><i /></div>
          {STEPS.map((s, i) => (
            <div key={i} className={`reveal d${i + 1}`}>
              <div className={`glass step${step === i ? " on" : ""}`} style={{ height: "100%" }}>
                <div className="ico"><Icon name={s.icon} size={20} /></div>
                <h3>{s.title}</h3>
                <p>{s.body}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ---------------- SHOWCASE ---------------- */}
      <section className="wrap section" aria-labelledby="sc-h">
        <div className="showcase">
          <div>
            <div className="eyebrow reveal"><span className="dot dot-pulse" style={{ display: "inline-block", color: "var(--accent)", marginRight: 8 }} />Live</div>
            <h2 id="sc-h" className="reveal d1">Watch every treasury <span className="serif">work in real time.</span></h2>
            <p className="reveal d2">Every trade, every buyback and the reason behind it is public. Nothing is hidden and nothing is done by hand.</p>
            <div className="reveal d3"><WhiteButton to={href.terminal(elon?.id ?? "elon")}>Open ${elon?.ticker ?? "ELON"}</WhiteButton></div>
          </div>

          <div className="stage reveal d2">
            <div className="glass main-card">
              {elon && (
                <>
                  <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                    <Avatar id={elon.id} name={elon.name} size={42} />
                    <div style={{ flex: 1 }}>
                      <div style={{ fontWeight: 600 }}>{elon.name}</div>
                      <div className="muted" style={{ fontSize: 13 }}>${elon.ticker}</div>
                    </div>
                    <div style={{ textAlign: "right" }}>
                      <div className="num" style={{ fontSize: 22, fontWeight: 500 }}>{price(person(elon.id)?.price ?? 0.04)}</div>
                      <div className={`num ${elon.dayChangePct >= 0 ? "up" : "down"}`} style={{ fontSize: 13 }}>{pct(elon.dayChangePct)} today</div>
                    </div>
                  </div>
                  <div style={{ margin: "18px -6px 8px" }}><Sparkline values={elonCandles} width={400} height={150} fill /></div>
                  <div className="eyebrow" style={{ margin: "10px 0 8px" }}>Latest activity</div>
                  <ul className="feed" style={{ margin: "0 -22px" }}>
                    {recent.map((e) => (
                      <li key={e.created_at + e.subject_id} className="toast">
                        <span className={`tag ${e.type === "buyback" ? "tag-buy" : e.type === "halt" ? "tag-halt" : "tag-long"}`}>{e.type === "buyback" ? "BUYBACK" : e.type === "halt" ? "PAUSED" : String(e.data.side).toUpperCase()}</span>
                        <span style={{ flex: 1, fontSize: 14 }}>{e.type === "buyback" ? `$${e.ticker} · ${sol(Number(e.data.sol))} burned` : `${e.ticker} trader · ${String(e.data.market ?? "")}`}</span>
                        <span className="muted num" style={{ fontSize: 12 }}>{ago(e.created_at, now)}</span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
            <div className="float white" style={{ right: -8, top: 196 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <Countdown left={left} total={total} />
                <div>
                  <div style={{ fontSize: 12, opacity: .6 }}>Next buyback</div>
                  <div style={{ fontWeight: 600 }}>in {left} seconds</div>
                </div>
              </div>
            </div>
            <div className="glass float" style={{ left: 0, top: 150, animationDelay: "-3s", background: "rgba(12,17,11,.9)" }}>
              <div className="muted" style={{ fontSize: 12 }}>Winning trade</div>
              <div style={{ fontWeight: 600 }}>Closed DOGE <span className="up">+$2,410</span></div>
              <div className="serif" style={{ color: "var(--accent)", fontSize: 15 }}>→ 4.8 SOL buyback</div>
            </div>
          </div>
        </div>
      </section>

      {/* ---------------- PEOPLE ---------------- */}
      <section id="people" className="wrap section" aria-labelledby="pp-h">
        <div className="section-head">
          <div className="eyebrow reveal">Markets</div>
          <h2 id="pp-h" className="reveal d1">Pick a person. <span className="serif">Ride their momentum.</span></h2>
          <div className="reveal d2" style={{ display: "flex", gap: 10, justifyContent: "center", alignItems: "center", flexWrap: "wrap", marginTop: 20 }}>
            <div className="seg" role="tablist" aria-label="Sort">
              {([["trending", "Trending"], ["bought", "Most bought back"], ["treasury", "Biggest treasury"]] as [Sort, string][]).map(([k, label]) => (
                <button key={k} role="tab" aria-selected={sort === k} onClick={() => setSort(k)}>{label}</button>
              ))}
            </div>
            <DemoNote demo={demo} />
          </div>
        </div>
        <div className="cards">
          {sorted.map((r, i) => {
            const p = person(r.id);
            const spark = candles(r.id, 42, 4 * 3600).map((c) => c.close);
            return (
              <div key={r.id} className={`reveal d${(i % 3) + 1}`}>
              <a href={href.terminal(r.id)} className="glass pcard">
                <div className="top">
                  <Avatar id={r.id} name={r.name} size={44} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 600 }}>{r.name}</div>
                    <div className="muted" style={{ fontSize: 13 }}>${r.ticker}</div>
                  </div>
                  {r.halted
                    ? <span className="pill pill-warn">Paused</span>
                    : <span className="pill pill-up"><span className="dot" />Trading</span>}
                </div>
                <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between" }}>
                  <span className="price num">{price(p?.price ?? spark[spark.length - 1] ?? 0)}</span>
                  <span className={`num ${r.dayChangePct >= 0 ? "up" : "down"}`}>{pct(r.dayChangePct)}</span>
                </div>
                <Sparkline values={spark} width={300} height={56} fill />
                <div className="foot">
                  <span>Treasury <strong className="num" style={{ color: "var(--text)", fontWeight: 500 }}>{usd(r.equityUsd)}</strong></span>
                  <span>Bought back <strong className="num" style={{ color: "var(--text)", fontWeight: 500 }}>{sol(r.boughtBack24hSol)}</strong></span>
                </div>
              </a>
              </div>
            );
          })}
        </div>
      </section>

      {/* ---------------- END CTA ---------------- */}
      <section className="wrap cta-end" aria-labelledby="end-h">
        <h2 id="end-h" className="reveal">Every name. One token.<br /><span className="serif">One trader working for holders.</span></h2>
        <div className="reveal d1"><WhiteButton to={href.terminal(sorted[0]?.id ?? "elon")}>Start trading</WhiteButton></div>
      </section>

      <footer className="wrap">
        <div className="footer">
          <span>© Polystocks · {usd(totalTreasury)} held in treasuries · {signedUsd(rows.reduce((s, r) => s + (person(r.id)?.pnl30 ?? 0), 0))} trader profit this month</span>
          <span>Tokens are not shares and give no claim on any person or company. Trading is risky.</span>
        </div>
      </footer>
    </div>
  );
}

function Countdown({ left, total }: { left: number; total: number }) {
  const C = 2 * Math.PI * 18;
  return (
    <svg width="44" height="44" viewBox="0 0 44 44" className="ring-countdown" aria-hidden="true">
      <circle cx="22" cy="22" r="18" fill="none" stroke="rgba(10,13,9,.12)" strokeWidth="4" />
      <circle className="p" cx="22" cy="22" r="18" fill="none" stroke="#5e9a35" strokeWidth="4" strokeLinecap="round"
        strokeDasharray={C} strokeDashoffset={C * (1 - left / total)} transform="rotate(-90 22 22)" />
    </svg>
  );
}
