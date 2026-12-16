import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { fetchBuybacks, fetchSubject, fetchTrades, type Buyback, type SubjectDetail, type Trade } from "../api";
import Chart, { type ChartMode } from "../Chart";
import FundTicket from "../FundTicket";
import { FUND_ID, fetchFund, fetchFundChart, feeParts, prelaunchFund, type ChartPoint, type Fund } from "../lib/fund";
import { SUPPLY, candles as makeCandles, holders as makeHolders, person, rng, stats as makeStats, swap, swaps as makeSwaps, type Swap } from "../demo";
import { useSignals } from "../hooks";
import {
  Avatar, DemoNote, Icon, ago, compact, compactUsd, href, pct, price, signedUsd, sol, usd, useCountdown, useNow,
} from "../ui";

type Tab = "overview" | "ai" | "news" | "odds" | "posts" | "tape" | "buybacks" | "holders";
type Range = "5m" | "15m" | "1H" | "4H" | "1D" | "1W";
const RANGE_STEP: Record<Range, number> = { "5m": 300, "15m": 900, "1H": 3600, "4H": 14400, "1D": 86400, "1W": 604800 };
const SOL_USD = 200;

function useWatch(id: string): [boolean, () => void] {
  const key = "ps-watch";
  const read = () => { try { return JSON.parse(localStorage.getItem(key) ?? "[]") as string[]; } catch { return []; } };
  const [on, setOn] = useState(() => read().includes(id));
  const toggle = () => {
    const list = read();
    const next = list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
    try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* private mode */ }
    setOn(next.includes(id));
  };
  return [on, toggle];
}

export default function Terminal({ id }: { id: string }) {
  const [subject, setSubject] = useState<SubjectDetail | null | undefined>(undefined);
  const [trades, setTrades] = useState<Trade[]>([]);
  const [buybacks, setBuybacks] = useState<Buyback[]>([]);
  const [demo, setDemo] = useState(true);
  const [tab, setTab] = useState<Tab>("overview");
  const [range, setRange] = useState<Range>("1H");
  const [mode, setMode] = useState<ChartMode>("candles");
  const [overlay, setOverlay] = useState(true);
  const [tape, setTape] = useState<(Swap & { fresh?: boolean })[]>(() => makeSwaps(id));
  const [last, setLast] = useState<number>(() => person(id)?.price ?? 0.01);
  const [dir, setDir] = useState<"up" | "down" | null>(null);
  const tick = useRef<((p: number) => void) | null>(null);
  const sig = useSignals(id);
  const now = useNow(1000);
  const [countdown, cycle] = useCountdown();
  const [watched, toggleWatch] = useWatch(id);
  const p = person(id);
  const st = useMemo(() => makeStats(id), [id]);
  const isFund = id === FUND_ID;
  const [fund, setFund] = useState<Fund>(prelaunchFund());
  const [points, setPoints] = useState<ChartPoint[]>([]);
  useEffect(() => {
    if (!isFund) return;
    let alive = true;
    const load = () => fetchFund(id).then((f) => alive && setFund(f.data));
    load();
    const t = setInterval(load, 15_000);
    return () => { alive = false; clearInterval(t); };
  }, [id, isFund]);
  const fundLive = isFund && fund.status === "live";
  const chartRange = range === "5m" || range === "15m" ? "1h" : range === "1H" || range === "4H" ? "1d" : range === "1D" ? "1w" : "1m";
  useEffect(() => {
    if (!fundLive) return;
    let alive = true;
    const load = () => fetchFundChart(id, chartRange).then((pts) => alive && setPoints(pts));
    load();
    const t = setInterval(load, 30_000);
    return () => { alive = false; clearInterval(t); };
  }, [id, fundLive, chartRange]);

  useEffect(() => {
    let live = true;
    Promise.all([fetchSubject(id), fetchTrades(id), fetchBuybacks(id)]).then(([s, t, b]) => {
      if (!live) return;
      setSubject(s.data); setTrades(t.data); setBuybacks(b.data); setDemo(s.demo);
    });
    return () => { live = false; };
  }, [id]);

  const preview = useMemo(() => {
    const c = makeCandles(id, 240, RANGE_STEP[range]);
    if (id !== FUND_ID) return c;
    // Before launch, scale the illustration to the real starting price.
    const k = ((fund.plannedSeedUsd ?? 500) / SUPPLY) / (c[c.length - 1]?.close || 1);
    return c.map((x) => ({ ...x, open: x.open * k, high: x.high * k, low: x.low * k, close: x.close * k }));
  }, [id, range, fund.plannedSeedUsd]);
  const candles = useMemo(() => {
    if (!fundLive || points.length < 2) return preview;
    return points.map((q, i) => {
      const o = i ? points[i - 1]!.price : q.price;
      return { time: q.t, open: o, close: q.price, high: Math.max(o, q.price), low: Math.min(o, q.price), volume: 0 };
    });
  }, [fundLive, points, preview]);
  const backingLine = useMemo(() => (fundLive ? points.filter((q) => q.backing > 0).map((q) => ({ time: q.t, value: q.backing })) : undefined), [fundLive, points]);

  // Preview tape until the price indexer ships.
  useEffect(() => {
    if (fundLive) return;
    const r = rng(id + Date.now());
    const t = setInterval(() => {
      const isAi = r() < 0.22 && !p?.halted;
      const s = swap(id, r, Date.now(), isAi);
      setTape((x) => [{ ...s, fresh: true }, ...x.map((y) => ({ ...y, fresh: false }))].slice(0, 50));
      setLast((prev) => { setDir(s.price >= prev ? "up" : "down"); return s.price; });
      if (id !== FUND_ID) tick.current?.(s.price);
      if (isAi) setBuybacks((b): Buyback[] => [{ id: Date.now(), kind: "drip" as const, sol: +s.sol.toFixed(2), tokensOut: null, priceImpactBps: 12, signature: null, at: new Date().toISOString() }, ...b].slice(0, 50));
    }, 2600);
    return () => clearInterval(t);
  }, [id, p?.halted, fundLive]);

  const markerTimes = useMemo(() => candles.filter((_, i) => i % 16 === 4).map((c) => c.time), [candles]);
  const tradeMarks = useMemo(() => {
    const r = rng(id + range + "tm");
    return candles.filter((_, i) => i > 20 && r() < 0.035).map((c, i) => ({ time: c.time, side: i % 3 === 2 ? "close" : r() > 0.35 ? "long" : "short" }));
  }, [candles, id, range]);
  const onReady = useCallback((f: (p: number) => void) => { tick.current = f; }, []);

  if (subject === null && !sig.data && !sig.loading) {
    return (
      <div className="page" style={{ padding: "100px 0", textAlign: "center" }}>
        <h1 className="display" style={{ fontSize: 44 }}>No official token for “{id}”</h1>
        <p className="muted">Only the platform launches tokens, one per person.</p>
        <a className="btn" href={href.markets}>Back to markets</a>
      </div>
    );
  }

  const name = subject?.name ?? sig.data?.person.name ?? p?.name ?? id;
  const ticker = subject?.ticker ?? sig.data?.person.ticker ?? p?.ticker ?? id.toUpperCase();
  const startPx = (fund.plannedSeedUsd ?? 500) / SUPPLY;
  const change = fundLive && points.length > 1 ? (points[points.length - 1]!.price / points[0]!.price - 1) * 100 : p?.change ?? 0;
  const tr = subject?.treasury;
  const halted = !!(tr?.haltedUntil && new Date(tr.haltedUntil) > new Date(now));
  const s = sig.data;
  const prices = Object.entries(s?.prices ?? {});
  const first = name.split(" ")[0];
  const calls = s?.news.filter((n) => n.call === "call").length ?? 0;
  const puts = s?.news.filter((n) => n.call === "put").length ?? 0;
  const watch = (s?.news.length ?? 0) - calls - puts;

  const tabs: [Tab, string, number | null][] = [
    ["overview", "Overview", null],
    ["ai", "AI trader", trades.length || null],
    ["news", "News", s?.news.length ?? null],
    ["odds", "Polymarket", s?.markets.length ?? null],
    ["posts", "Posts on X", s?.xEnabled ? s.posts.length : null],
    ["tape", "Trades", null],
    ["buybacks", "Buybacks", null],
    ["holders", "Holders", null],
  ];

  return (
    <div className="page tv">
      <nav className="crumbs" aria-label="Breadcrumb">
        <a href={href.markets}>Markets</a><Icon name="chev" size={12} />
        <a href={href.markets}>{p?.category ?? "People"}</a><Icon name="chev" size={12} />
        <span aria-current="page">{name}</span>
      </nav>

      <header className="sym">
        <Avatar id={id} name={name} size={56} />
        <div className="sym-id">
          <div className="sym-name">
            <h1>{name}</h1>
            <span className="sym-tk">${ticker}</span>
            <button type="button" className={`star${watched ? " on" : ""}`} aria-pressed={watched} aria-label={watched ? "Remove from watchlist" : "Add to watchlist"} onClick={toggleWatch}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill={watched ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true"><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z" /></svg>
            </button>
          </div>
          <div className="sym-chips">
            <span className="chip"><Icon name="check" size={12} />Official token</span>
            <span className="chip">{isFund ? "Solana · Raydium pool · LP locked" : "Coming soon"}</span>
            <span className={`chip ${halted ? "chip-warn" : "chip-up"}`}><span className="dot dot-live" />{halted ? "Trader paused" : "AI trader active"}</span>
          </div>
        </div>
        <span className="grow" />
        <div className="sym-px">
          <div className={`num big ${dir === "up" ? "tick-up" : dir === "down" ? "tick-down" : ""}`} key={last}>{price(fundLive && fund.price ? fund.price.usd : isFund ? startPx : last)}</div>
          <div className="num">{isFund && !fundLive ? <span className="muted">Launch price</span> : <><span className={change >= 0 ? "up" : "down"}>{pct(change)}</span> <span className="muted">{fundLive ? chartRange : "24h"}</span></>}</div>
        </div>
      </header>

      <div className="statstrip" role="list">
        {(isFund ? fundStats(fund, countdown) : ([
          ["Market cap", compactUsd(st.mcap)],
          ["24h volume", compactUsd(st.vol24)],
          ["Liquidity", compactUsd(st.liquidity)],
          ["Holders", st.holders.toLocaleString()],
          ["Treasury", tr ? compactUsd(tr.equityUsd) : "—"],
          ["Bought back 24h", p ? sol(p.bought) : "—"],
          ["Burned", `${((st.burned / SUPPLY) * 100).toFixed(2)}%`],
          ["Next buyback", `${countdown}s`],
        ] as [string, string][])).map(([k, v]) => (
          <div key={k} className="st" role="listitem"><div className="k">{k}</div><div className="v num">{v}</div></div>
        ))}
        {!fundLive && <DemoNote demo>{isFund ? "Planned" : "Preview"}</DemoNote>}
      </div>

      <div className="tv-grid">
        <div className="tv-main">
          <section className="pcard" aria-label="Chart">
            <div className="toolbar">
              <div className="tf" role="tablist" aria-label="Timeframe">
                {(Object.keys(RANGE_STEP) as Range[]).map((r) => <button key={r} role="tab" aria-selected={range === r} onClick={() => setRange(r)}>{r}</button>)}
              </div>
              <span className="sep" />
              <div className="tf" role="tablist" aria-label="Chart type">
                {([["candles", "Candles"], ["line", "Line"], ["area", "Area"]] as [ChartMode, string][]).map(([m, l]) => <button key={m} role="tab" aria-selected={mode === m} onClick={() => setMode(m)}>{l}</button>)}
              </div>
              <span className="sep hide-sm" />
              <button type="button" className={`tbtn${overlay ? " on" : ""}`} aria-pressed={overlay} onClick={() => setOverlay((v) => !v)}><Icon name="pulse" size={14} />Treasury activity</button>
              <span className="grow" />
              {prices.slice(0, 3).map(([c, v]) => <span key={c} className="ref hide-sm">{c} <b className="num">{v < 1 ? v.toFixed(4) : v.toLocaleString("en-US", { maximumFractionDigits: 2 })}</b></span>)}
            </div>
            <Chart candles={candles} buybacks={fundLive ? [] : markerTimes} trades={fundLive ? [] : tradeMarks} showMarkers={overlay} mode={fundLive && mode === "candles" ? "area" : mode} onReady={onReady} overlay={backingLine} />
            <div className="chart-foot">
              <span><i className="lg lg-long" />Long</span><span><i className="lg lg-short" />Short</span><span><i className="lg lg-bb" />Buyback</span>
              <span className="grow" />
              {isFund && <span><i className="lg lg-backing" />Backing per token</span>}
              <span className="muted">{fundLive ? "Live from the pool · updates every 30s" : "Preview prices until launch · hover for OHLC"}</span>
            </div>
          </section>

          <section className="pcard">
            <div className="tabs2" role="tablist" aria-label="Token information">
              {tabs.map(([k, label, n]) => (
                <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{label}{n != null && <span className="count num">{n}</span>}</button>
              ))}
            </div>
            <div className="tabpanel" role="tabpanel">
              {tab === "overview" && <Overview id={id} name={name} ticker={ticker} subject={subject ?? null} halted={halted} demo={demo} xHandle={s?.person.xHandle ?? null} fund={isFund ? fund : null} />}
              {tab === "ai" && <AiLog trades={trades} now={now} demo={demo} first={first!} />}
              {tab === "news" && <NewsList s={s} loading={sig.loading} now={now} />}
              {tab === "odds" && <OddsList s={s} loading={sig.loading} />}
              {tab === "posts" && <PostsList s={s} loading={sig.loading} now={now} />}
              {tab === "tape" && <SwapTable tape={tape} ticker={ticker} now={now} />}
              {tab === "buybacks" && <BuybackTable buybacks={buybacks} now={now} demo={demo} />}
              {tab === "holders" && <Holders id={id} ticker={ticker} />}
            </div>
          </section>
        </div>

        <aside className="tv-side">
          {isFund ? <FundTicket fund={fund} /> : <ComingSoon name={name} ticker={ticker} />}

          <section className="pcard pad">
            <div className="ph"><h3>News sentiment</h3><span className="muted sm">{s ? `${s.news.length} headlines · 48h` : "Loading…"}</span></div>
            <div className="senti" aria-label={`${calls} calls, ${puts} puts, ${watch} watch`}>
              <span className="c" style={{ flex: calls || 0.001 }} /><span className="w" style={{ flex: watch || 0.001 }} /><span className="p" style={{ flex: puts || 0.001 }} />
            </div>
            <div className="senti-k">
              <span><b className="up num">{calls}</b> Calls</span><span><b className="num">{watch}</b> Watch</span><span><b className="down num">{puts}</b> Puts</span>
            </div>
            {s?.markets[0] && (
              <a className="topodds" href={s.markets[0].url} target="_blank" rel="noreferrer">
                <span className="muted sm">Top Polymarket market</span>
                <span className="clamp2" style={{ fontWeight: 500, fontSize: 14 }}>{s.markets[0].question}</span>
                <span className="odds-pill num">{s.markets[0].outcomes[0]?.name} {Math.round((s.markets[0].outcomes[0]?.prob ?? 0) * 100)}%</span>
              </a>
            )}
          </section>

          <section className="pcard pad">
            <div className="ph"><h3>{first}'s treasury</h3><DemoNote demo={demo}>Preview</DemoNote></div>
            <div className="num" style={{ font: "600 30px var(--display)", letterSpacing: "-0.03em", marginTop: 6 }}>{tr ? usd(tr.equityUsd) : "—"}</div>
            <div className="cd">
              <div className="cd-bar"><span style={{ width: `${(1 - countdown / cycle) * 100}%` }} /></div>
              <span className="muted sm">Next buyback in <b className="num" style={{ color: "var(--text)" }}>{countdown}s</b></span>
            </div>
            {tr && <Alloc tr={tr} />}
            <div className="ph" style={{ marginTop: 16 }}><span className="muted sm">Open positions</span><span className="muted sm">Hyperliquid</span></div>
            {subject?.positions.length ? subject.positions.map((x) => (
              <div key={x.market} className="posrow">
                <span className={`tag ${x.side === "short" ? "tag-short" : "tag-long"}`}>{x.side.toUpperCase()}</span>
                <span style={{ fontWeight: 600 }}>{x.market}-PERP</span>
                <span className="grow" />
                <span className="num">{usd(x.notionalUsd)}</span>
              </div>
            )) : <div className="muted sm" style={{ padding: "6px 0" }}>{halted ? "None. Paused until 00:00 UTC." : "No open positions."}</div>}
          </section>

          <section className="pcard pad">
            <div className="ph"><h3 style={{ display: "flex", gap: 8, alignItems: "center" }}><Icon name="shield" size={15} />Hard limits</h3><a className="sm muted" href={href.docs("risk")}>Docs</a></div>
            <ul className="checks">
              {[["Biggest single trade", "10% of treasury"], ["Max leverage", "5x"], ["Max total exposure", "3x treasury"], ["Daily loss stop", "15%"], ["Trades its own token", "Never"], ["Bought tokens", "Burned"]].map(([k, v]) => (
                <li key={k}><span>{k}</span><span className="ok">{v}</span></li>
              ))}
            </ul>
          </section>
        </aside>
      </div>
    </div>
  );
}

/* ---------------- overview ---------------- */

function Alloc({ tr }: { tr: SubjectDetail["treasury"] }) {
  const solSide = (tr.floatSol + tr.buybackBufferSol + tr.pendingToVenueSol) * SOL_USD;
  const trading = Math.max(0, tr.equityUsd - solSide);
  const parts = [
    ["Trading on Hyperliquid", trading, "a1"],
    ["Ready for buybacks", tr.floatSol * SOL_USD, "a2"],
    ["Queued buybacks", tr.buybackBufferSol * SOL_USD, "a3"],
    ["Moving between chains", tr.pendingToVenueSol * SOL_USD, "a4"],
  ] as const;
  const total = parts.reduce((a, [, v]) => a + v, 0) || 1;
  return (
    <div style={{ marginTop: 14 }}>
      <div className="alloc">{parts.map(([k, v, c]) => <span key={k} className={c} style={{ width: `${(v / total) * 100}%` }} title={k} />)}</div>
      <ul className="alloc-k">
        {parts.map(([k, v, c]) => <li key={k}><i className={c} /><span>{k}</span><span className="num">{compactUsd(v)}</span></li>)}
      </ul>
    </div>
  );
}

function Overview({ id, name, ticker, subject, halted, demo, xHandle, fund }: { id: string; name: string; ticker: string; subject: SubjectDetail | null; halted: boolean; demo: boolean; xHandle: string | null; fund: Fund | null }) {
  const p = person(id);
  const st = makeStats(id);
  const fees = subject?.feesLifetimeSol;
  const fp = feeParts(fund?.mechanics ?? prelaunchFund().mechanics);
  const fl = fund?.status === "live";
  return (
    <div className="ov">
      <div className="ov-about">
        <h4>About</h4>
        <p>{p?.bio ?? `${name}'s official attention token.`}</p>
        <p className="muted">${ticker} is the only official token for {name}. Every buy and sell pays {fp.total}% in SOL: {fp.treasury}% funds a treasury that trades {name.split(" ")[0]}'s news on Hyperliquid, {fp.pool}% is added to the pool and locked, {fp.platform}% goes to the platform and {fp.raydium}% to Raydium. Treasury profits buy ${ticker} back and burn it.</p>
        <div className="ov-links">
          {xHandle && <a className="chip" href={`https://x.com/${xHandle}`} target="_blank" rel="noreferrer"><Icon name="xlogo" size={12} />@{xHandle}</a>}
          {p?.markets.map((m) => <span key={m} className="chip">Trades {m}-PERP</span>)}
          <a className="chip" href={href.docs("how-it-works")}>How it works <Icon name="right" size={12} /></a>
        </div>
      </div>

      <div className="ov-grid">
        <div className="kvcard">
          <h4>Token</h4>
          {(fund ? [
            ["Supply", compact(fund.supply ?? SUPPLY)],
            ["Burned so far", fl && fund.burned != null ? `${compact(fund.burned)} (${((fund.burned / (fund.supply ?? SUPPLY)) * 100).toFixed(2)}%)` : "0 (starts at launch)"],
            ["Team tokens", "None. 100% went into the pool"],
            ["Mint / freeze authority", "Revoked at launch"],
            ["Mint", fund.mint ? `${fund.mint.slice(0, 4)}…${fund.mint.slice(-4)}` : "At launch"],
          ] : [
            ["Supply", compact(SUPPLY)],
            ["Burned so far", `${compact(st.burned)} (${((st.burned / SUPPLY) * 100).toFixed(2)}%)`],
            ["24h trades", `${st.txns.toLocaleString()} (${Math.round((st.buys / st.txns) * 100)}% buys)`],
            ["Status", "Coming soon"],
            ["Mint", subject?.mint ? `${subject.mint.slice(0, 4)}…${subject.mint.slice(-4)}` : "At launch"],
          ]).map(([k, v]) => <div key={k} className="kv"><span>{k}</span><span className="num">{v}</span></div>)}
        </div>
        <div className="kvcard">
          <h4>Fees {demo && <DemoNote demo>Preview</DemoNote>}</h4>
          {([
            ["Fee per trade", `${fp.total}% on buys and sells, in SOL`],
            ["Treasury / pool / platform", `${fp.treasury}% / ${fp.pool}% / ${fp.platform}%`],
            ["Raydium", `${fp.raydium}%`],
            ["Lifetime fees", fund?.feesLifetimeSol ? sol(fund.feesLifetimeSol.total) : fees ? sol(fees.total) : "—"],
            ["Added to the pool", fund?.liquidityAdded ? sol(fund.liquidityAdded.sol) : "—"],
          ] as const).map(([k, v]) => <div key={k} className="kv"><span>{k}</span><span className="num">{v}</span></div>)}
        </div>
        <div className="kvcard">
          <h4>Trader status</h4>
          {([
            ["Status", halted ? "Paused until 00:00 UTC" : "Active"],
            ["Checks the news", "Every 90 seconds"],
            ["Venue", "Hyperliquid perps"],
            ["Signals", "News, Polymarket, X, prices"],
            ["Buybacks", "Every 20–70s + after every win"],
          ] as const).map(([k, v]) => <div key={k} className="kv"><span>{k}</span><span>{v}</span></div>)}
        </div>
      </div>

      <div className="flowline" aria-label="How fees flow">
        {["You trade $" + ticker, `${fp.total}% fee in SOL`, `${fp.treasury}% → treasury`, `${fp.pool}% → pool, locked`, "AI trades the news", "Profit buys $" + ticker, "Burned"].map((t, i) => (
          <span key={t} className="fl" style={{ animationDelay: `${i * 0.08}s` }}>{t}</span>
        ))}
      </div>
    </div>
  );
}

/* ---------------- AI trader log ---------------- */

function AiLog({ trades, now, demo, first }: { trades: Trade[]; now: number; demo: boolean; first: string }) {
  if (!trades.length) return <div className="empty">No trades yet. The trader only acts on fresh, important news.</div>;
  const r = rng(first + "conf");
  const closed = trades.filter((t) => t.realisedPnlUsd != null);
  const wins = closed.filter((t) => (t.realisedPnlUsd ?? 0) > 0).length;
  const pnl = closed.reduce((a, t) => a + (t.realisedPnlUsd ?? 0), 0);
  return (
    <div>
      <div className="ai-sum">
        <div><div className="k">Decisions</div><div className="v num">{trades.length}</div></div>
        <div><div className="k">Win rate</div><div className="v num">{closed.length ? Math.round((wins / closed.length) * 100) : 0}%</div></div>
        <div><div className="k">Realised P&L</div><div className={`v num ${pnl >= 0 ? "up" : "down"}`}>{signedUsd(pnl)}</div></div>
        <div><div className="k">Sent to buybacks</div><div className="v num">{usd(Math.max(0, pnl) * 0.4)}</div></div>
        {demo && <DemoNote demo>Preview until launch</DemoNote>}
      </div>
      <ol className="ailog">
        {trades.map((t) => {
          const conf = 0.56 + r() * 0.36;
          return (
            <li key={t.id}>
              <div className="ai-dot" data-side={t.side} />
              <div className="ai-body">
                <div className="ai-top">
                  <span className={`tag ${t.side === "long" ? "tag-long" : t.side === "short" ? "tag-short" : "tag-close"}`}>{t.side.toUpperCase()}</span>
                  <b>{t.market}-PERP</b>
                  <span className="muted num sm">{usd(t.notionalUsd)} · {t.leverage}x</span>
                  <span className="grow" />
                  {t.realisedPnlUsd != null && <span className={`num ${t.realisedPnlUsd >= 0 ? "up" : "down"}`} style={{ fontWeight: 600 }}>{signedUsd(t.realisedPnlUsd)}</span>}
                  <span className="muted sm num">{ago(t.at, now)}</span>
                </div>
                <p className="ai-why">{t.reason}</p>
                <div className="ai-meta">
                  <span className="sm muted">Confidence</span>
                  <span className="conf"><span style={{ width: `${conf * 100}%` }} /></span>
                  <span className="sm num">{Math.round(conf * 100)}%</span>
                  <span className="sm muted">· risk check passed</span>
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/* ---------------- live signal tabs ---------------- */

type S = ReturnType<typeof useSignals>["data"];

function Loading() {
  return <div style={{ padding: 18, display: "grid", gap: 14 }}>{[90, 75, 85, 60, 80].map((w, i) => <div key={i} className="skel" style={{ height: 14, width: `${w}%` }} />)}</div>;
}

export function CallTag({ c }: { c?: string }) {
  const k = c ?? "watch";
  return <span className={`cp ${k}`}>{k === "call" ? "CALL ▲" : k === "put" ? "PUT ▼" : "WATCH"}</span>;
}

function NewsList({ s, loading, now }: { s: S; loading: boolean; now: number }) {
  if (!s) return loading ? <Loading /> : <div className="empty">News is reconnecting.</div>;
  if (!s.news.length) return <div className="empty">No headlines in the last two days.</div>;
  return (
    <ul className="list">
      {s.news.map((n, i) => (
        <li key={i}>
          <a href={n.url} target="_blank" rel="noreferrer" className="nrow">
            <CallTag c={n.call} />
            <span className="nbody">
              <span className="hl">{n.title}</span>
              <span className="muted sm">{n.source} · {ago(n.publishedAt, now)}{n.breaking && <b className="brk">BREAKING</b>}</span>
            </span>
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
    <div className="pm-grid">
      {s.markets.map((m, i) => <PMCard key={i} m={m} />)}
    </div>
  );
}

export function PMCard({ m, who }: { m: NonNullable<S>["markets"][number]; who?: string }) {
  const top = m.outcomes.slice(0, 3);
  const binary = m.outcomes.length === 2 && /^(yes|no)$/i.test(m.outcomes[0]!.name);
  const yes = m.outcomes[0]?.prob ?? 0;
  return (
    <a className="pm" href={m.url} target="_blank" rel="noreferrer">
      <div className="pm-h">
        <span className="pm-q clamp2">{m.question}</span>
        {binary && <span className="pm-ring" style={{ ["--p" as string]: yes }}><b className="num">{Math.round(yes * 100)}%</b><small>chance</small></span>}
      </div>
      {binary ? (
        <div className="pm-yn">
          <span className="y">Yes {Math.round(yes * 100)}¢</span>
          <span className="n">No {Math.round((1 - yes) * 100)}¢</span>
        </div>
      ) : (
        <div className="pm-outs">
          {top.map((o) => (
            <div key={o.name} className="pm-o"><span className="clamp1">{o.name}</span><b className="num">{o.prob < 0.01 ? "<1" : Math.round(o.prob * 100)}%</b></div>
          ))}
        </div>
      )}
      <div className="pm-f muted sm">{who && <span>{who} · </span>}<span className="num">{compactUsd(m.volumeUsd)} vol</span>{m.endDate && <span> · ends {new Date(m.endDate).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span>}</div>
    </a>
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
            <div className="muted sm"><strong style={{ color: "var(--text)" }}>{t.author}</strong> @{t.handle} · {ago(t.createdAt, now)}</div>
            <div style={{ marginTop: 6, whiteSpace: "pre-wrap" }}>{t.text}</div>
            <div className="muted num sm" style={{ marginTop: 6 }}>{t.likes.toLocaleString()} likes · {t.reposts.toLocaleString()} reposts</div>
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
      <table className="tbl dense" style={{ minWidth: 720 }}>
        <thead><tr>
          <th scope="col">Time</th><th scope="col">Type</th><th scope="col" className="r">Price</th><th scope="col" className="r">USD</th>
          <th scope="col" className="r">{ticker}</th><th scope="col" className="r">SOL</th><th scope="col">Trader</th>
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

function BuybackTable({ buybacks, now, demo }: { buybacks: Buyback[]; now: number; demo: boolean }) {
  const total = buybacks.reduce((a, b) => a + b.sol, 0);
  return (
    <>
      <div className="ai-sum">
        <div><div className="k">Buybacks shown</div><div className="v num">{buybacks.length}</div></div>
        <div><div className="k">SOL spent</div><div className="v num">{total.toFixed(2)}</div></div>
        <div><div className="k">From winning trades</div><div className="v num">{buybacks.filter((b) => b.kind === "trade").length}</div></div>
        <div><div className="k">Burned</div><div className="v num up">100%</div></div>
        {demo && <DemoNote demo>Preview until launch</DemoNote>}
      </div>
      <div className="tbl-wrap tape">
        <table className="tbl dense" style={{ minWidth: 560 }}>
          <thead><tr><th scope="col">Time</th><th scope="col">Paid for by</th><th scope="col" className="r">SOL</th><th scope="col" className="r">Price impact</th><th scope="col">Result</th></tr></thead>
          <tbody>
            {buybacks.map((b) => (
              <tr key={b.id}>
                <td className="muted">{ago(b.at, now)}</td>
                <td>{b.kind === "trade" ? "Winning trade (40% of profit)" : "Routine drip"}</td>
                <td className="r">{sol(b.sol)}</td>
                <td className="r muted">{b.priceImpactBps != null ? `${(b.priceImpactBps / 100).toFixed(2)}%` : "—"}</td>
                <td><span className="ok">Burned</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function Holders({ id, ticker }: { id: string; ticker: string }) {
  const list = makeHolders(id);
  const max = Math.max(...list.map((h) => h.pct));
  return (
    <>
      <div style={{ padding: "12px 18px 0" }}><DemoNote demo>Preview until launch</DemoNote></div>
      <div className="tbl-wrap">
        <table className="tbl dense" style={{ minWidth: 520 }}>
          <thead><tr><th scope="col">#</th><th scope="col">Holder</th><th scope="col" className="r">{ticker}</th><th scope="col" style={{ width: "36%" }}>Share</th></tr></thead>
          <tbody>
            {list.map((h, i) => (
              <tr key={h.addr}>
                <td className="muted num">{i + 1}</td>
                <td>{h.label ? <span><b>{h.label}</b></span> : <span className="num">{h.addr}</span>}</td>
                <td className="r num">{compact(h.pct * SUPPLY)}</td>
                <td><div className="hbar"><span style={{ width: `${(h.pct / max) * 100}%` }} className={h.addr === "Burned" ? "burn" : undefined} /><b className="num">{(h.pct * 100).toFixed(2)}%</b></div></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

/* ---------------- side panels ---------------- */

function fundStats(f: Fund, countdown: number): [string, string][] {
  const fp = feeParts(f.mechanics);
  if (f.status !== "live") {
    return [
      ["Starting pool", `$${f.plannedSeedUsd ?? 500}, locked`],
      ["Start price", price((f.plannedSeedUsd ?? 500) / SUPPLY)],
      ["Supply", "1B, all in pool"],
      ["Fee per trade", `${fp.total}% in SOL`],
      ["To treasury", `${fp.treasury}%`],
      ["To pool", `${fp.pool}%`],
      ["Buybacks", `${f.mechanics.drip.minSec}–${f.mechanics.drip.maxSec}s`],
    ];
  }
  return [
    ["Market cap", f.marketCapUsd != null ? compactUsd(f.marketCapUsd) : "—"],
    ["Backing / token", f.backing ? price(f.backing.perTokenUsd) : "—"],
    ["Pool liquidity", f.pool ? compactUsd(f.pool.liquidityUsd) : "—"],
    ["Treasury", f.treasury ? compactUsd(f.treasury.equityUsd) : "—"],
    ["Bought back 24h", f.buybacks24h ? sol(f.buybacks24h.sol) : "—"],
    ["Burned", f.burned != null && f.supply ? `${((f.burned / f.supply) * 100).toFixed(2)}%` : "—"],
    ["Added to pool", f.liquidityAdded ? sol(f.liquidityAdded.sol) : "—"],
    ["Next buyback", `${countdown}s`],
  ];
}

function ComingSoon({ name, ticker }: { name: string; ticker: string }) {
  return (
    <section className="pcard order soon-card" aria-label={`$${ticker} coming soon`}>
      <span className="soon">Coming soon</span>
      <h3 style={{ margin: "12px 0 6px" }}>${ticker} isn't live yet</h3>
      <p className="muted sm" style={{ margin: 0 }}>We're launching one fund at a time, starting with $ELON. {name.split(" ")[0]}'s fund will use the same mechanics: a locked Raydium pool, a 2% fee in SOL and a treasury that trades the news.</p>
      <a className="btn btn-blue" href={href.terminal(FUND_ID)} style={{ width: "100%", marginTop: 16 }}>Go to $ELON</a>
      <a className="btn btn-sm" href={href.docs("how-it-works")} style={{ width: "100%", marginTop: 8 }}>How the funds work</a>
    </section>
  );
}
