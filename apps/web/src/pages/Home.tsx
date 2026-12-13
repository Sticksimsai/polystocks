import { useEffect, useMemo, useState } from "react";
import { fetchFeed, fetchSubjects, type FeedEvent, type SubjectRow } from "../api";
import { candles, person, rng } from "../demo";
import {
  Avatar, DemoNote, FeedItem, Icon, Orb, Sparkline, compactUsd, href, pct, price, signedUsd, sol, usd, useCountdown, useNow,
} from "../ui";

type Sort = "trending" | "pnl" | "bought" | "treasury";

export default function Home() {
  const [rows, setRows] = useState<SubjectRow[]>([]);
  const [feed, setFeed] = useState<FeedEvent[]>([]);
  const [demo, setDemo] = useState(true);
  const [sort, setSort] = useState<Sort>("trending");
  const now = useNow(1000);
  const countdown = useCountdown();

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

  // In demo mode, keep the feed moving the way the engine would.
  useEffect(() => {
    if (!demo || !rows.length) return;
    const r = rng(String(Date.now()));
    const t = setInterval(() => {
      const s = rows[Math.floor(r() * rows.length)]!;
      if (s.halted) return;
      setFeed((f): FeedEvent[] => [{ type: "buyback" as const, subject_id: s.id, ticker: s.ticker, created_at: new Date().toISOString(), data: { kind: "drip", sol: +(0.4 + r() * 1.8).toFixed(2) } }, ...f].slice(0, 40));
    }, 4500);
    return () => clearInterval(t);
  }, [demo, rows]);

  const sorted = useMemo(() => {
    const pnl = (r: SubjectRow) => person(r.id)?.pnl30 ?? 0;
    const by: Record<Sort, (a: SubjectRow, b: SubjectRow) => number> = {
      trending: (a, b) => Math.abs(b.dayChangePct) - Math.abs(a.dayChangePct),
      pnl: (a, b) => pnl(b) - pnl(a),
      bought: (a, b) => b.boughtBack24hSol - a.boughtBack24hSol,
      treasury: (a, b) => b.equityUsd - a.equityUsd,
    };
    return [...rows].sort(by[sort]);
  }, [rows, sort]);

  const totals = useMemo(() => ({
    treasury: rows.reduce((s, r) => s + r.equityUsd, 0),
    bought: rows.reduce((s, r) => s + r.boughtBack24hSol, 0),
    trades: feed.filter((e) => e.type === "trade").length,
  }), [rows, feed]);

  const lastBuy = feed.find((e) => e.type === "buyback");
  const lastTrade = feed.find((e) => e.type === "trade");

  return (
    <div className="wrap">
      <section className="hero">
        <div>
          <span className="pill pill-live"><span className="dot dot-pulse" />AI treasuries live{demo ? " · demo data" : ""}</span>
          <h1>Trade the people <span className="grad">moving the markets.</span></h1>
          <p className="lead">Every name has one official token. Its AI treasury trades their news, long or short, and buys the token back every 20–70 seconds.</p>
          <div className="hero-cta">
            <a className="btn btn-glow" href={href.terminal(sorted[0]?.id ?? "elon")}><Icon name="bolt" size={16} />Open the terminal</a>
            <a className="btn" href="#how">How it works</a>
          </div>
        </div>
        <div className="hero-art">
          <Orb />
          {lastBuy && (
            <div className="glass float-card" style={{ top: 34, left: 0 }}>
              <div className="muted" style={{ fontSize: 12 }}>Buyback · {sol(Number(lastBuy.data.sol))}</div>
              <div style={{ fontWeight: 600, marginTop: 2 }}>${lastBuy.ticker} <span className="mono" style={{ color: "var(--pink)", fontSize: 12 }}>burned</span></div>
            </div>
          )}
          {lastTrade && (
            <div className="glass float-card" style={{ bottom: 40, right: 0 }}>
              <div className="muted" style={{ fontSize: 12 }}>{lastTrade.ticker} AI</div>
              <div style={{ fontWeight: 600, marginTop: 2 }}>{String(lastTrade.data.side).toUpperCase()} {String(lastTrade.data.market)}</div>
            </div>
          )}
          <div className="glass float-card" style={{ bottom: 0, left: 30, minWidth: 170 }}>
            <div className="muted" style={{ fontSize: 12 }}>Next buyback in</div>
            <div className="mono" style={{ fontWeight: 600, fontSize: 22, color: "var(--lilac)" }}>{countdown}s</div>
          </div>
        </div>
      </section>

      <section className="stats" aria-label="Platform totals">
        <div className="glass stat"><div className="k">AI treasuries</div><div className="v">{usd(totals.treasury)}</div></div>
        <div className="glass stat"><div className="k">Bought back · 24h</div><div className="v">{sol(totals.bought)}</div></div>
        <div className="glass stat"><div className="k">Official tokens</div><div className="v">{rows.length}</div></div>
        <div className="glass stat"><div className="k">Fees to AI treasuries</div><div className="v" style={{ color: "var(--lilac)" }}>80%</div></div>
      </section>

      <div className="two section">
        <section className="glass main-col" aria-labelledby="mk">
          <div className="glass-head">
            <h2 id="mk">Markets</h2>
            <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
              <DemoNote demo={demo} />
              <div className="seg" role="tablist" aria-label="Sort markets">
                {([["trending", "Trending"], ["pnl", "Top AI PnL"], ["bought", "Most bought back"], ["treasury", "Biggest treasury"]] as [Sort, string][]).map(([k, label]) => (
                  <button key={k} role="tab" aria-selected={sort === k} onClick={() => setSort(k)}>{label}</button>
                ))}
              </div>
            </div>
          </div>
          <div className="tbl-wrap">
            <table className="tbl" style={{ minWidth: 860 }}>
              <thead>
                <tr>
                  <th scope="col">Person</th>
                  <th scope="col" className="r">Price</th>
                  <th scope="col" className="r">24h</th>
                  <th scope="col">7d</th>
                  <th scope="col" className="r">AI treasury</th>
                  <th scope="col" className="r">AI PnL 30d</th>
                  <th scope="col" className="r">Bought back 24h</th>
                </tr>
              </thead>
              <tbody>
                {sorted.map((r) => {
                  const p = person(r.id);
                  const spark = candles(r.id, 42, 4 * 3600).map((c) => c.close);
                  return (
                    <tr key={r.id}>
                      <th scope="row" style={{ fontWeight: 400 }}>
                        <a className="rowlink" href={href.terminal(r.id)}>
                          <Avatar id={r.id} name={r.name} />
                          <span>
                            <span style={{ display: "block", fontWeight: 600 }}>{r.name}</span>
                            <span className="mono" style={{ fontSize: 12, color: r.halted ? "var(--warn)" : "var(--muted)" }}>${r.ticker} · {r.halted ? "AI paused" : "AI trading"}</span>
                          </span>
                        </a>
                      </th>
                      <td className="r mono">{price(p?.price ?? spark[spark.length - 1] ?? 0)}</td>
                      <td className={`r mono ${r.dayChangePct >= 0 ? "up" : "down"}`}>{pct(r.dayChangePct)}</td>
                      <td><Sparkline values={spark} /></td>
                      <td className="r mono">{usd(r.equityUsd)}</td>
                      <td className={`r mono ${(p?.pnl30 ?? 0) >= 0 ? "up" : "down"}`}>{p ? signedUsd(p.pnl30) : "—"}</td>
                      <td className="r mono">{sol(r.boughtBack24hSol)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        <aside id="feed" className="glass side-col" aria-labelledby="lf" style={{ gap: 0 }}>
          <div className="glass-head">
            <h2 id="lf">Live</h2>
            <span className="mono up" style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12 }}><span className="dot dot-pulse" />streaming</span>
          </div>
          <ul className="feed" aria-live="polite">
            {feed.slice(0, 12).map((e, i) => <FeedItem key={e.created_at + i} e={e} now={now} />)}
          </ul>
        </aside>
      </div>

      <section id="how" className="section" aria-labelledby="hw">
        <h2 id="hw" className="display" style={{ fontSize: 28, margin: "40px 0 16px" }}>How the treasury works</h2>
        <div className="steps">
          <div className="glass step"><div className="n">01 · FEES</div><h3>80% to the AI</h3><p>Every trade pays a fee. 80% funds that person's AI treasury; 20% runs the platform.</p></div>
          <div className="glass step"><div className="n">02 · AI TRADES</div><h3>Long or short</h3><p>The AI reads their headlines and prediction-market odds, then trades on Hyperliquid.</p></div>
          <div className="glass step"><div className="n">03 · BUYBACKS</div><h3>Every 20–70s</h3><p>40% of every win buys the token instantly, plus a constant drip. Bought tokens are burned.</p></div>
          <div className="glass step"><div className="n">04 · GUARDRAILS</div><h3>Risk-capped</h3><p>Max 10% per trade, 5x leverage, 15% daily loss stop. Every trade is public.</p></div>
        </div>
      </section>

      <footer style={{ borderTop: "1px solid var(--line)", margin: "48px 0 0", padding: "24px 0 40px", display: "flex", gap: 16, flexWrap: "wrap", justifyContent: "space-between" }} className="muted">
        <span>© Polystocks · {compactUsd(totals.treasury)} under AI management</span>
        <span style={{ fontSize: 12 }}>Tokens are not shares and carry no claim on any person or company. Trading is risky.</span>
      </footer>
    </div>
  );
}
