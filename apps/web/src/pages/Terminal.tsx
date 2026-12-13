import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  fetchBuybacks, fetchFeed, fetchSubject, fetchTrades, type Buyback, type SubjectDetail, type Trade,
} from "../api";
import Chart from "../Chart";
import { candles as makeCandles, person, rng, swap, swaps as makeSwaps, type Swap } from "../demo";
import {
  Avatar, DemoNote, Icon, Orb, ago, compact, compactUsd, href, pct, price, signedUsd, sol, usd, useCountdown, useNow,
} from "../ui";

type Tab = "swaps" | "ai" | "buybacks";
type Range = "1H" | "4H" | "1D" | "1W";
const RANGE_STEP: Record<Range, number> = { "1H": 60, "4H": 300, "1D": 900, "1W": 3600 };

export default function Terminal({ id }: { id: string }) {
  const [subject, setSubject] = useState<SubjectDetail | null | undefined>(undefined);
  const [trades, setTrades] = useState<Trade[]>([]);
  const [buybacks, setBuybacks] = useState<Buyback[]>([]);
  const [demo, setDemo] = useState(true);
  const [tab, setTab] = useState<Tab>("swaps");
  const [range, setRange] = useState<Range>("1D");
  const [overlay, setOverlay] = useState(true);
  const [tape, setTape] = useState<(Swap & { fresh?: boolean })[]>(() => makeSwaps(id));
  const [last, setLast] = useState<number>(() => person(id)?.price ?? 0.01);
  const tick = useRef<((p: number) => void) | null>(null);
  const now = useNow(1000);
  const countdown = useCountdown();
  const p = person(id);

  useEffect(() => {
    let live = true;
    setSubject(undefined);
    Promise.all([fetchSubject(id), fetchTrades(id), fetchBuybacks(id), fetchFeed()]).then(([s, t, b]) => {
      if (!live) return;
      setSubject(s.data); setTrades(t.data); setBuybacks(b.data); setDemo(s.demo);
    });
    setTape(makeSwaps(id));
    setLast(person(id)?.price ?? 0.01);
    return () => { live = false; };
  }, [id]);

  const candles = useMemo(() => makeCandles(id, 220, RANGE_STEP[range]), [id, range]);

  // Live tape: swaps (preview data until the indexer ships) and AI buybacks on the engine's cadence.
  useEffect(() => {
    const r = rng(id + Date.now());
    const t = setInterval(() => {
      const isAi = r() < 0.22 && !p?.halted;
      const s = swap(id, r, Date.now(), isAi);
      setTape((x) => [{ ...s, fresh: true }, ...x.map((y) => ({ ...y, fresh: false }))].slice(0, 40));
      setLast(s.price);
      tick.current?.(s.price);
      if (isAi) setBuybacks((b): Buyback[] => [{ id: Date.now(), kind: "drip" as const, sol: +s.sol.toFixed(2), tokensOut: null, priceImpactBps: 12, signature: null, at: new Date().toISOString() }, ...b].slice(0, 40));
    }, 2600);
    return () => clearInterval(t);
  }, [id, p?.halted]);

  const markerTimes = useMemo(() => candles.filter((_, i) => i % 9 === 4).map((c) => c.time), [candles]);
  const onReady = useCallback((f: (p: number) => void) => { tick.current = f; }, []);

  if (subject === null) {
    return (
      <div className="wrap" style={{ padding: "80px 0", textAlign: "center" }}>
        <h1 className="display">No official token for “{id}”</h1>
        <p className="muted">Only the platform launches tokens, one per person. Search for another name.</p>
        <a className="btn" href={href.home}>Back to markets</a>
      </div>
    );
  }

  const name = subject?.name ?? p?.name ?? id;
  const ticker = subject?.ticker ?? p?.ticker ?? id.toUpperCase();
  const change = p?.change ?? 0;
  const tr = subject?.treasury;
  const halted = !!(tr?.haltedUntil && new Date(tr.haltedUntil) > new Date(now));
  const dd = tr && tr.startOfDayEquityUsd > 0 ? Math.max(0, (tr.startOfDayEquityUsd - tr.equityUsd) / tr.startOfDayEquityUsd) : 0;
  const buys = tape.filter((s) => s.side === "buy").length;
  const vol = tape.reduce((s, x) => s + x.usd, 0);
  const buyVol = tape.filter((s) => s.side === "buy").reduce((s, x) => s + x.usd, 0);
  const mcap = last * 1_000_000_000;

  return (
    <div className="wrap">
      <div className="tabs" role="tablist" aria-label="View">
        <button role="tab" aria-selected={tab === "swaps"} onClick={() => setTab("swaps")}>Token <span>Live</span></button>
        <button role="tab" aria-selected={tab === "ai"} onClick={() => setTab("ai")}>AI <span>Desk</span></button>
        <button role="tab" aria-selected={tab === "buybacks"} onClick={() => setTab("buybacks")}>Buybacks <span>& Burns</span></button>
      </div>

      <div className="term">
        <div className="term-left">
          <div className="tokenbar">
            <a href={href.home} className="btn" aria-label="Back to markets" style={{ width: 44, padding: 0 }}><Icon name="back" /></a>
            <div className="tokenchip">
              <Avatar id={id} name={name} size={40} />
              <div>
                <div style={{ fontWeight: 700, letterSpacing: ".02em" }}>{ticker} <span className="muted" style={{ fontWeight: 500 }}>/ SOL</span></div>
                <div className="mono muted" style={{ fontSize: 11 }}>{name} · Raydium LaunchLab</div>
              </div>
              <div style={{ textAlign: "right", marginLeft: 8 }}>
                <div className="mono" style={{ fontWeight: 600, fontSize: 18 }}>{price(last)}</div>
                <div className={`mono ${change >= 0 ? "up" : "down"}`} style={{ fontSize: 12 }}>{pct(change)}</div>
              </div>
            </div>
            <span className={`pill ${halted ? "pill-warn" : "pill-up"}`}><span className="dot" />{halted ? "AI paused" : "AI trading"}</span>
            <div className="grow" />
            <button type="button" className="switch" role="switch" aria-checked={overlay} onClick={() => setOverlay((v) => !v)}>
              AI overlay <span className="track" />
            </button>
          </div>

          <section className="glass" aria-label="Chart">
            <div className="chart-tools">
              <div className="seg" role="tablist" aria-label="Timeframe">
                {(["1H", "4H", "1D", "1W"] as Range[]).map((r) => <button key={r} role="tab" aria-selected={range === r} onClick={() => setRange(r)}>{r}</button>)}
              </div>
              <span className="hide-sm">Price / MCap</span><span className="hide-sm">USD / SOL</span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><span style={{ width: 8, height: 8, borderRadius: "50%", background: "#c4b5fd" }} />AI buyback</span>
              <div className="grow" />
              <span className="pill hide-sm">price feed · preview</span>
            </div>
            <Chart candles={candles} buybacks={markerTimes} showMarkers={overlay} onReady={onReady} />
          </section>

          <section className="glass" aria-label={tab === "swaps" ? "Live trades" : tab === "ai" ? "AI trades" : "Buybacks"}>
            {tab === "swaps" && <SwapTable tape={tape} ticker={ticker} now={now} />}
            {tab === "ai" && <AiTable trades={trades} now={now} demo={demo} />}
            {tab === "buybacks" && <BuybackTable buybacks={buybacks} now={now} demo={demo} />}
          </section>
        </div>

        <aside className="term-right">
          <section className="glass" style={{ overflow: "hidden" }}>
            <div style={{ position: "relative", height: 132, display: "grid", placeItems: "center", background: "radial-gradient(400px 160px at 70% 120%, rgba(232,121,249,.25), transparent 70%)" }}>
              <div style={{ position: "absolute", left: 18, top: 18 }}>
                <div className="mono" style={{ fontSize: 11, color: "var(--lilac)" }}>AI TREASURY</div>
                <div className="mono" style={{ fontSize: 26, fontWeight: 600 }}>{tr ? usd(tr.equityUsd) : "—"}</div>
                <div className="mono up" style={{ fontSize: 12 }}>{tr && tr.startOfDayEquityUsd ? `${((tr.equityUsd / tr.startOfDayEquityUsd - 1) * 100).toFixed(1)}% today` : ""}</div>
              </div>
              <div style={{ position: "absolute", right: -10, top: -8 }}><Orb size={150} /></div>
            </div>
            <div style={{ display: "flex", gap: 8, padding: "0 14px 14px" }}>
              <button className="btn" style={{ flex: 1, height: 38 }} onClick={() => setTab("ai")}><Icon name="bolt" size={15} />AI desk</button>
              <button className="btn" style={{ flex: 1, height: 38 }} onClick={() => setTab("buybacks")}><Icon name="fire" size={15} />Burns</button>
            </div>
          </section>

          <section className="glass" style={{ padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>
            <div className="kv"><span>Contract</span><span className="mono">{subject?.mint ? `${subject.mint.slice(0, 6)}…${subject.mint.slice(-6)}` : "launching soon"}</span></div>
            <div className="tiles">
              <div className="tile"><div className="k">Market cap</div><div className="v">{compactUsd(mcap)}</div></div>
              <div className="tile"><div className="k">Volume</div><div className="v">{compactUsd(vol * 40)}</div></div>
              <div className="tile"><div className="k">Burned 24h</div><div className="v">{sol(p?.bought ?? buybacks.reduce((s, b) => s + b.sol, 0))}</div></div>
            </div>
            <div className="tiles tiles-5">
              {[["5M", 0.4], ["1H", 1.9], ["4H", -0.8], ["12H", 6.1], ["24H", change]].map(([k, v]) => (
                <div key={k as string} className={`tile ${(v as number) < 0 ? "active" : ""}`}>
                  <div className="k">{k}</div>
                  <div className={`mono ${(v as number) >= 0 ? "up" : "down"}`} style={{ fontSize: 12, fontWeight: 600 }}>{(v as number) >= 0 ? "+" : ""}{(v as number).toFixed(2)}%</div>
                </div>
              ))}
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "90px minmax(0,1fr)", gap: "10px 14px", alignItems: "center", fontSize: 12 }}>
              <div><div className="muted">Txns</div><div className="mono">{tape.length}</div></div>
              <div><div className="kv mono"><span>BUYS {buys}</span><span>{tape.length - buys} SELLS</span></div><div className="bar2"><span style={{ width: `${(buys / tape.length) * 100}%` }} /></div></div>
              <div><div className="muted">Volume</div><div className="mono">{compactUsd(vol)}</div></div>
              <div><div className="kv mono"><span>BUY {compact(buyVol)}</span><span>{compact(vol - buyVol)} SELL</span></div><div className="bar2"><span style={{ width: `${(buyVol / vol) * 100}%` }} /></div></div>
            </div>
          </section>

          <TradePanel ticker={ticker} name={name} last={last} />

          <section className="glass" style={{ padding: 16 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
              <h3 className="display" style={{ margin: 0, fontSize: 16 }}>Treasury</h3>
              <span className="mono" style={{ fontSize: 12, color: "var(--lilac)" }}>next buyback {countdown}s</span>
            </div>
            <div className="tiles" style={{ marginTop: 12 }}>
              <div className="tile"><div className="k">SOL float</div><div className="v" style={{ fontSize: 13 }}>{tr ? sol(tr.floatSol) : "—"}</div></div>
              <div className="tile"><div className="k">Buyback buffer</div><div className="v" style={{ fontSize: 13 }}>{tr ? sol(tr.buybackBufferSol) : "—"}</div></div>
              <div className="tile"><div className="k">To venue</div><div className="v" style={{ fontSize: 13 }}>{tr ? sol(tr.pendingToVenueSol) : "—"}</div></div>
            </div>
            <div style={{ marginTop: 14 }}>
              <div className="kv"><span>Daily loss limit</span><span className="mono">{(dd * 100).toFixed(1)}% of 15%</span></div>
              <div className="meter" style={{ marginTop: 6 }}><span style={{ width: `${Math.min(100, (dd / 0.15) * 100)}%`, minWidth: 6 }} /></div>
            </div>
            <div style={{ marginTop: 14 }}>
              <div className="muted" style={{ fontSize: 12, marginBottom: 6 }}>Open positions</div>
              {subject?.positions.length ? subject.positions.map((x) => (
                <div key={x.market} className="kv" style={{ padding: "8px 10px", borderRadius: 10, background: "rgba(0,0,0,.3)", marginBottom: 6 }}>
                  <span><span className={`mono ${x.side === "short" ? "down" : "up"}`} style={{ fontSize: 11, fontWeight: 600 }}>{x.side.toUpperCase()}</span> <span style={{ color: "var(--text)" }}>{x.market}</span></span>
                  <span className="mono">{usd(x.notionalUsd)}</span>
                </div>
              )) : <div className="muted" style={{ fontSize: 13 }}>{halted ? "None. AI paused until 00:00 UTC." : "None right now."}</div>}
            </div>
          </section>

          <section className="glass" style={{ padding: 16 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
              <h3 className="display" style={{ margin: 0, fontSize: 16, display: "flex", gap: 8, alignItems: "center" }}><Icon name="shield" size={16} />Guardrails</h3>
              <span className="pill pill-up">enforced in code</span>
            </div>
            <ul className="checks">
              {[["Official token (platform-launched only)", "Yes"], ["Max size per trade", "10%"], ["Max leverage", "5x"], ["Daily loss stop", "15%"], ["AI can trade its own token", "Never"], ["AI holds wallet keys", "Never"], ["Bought tokens burned", "Yes"]].map(([k, v]) => (
                <li key={k}><span>{k}</span><span className="ok">{v}</span></li>
              ))}
            </ul>
          </section>
        </aside>
      </div>
      <p className="muted" style={{ fontSize: 12, margin: "0 0 40px" }}>{demo && <DemoNote demo>Demo data</DemoNote>} Chart and trade tape are a preview until the price indexer ships. Treasury, AI trades and buybacks come from the live API once this token launches.</p>
    </div>
  );
}

function SwapTable({ tape, ticker, now }: { tape: (Swap & { fresh?: boolean })[]; ticker: string; now: number }) {
  return (
    <div className="tbl-wrap tape">
      <table className="tbl" style={{ minWidth: 820 }}>
        <thead><tr>
          <th scope="col">Time</th><th scope="col">Type</th><th scope="col" className="r">Price</th><th scope="col" className="r">USD</th>
          <th scope="col" className="r">{ticker}</th><th scope="col" className="r">SOL</th><th scope="col">Maker</th><th scope="col" className="r"><span className="sr">Transaction</span></th>
        </tr></thead>
        <tbody>
          {tape.map((s) => (
            <tr key={s.id} className={s.fresh ? (s.side === "buy" ? "flash-up" : "flash-down") : undefined}>
              <td className="mono muted">{ago(s.at, now)} ago</td>
              <td>{s.ai ? <span className="tag tag-buy">AI BUY</span> : <span className={s.side === "buy" ? "up" : "down"} style={{ fontWeight: 600 }}>{s.side === "buy" ? "Buy" : "Sell"}</span>}</td>
              <td className={`r mono ${s.side === "buy" ? "up" : "down"}`}>{price(s.price)}</td>
              <td className="r mono" style={{ color: s.side === "buy" ? "var(--up)" : "var(--down)" }}>{usd(s.usd)}</td>
              <td className="r mono">{compact(s.tokens)}</td>
              <td className={`r mono ${s.side === "buy" ? "up" : "down"}`}>{s.sol.toFixed(3)}</td>
              <td className="mono muted">{s.ai ? "AI treasury" : `${s.maker.slice(0, 4)}…${s.maker.slice(-3)}`}</td>
              <td className="r"><span className="muted" aria-label="View transaction"><Icon name="ext" size={15} /></span></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function AiTable({ trades, now, demo }: { trades: Trade[]; now: number; demo: boolean }) {
  if (!trades.length) return <p className="muted" style={{ padding: 20, margin: 0 }}>No AI trades yet. The AI only trades on fresh, material news.</p>;
  return (
    <>
      <div className="glass-head"><h2>AI desk</h2><span style={{ display: "flex", gap: 8 }}><DemoNote demo={demo} /><span className="muted" style={{ fontSize: 13 }}>Every trade and the AI's reason, public</span></span></div>
      <div className="tbl-wrap">
        <table className="tbl" style={{ minWidth: 820 }}>
          <thead><tr>
            <th scope="col">Time</th><th scope="col">Side</th><th scope="col">Market</th><th scope="col" className="r">Size</th><th scope="col" className="r">PnL</th><th scope="col" style={{ width: "44%" }}>Why</th>
          </tr></thead>
          <tbody>
            {trades.map((t) => (
              <tr key={t.id}>
                <td className="mono muted">{ago(t.at, now)}</td>
                <td><span className={`tag ${t.side === "long" ? "tag-long" : t.side === "short" ? "tag-short" : "tag-close"}`}>{t.side.toUpperCase()}</span></td>
                <td className="mono">{t.market}</td>
                <td className="r mono">{usd(t.notionalUsd)} · {t.leverage}x</td>
                <td className={`r mono ${t.realisedPnlUsd == null ? "muted" : t.realisedPnlUsd >= 0 ? "up" : "down"}`}>{t.realisedPnlUsd == null ? "open" : signedUsd(t.realisedPnlUsd)}</td>
                <td style={{ whiteSpace: "normal", color: "#cfc9e3" }}>{t.reason}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function BuybackTable({ buybacks, now, demo }: { buybacks: Buyback[]; now: number; demo: boolean }) {
  const total = buybacks.reduce((s, b) => s + b.sol, 0);
  return (
    <>
      <div className="glass-head"><h2>Buybacks & burns</h2><span style={{ display: "flex", gap: 8, alignItems: "center" }}><DemoNote demo={demo} /><span className="mono" style={{ color: "var(--pink)" }}>{sol(total)} shown</span></span></div>
      <div className="tbl-wrap">
        <table className="tbl" style={{ minWidth: 620 }}>
          <thead><tr><th scope="col">Time</th><th scope="col">Kind</th><th scope="col" className="r">SOL in</th><th scope="col" className="r">Price impact</th><th scope="col">Result</th></tr></thead>
          <tbody>
            {buybacks.map((b) => (
              <tr key={b.id}>
                <td className="mono muted">{ago(b.at, now)} ago</td>
                <td><span className={`tag ${b.kind === "trade" ? "tag-long" : "tag-buy"}`}>{b.kind === "trade" ? "WIN" : "DRIP"}</span></td>
                <td className="r mono">{sol(b.sol)}</td>
                <td className="r mono muted">{b.priceImpactBps != null ? `${(b.priceImpactBps / 100).toFixed(2)}%` : "—"}</td>
                <td className="mono" style={{ color: "var(--pink)" }}>burned</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function TradePanel({ ticker, name, last }: { ticker: string; name: string; last: number }) {
  const [side, setSide] = useState<"buy" | "sell">("buy");
  const [amt, setAmt] = useState("1");
  const solUsd = 200, fee = 0.0175;
  const n = Math.max(0, parseFloat(amt) || 0);
  const buy = side === "buy";
  const receive = buy ? `${compact((n * solUsd * (1 - fee)) / last)} ${ticker}` : sol((n * last * (1 - fee)) / solUsd);
  const feeSol = buy ? n * fee : (n * last * fee) / solUsd;
  return (
    <section className="glass" style={{ padding: 16 }} aria-label={`Trade ${ticker}`}>
      <div className="seg" role="tablist" aria-label="Side" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", width: "100%" }}>
        <button role="tab" aria-selected={buy} onClick={() => { setSide("buy"); setAmt("1"); }} style={buy ? { background: "rgba(52,211,153,.2)", color: "#fff", height: 40 } : { height: 40 }}>Buy</button>
        <button role="tab" aria-selected={!buy} onClick={() => { setSide("sell"); setAmt("25000"); }} style={!buy ? { background: "rgba(248,113,113,.2)", color: "#fff", height: 40 } : { height: 40 }}>Sell</button>
      </div>
      <label htmlFor="amt" className="muted" style={{ display: "block", fontSize: 13, margin: "14px 0 8px" }}>{buy ? "You pay" : "You sell"}</label>
      <div className="field">
        <input id="amt" inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value.replace(/[^0-9.]/g, ""))} />
        <span className="mono muted">{buy ? "SOL" : ticker}</span>
      </div>
      <div className="quick" style={{ marginTop: 8 }}>
        {(buy ? ["0.5", "1", "5", "10"] : ["10000", "25000", "50000", "100000"]).map((q) => (
          <button key={q} type="button" onClick={() => setAmt(q)}>{buy ? `${q} SOL` : compact(Number(q))}</button>
        ))}
      </div>
      <div style={{ marginTop: 12 }}>
        <div className="kv"><span>You receive (est.)</span><span className="mono">{receive}</span></div>
        <div className="kv"><span>Fee</span><span className="mono">1.75%</span></div>
        <div className="kv"><span>To {name.split(" ")[0]}'s AI treasury</span><span className="mono" style={{ color: "var(--lilac)" }}>{(feeSol * 0.8).toFixed(4)} SOL</span></div>
      </div>
      <button type="button" className={`btn ${buy ? "btn-up" : "btn-down"}`} style={{ width: "100%", height: 50, marginTop: 14, fontSize: 15 }}>
        <Icon name="wallet" size={16} />Connect wallet to {buy ? "buy" : "sell"} ${ticker}
      </button>
    </section>
  );
}
