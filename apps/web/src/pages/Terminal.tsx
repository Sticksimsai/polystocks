import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { fetchBuybacks, fetchSubject, fetchTrades, type Buyback, type SubjectDetail, type Trade } from "../api";
import Chart from "../Chart";
import { candles as makeCandles, person, rng, swap, swaps as makeSwaps, type Swap } from "../demo";
import { useSignals } from "../hooks";
import {
  Avatar, DemoNote, Icon, ago, compact, compactUsd, href, pct, price, signedUsd, sol, usd, useCountdown, useNow,
} from "../ui";

type Tab = "news" | "odds" | "posts" | "tape" | "trades" | "buybacks";
type Range = "1H" | "4H" | "1D" | "1W";
const RANGE_STEP: Record<Range, number> = { "1H": 60, "4H": 300, "1D": 900, "1W": 3600 };

export default function Terminal({ id }: { id: string }) {
  const [subject, setSubject] = useState<SubjectDetail | null | undefined>(undefined);
  const [trades, setTrades] = useState<Trade[]>([]);
  const [buybacks, setBuybacks] = useState<Buyback[]>([]);
  const [demo, setDemo] = useState(true);
  const [tab, setTab] = useState<Tab>("news");
  const [range, setRange] = useState<Range>("1D");
  const [overlay, setOverlay] = useState(true);
  const [tape, setTape] = useState<(Swap & { fresh?: boolean })[]>(() => makeSwaps(id));
  const [last, setLast] = useState<number>(() => person(id)?.price ?? 0.01);
  const tick = useRef<((p: number) => void) | null>(null);
  const sig = useSignals(id);
  const now = useNow(1000);
  const [countdown] = useCountdown();
  const p = person(id);

  useEffect(() => {
    let live = true;
    Promise.all([fetchSubject(id), fetchTrades(id), fetchBuybacks(id)]).then(([s, t, b]) => {
      if (!live) return;
      setSubject(s.data); setTrades(t.data); setBuybacks(b.data); setDemo(s.demo);
    });
    return () => { live = false; };
  }, [id]);

  const candles = useMemo(() => makeCandles(id, 220, RANGE_STEP[range]), [id, range]);

  // Preview tape until the price indexer ships.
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

  if (subject === null && !sig.data && !sig.loading) {
    return (
      <div className="page" style={{ padding: "100px 0", textAlign: "center" }}>
        <h1 className="display" style={{ fontSize: 44 }}>No official token for “{id}”</h1>
        <p className="muted">Only the platform launches tokens, one per person.</p>
        <a className="btn" href={href.home}>Back to markets</a>
      </div>
    );
  }

  const name = subject?.name ?? sig.data?.person.name ?? p?.name ?? id;
  const ticker = subject?.ticker ?? sig.data?.person.ticker ?? p?.ticker ?? id.toUpperCase();
  const change = p?.change ?? 0;
  const tr = subject?.treasury;
  const halted = !!(tr?.haltedUntil && new Date(tr.haltedUntil) > new Date(now));
  const dd = tr && tr.startOfDayEquityUsd > 0 ? Math.max(0, (tr.startOfDayEquityUsd - tr.equityUsd) / tr.startOfDayEquityUsd) : 0;
  const s = sig.data;
  const prices = Object.entries(s?.prices ?? {});

  const tabs: [Tab, string, number | null][] = [
    ["news", "News", s?.news.length ?? null],
    ["odds", "Polymarket", s?.markets.length ?? null],
    ["posts", "Posts on X", s?.xEnabled ? s.posts.length : null],
    ["tape", "Live trades", null],
    ["trades", "Treasury trades", trades.length],
    ["buybacks", "Buybacks", null],
  ];

  return (
    <div className="page">
      <div className="p-head">
        <a href={href.home} className="iconbtn" aria-label="Back to markets" style={{ border: "1px solid var(--line-2)" }}><Icon name="back" /></a>
        <Avatar id={id} name={name} size={52} />
        <div>
          <h1>{name}</h1>
          <div className="muted" style={{ fontSize: 14 }}>${ticker} · official token · {halted ? <span style={{ color: "var(--warn)" }}>trader paused</span> : <span className="up">trader active</span>}</div>
        </div>
        <span className="grow" />
        <div style={{ textAlign: "right" }}>
          <div className="num display" style={{ fontSize: 40, lineHeight: 1 }}>{price(last)}</div>
          <div className={`num ${change >= 0 ? "up" : "down"}`} style={{ marginTop: 6 }}>{pct(change)} today</div>
        </div>
      </div>

      <div className="term">
        <div className="term-left">
          <section className="card" aria-label="Chart">
            <div className="chart-tools">
              <div className="seg" role="tablist" aria-label="Timeframe">
                {(["1H", "4H", "1D", "1W"] as Range[]).map((r) => <button key={r} role="tab" aria-selected={range === r} onClick={() => setRange(r)}>{r}</button>)}
              </div>
              {prices.map(([c, v]) => <span key={c} className="pill hide-sm">{c} <strong className="num" style={{ color: "var(--text)" }}>{v < 1 ? v.toFixed(4) : v.toLocaleString("en-US", { maximumFractionDigits: 2 })}</strong></span>)}
              <span className="grow" />
              <span className="pill hide-sm">Preview chart</span>
              <button type="button" className="switch" role="switch" aria-checked={overlay} onClick={() => setOverlay((v) => !v)}>Buybacks <span className="track" /></button>
            </div>
            <Chart candles={candles} buybacks={markerTimes} showMarkers={overlay} onReady={onReady} />
          </section>

          <section className="card">
            <div className="tabs" role="tablist" aria-label="Live information">
              {tabs.map(([k, label, n]) => (
                <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{label}{n != null && <span className="count num">{n}</span>}</button>
              ))}
            </div>
            {tab === "news" && <NewsList s={s} loading={sig.loading} now={now} />}
            {tab === "odds" && <OddsList s={s} loading={sig.loading} />}
            {tab === "posts" && <PostsList s={s} loading={sig.loading} now={now} />}
            {tab === "tape" && <SwapTable tape={tape} ticker={ticker} now={now} />}
            {tab === "trades" && <TradesTable trades={trades} now={now} demo={demo} />}
            {tab === "buybacks" && <BuybackTable buybacks={buybacks} now={now} demo={demo} />}
          </section>
        </div>

        <aside className="term-right">
          <TradePanel ticker={ticker} name={name} last={last} />

          <section className="card" style={{ padding: 18 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
              <h3 style={{ margin: 0, fontSize: 16 }}>{name.split(" ")[0]}'s treasury</h3>
              {demo && <DemoNote demo>Preview</DemoNote>}
            </div>
            <div className="num display" style={{ fontSize: 34, marginTop: 8 }}>{tr ? usd(tr.equityUsd) : "—"}</div>
            <div className="muted" style={{ fontSize: 13 }}>Next buyback in <strong className="num" style={{ color: "var(--text)" }}>{countdown}s</strong></div>
            <div className="tiles" style={{ marginTop: 14 }}>
              <div className="tile"><div className="k">Trading</div><div className="v">{tr ? compactUsd(tr.equityUsd - (tr.floatSol + tr.buybackBufferSol) * 200) : "—"}</div></div>
              <div className="tile"><div className="k">Ready to buy</div><div className="v">{tr ? sol(tr.floatSol) : "—"}</div></div>
              <div className="tile"><div className="k">Queued</div><div className="v">{tr ? sol(tr.buybackBufferSol) : "—"}</div></div>
            </div>
            <div style={{ marginTop: 16 }}>
              <div className="kv"><span>Today's loss limit used</span><span className="num">{(dd * 100).toFixed(1)}% of 15%</span></div>
              <div className="meter" style={{ marginTop: 6 }}><span style={{ width: `${Math.min(100, (dd / 0.15) * 100)}%`, minWidth: 4 }} /></div>
            </div>
            <div style={{ marginTop: 16 }}>
              <div className="muted" style={{ fontSize: 13, marginBottom: 6 }}>Open positions</div>
              {subject?.positions.length ? subject.positions.map((x) => (
                <div key={x.market} className="kv" style={{ padding: "9px 12px", borderRadius: 10, background: "var(--surface)", border: "1px solid var(--line)", marginBottom: 6 }}>
                  <span><span className={`tag ${x.side === "short" ? "tag-short" : "tag-long"}`} style={{ minWidth: 0 }}>{x.side.toUpperCase()}</span> <span style={{ color: "var(--text)", marginLeft: 6 }}>{x.market}</span></span>
                  <span className="num">{usd(x.notionalUsd)}</span>
                </div>
              )) : <div className="muted" style={{ fontSize: 14 }}>{halted ? "None. Paused until midnight UTC." : "None right now."}</div>}
            </div>
          </section>

          <section className="card" style={{ padding: 18 }}>
            <h3 style={{ margin: "0 0 6px", fontSize: 16, display: "flex", gap: 8, alignItems: "center" }}><Icon name="shield" size={16} />Rules the trader can't break</h3>
            <ul className="checks">
              {[["Only official token for this person", "Yes"], ["Biggest single trade", "10%"], ["Max leverage", "5x"], ["Stops for the day after losing", "15%"], ["Trades its own token", "Never"], ["Bought tokens burned", "Yes"]].map(([k, v]) => (
                <li key={k}><span>{k}</span><span className="ok">{v}</span></li>
              ))}
            </ul>
          </section>
        </aside>
      </div>
    </div>
  );
}

/* ---------------- live signal tabs ---------------- */

type S = ReturnType<typeof useSignals>["data"];

function Loading() {
  return <div style={{ padding: 18, display: "grid", gap: 14 }}>{[90, 75, 85, 60, 80].map((w, i) => <div key={i} className="skel" style={{ height: 14, width: `${w}%` }} />)}</div>;
}

function NewsList({ s, loading, now }: { s: S; loading: boolean; now: number }) {
  if (!s) return loading ? <Loading /> : <div className="empty">News is reconnecting.</div>;
  if (!s.news.length) return <div className="empty">No headlines in the last two days.</div>;
  return (
    <ul className="list">
      {s.news.map((n, i) => (
        <li key={i}>
          <a href={n.url} target="_blank" rel="noreferrer" style={{ display: "flex", gap: 14, alignItems: "baseline" }}>
            <span className="muted num" style={{ fontSize: 12, width: 64, flex: "none" }}>{ago(n.publishedAt, now)}</span>
            <span style={{ flex: 1 }}><span className={`cp ${n.call ?? "watch"}`} style={{ marginRight: 8 }}>{n.call === "call" ? "CALL ▲" : n.call === "put" ? "PUT ▼" : "WATCH"}</span><span className="hl" style={{ fontWeight: 500 }}>{n.title}</span><span className="muted" style={{ fontSize: 13 }}> · {n.source}</span></span>
            <Icon name="ext" size={14} />
          </a>
        </li>
      ))}
    </ul>
  );
}

function OddsList({ s, loading }: { s: S; loading: boolean }) {
  if (!s) return loading ? <Loading /> : <div className="empty">Odds are reconnecting.</div>;
  if (!s.markets.length) return <div className="empty">No open Polymarket markets about {s.person.name} right now.</div>;
  return (
    <ul className="list">
      {s.markets.map((m, i) => (
        <li key={i}>
          <a href={m.url} target="_blank" rel="noreferrer" style={{ display: "block" }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
              <span className="hl" style={{ fontWeight: 500 }}>{m.question}</span>
              <span className="muted num" style={{ fontSize: 12, whiteSpace: "nowrap" }}>{compactUsd(m.volumeUsd)} vol</span>
            </div>
            <div className="odds">
              {m.outcomes.slice(0, 4).map((o) => (
                <div key={o.name} className="o">
                  <span className="clamp1 muted">{o.name}</span><strong className="num" style={{ textAlign: "right" }}>{(o.prob * 100).toFixed(o.prob < 0.1 ? 1 : 0)}%</strong>
                  <div className="bar"><span style={{ width: `${o.prob * 100}%` }} /></div>
                </div>
              ))}
            </div>
          </a>
        </li>
      ))}
    </ul>
  );
}

function PostsList({ s, loading, now }: { s: S; loading: boolean; now: number }) {
  if (!s) return loading ? <Loading /> : <div className="empty">Posts are reconnecting.</div>;
  if (!s.xEnabled) {
    return (
      <div className="empty">
        <Icon name="xlogo" size={26} />
        <div style={{ marginTop: 10 }}>Live posts from {s.person.xHandle ? <a className="up" href={`https://x.com/${s.person.xHandle}`} target="_blank" rel="noreferrer">@{s.person.xHandle}</a> : "X"} appear here once the X feed is connected.</div>
      </div>
    );
  }
  if (!s.posts.length) return <div className="empty">No posts in the last week.</div>;
  return (
    <ul className="list">
      {s.posts.map((t) => (
        <li key={t.id}>
          <a href={t.url} target="_blank" rel="noreferrer" style={{ display: "block" }}>
            <div className="muted" style={{ fontSize: 13 }}><strong style={{ color: "var(--text)" }}>{t.author}</strong> @{t.handle} · {ago(t.createdAt, now)}</div>
            <div style={{ marginTop: 6, whiteSpace: "pre-wrap" }}>{t.text}</div>
            <div className="muted num" style={{ fontSize: 12, marginTop: 6 }}>{t.likes.toLocaleString()} likes · {t.reposts.toLocaleString()} reposts</div>
          </a>
        </li>
      ))}
    </ul>
  );
}

/* ---------------- tables ---------------- */

function SwapTable({ tape, ticker, now }: { tape: (Swap & { fresh?: boolean })[]; ticker: string; now: number }) {
  return (
    <div className="tbl-wrap tape">
      <table className="tbl" style={{ minWidth: 760 }}>
        <thead><tr>
          <th scope="col">Time</th><th scope="col">Type</th><th scope="col" className="r">Price</th><th scope="col" className="r">USD</th>
          <th scope="col" className="r">{ticker}</th><th scope="col" className="r">SOL</th><th scope="col">Maker</th>
        </tr></thead>
        <tbody>
          {tape.map((x) => (
            <tr key={x.id} className={x.fresh ? (x.side === "buy" ? "flash-up" : "flash-down") : undefined}>
              <td className="muted">{ago(x.at, now)}</td>
              <td>{x.ai ? <span className="tag tag-buy">BUYBACK</span> : <span className={x.side === "buy" ? "up" : "down"} style={{ fontWeight: 600 }}>{x.side === "buy" ? "Buy" : "Sell"}</span>}</td>
              <td className={`r ${x.side === "buy" ? "up" : "down"}`}>{price(x.price)}</td>
              <td className="r">{usd(x.usd)}</td>
              <td className="r">{compact(x.tokens)}</td>
              <td className={`r ${x.side === "buy" ? "up" : "down"}`}>{x.sol.toFixed(3)}</td>
              <td className="muted">{x.ai ? "Treasury" : `${x.maker.slice(0, 4)}…${x.maker.slice(-3)}`}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TradesTable({ trades, now, demo }: { trades: Trade[]; now: number; demo: boolean }) {
  if (!trades.length) return <div className="empty">No trades yet. The trader only acts on fresh, important news.</div>;
  return (
    <>
      {demo && <div style={{ padding: "12px 18px 0" }}><DemoNote demo>Preview until launch</DemoNote></div>}
      <div className="tbl-wrap">
        <table className="tbl" style={{ minWidth: 760 }}>
          <thead><tr><th scope="col">Time</th><th scope="col">Side</th><th scope="col">Market</th><th scope="col" className="r">Size</th><th scope="col" className="r">Result</th><th scope="col" style={{ width: "42%" }}>Why</th></tr></thead>
          <tbody>
            {trades.map((t) => (
              <tr key={t.id}>
                <td className="muted">{ago(t.at, now)}</td>
                <td><span className={`tag ${t.side === "long" ? "tag-long" : t.side === "short" ? "tag-short" : "tag-close"}`}>{t.side.toUpperCase()}</span></td>
                <td>{t.market}</td>
                <td className="r">{usd(t.notionalUsd)} · {t.leverage}x</td>
                <td className={`r ${t.realisedPnlUsd == null ? "muted" : t.realisedPnlUsd >= 0 ? "up" : "down"}`}>{t.realisedPnlUsd == null ? "open" : signedUsd(t.realisedPnlUsd)}</td>
                <td style={{ whiteSpace: "normal", color: "#cfcfca" }}>{t.reason}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function BuybackTable({ buybacks, now, demo }: { buybacks: Buyback[]; now: number; demo: boolean }) {
  return (
    <>
      {demo && <div style={{ padding: "12px 18px 0" }}><DemoNote demo>Preview until launch</DemoNote></div>}
      <div className="tbl-wrap tape">
        <table className="tbl" style={{ minWidth: 560 }}>
          <thead><tr><th scope="col">Time</th><th scope="col">Paid for by</th><th scope="col" className="r">SOL</th><th scope="col" className="r">Price impact</th><th scope="col">Result</th></tr></thead>
          <tbody>
            {buybacks.map((b) => (
              <tr key={b.id}>
                <td className="muted">{ago(b.at, now)}</td>
                <td>{b.kind === "trade" ? "A winning trade" : "Routine buyback"}</td>
                <td className="r">{sol(b.sol)}</td>
                <td className="r muted">{b.priceImpactBps != null ? `${(b.priceImpactBps / 100).toFixed(2)}%` : "—"}</td>
                <td className="up">Burned</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

/* ---------------- trade panel ---------------- */

function TradePanel({ ticker, name, last }: { ticker: string; name: string; last: number }) {
  const [side, setSide] = useState<"buy" | "sell">("buy");
  const [amt, setAmt] = useState("1");
  const solUsd = 200, fee = 0.0175;
  const n = Math.max(0, parseFloat(amt) || 0);
  const buy = side === "buy";
  const receive = buy ? `${compact((n * solUsd * (1 - fee)) / last)} ${ticker}` : sol((n * last * (1 - fee)) / solUsd);
  const feeSol = buy ? n * fee : (n * last * fee) / solUsd;
  return (
    <section className="panel" aria-label={`Trade ${ticker}`} style={{ boxShadow: "none", border: "1px solid var(--line)" }}>
      <div className="seg" role="tablist" aria-label="Side" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", width: "100%" }}>
        <button role="tab" aria-selected={buy} onClick={() => { setSide("buy"); setAmt("1"); }} style={{ height: 38 }}>Buy</button>
        <button role="tab" aria-selected={!buy} onClick={() => { setSide("sell"); setAmt("25000"); }} style={{ height: 38 }}>Sell</button>
      </div>
      <label htmlFor="amt" className="muted" style={{ display: "block", fontSize: 13, margin: "14px 0 8px" }}>{buy ? "You pay" : "You sell"}</label>
      <div className="field">
        <input id="amt" inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value.replace(/[^0-9.]/g, ""))} />
        <span className="muted">{buy ? "SOL" : ticker}</span>
      </div>
      <div className={`qgrid ${buy ? "buy" : "sell"}`} style={{ marginTop: 10 }}>
        {(buy ? ["0.1", "0.5", "1", "5"] : ["10000", "25000", "50000", "100000"]).map((q) => (
          <button key={q} type="button" onClick={() => setAmt(q)}>{buy ? q : compact(Number(q))}</button>
        ))}
      </div>
      <div style={{ marginTop: 14 }}>
        <div className="kv"><span>You receive (est.)</span><span className="num">{receive}</span></div>
        <div className="kv"><span>Fee</span><span className="num">1.75%</span></div>
        <div className="kv"><span>Goes to {name.split(" ")[0]}'s treasury</span><span className="num up">{(feeSol * 0.8).toFixed(4)} SOL</span></div>
      </div>
      <button type="button" className={`btn ${buy ? "btn-up" : "btn-down"}`} style={{ width: "100%", marginTop: 14 }}>
        Connect wallet to {buy ? "buy" : "sell"}
      </button>
    </section>
  );
}
