import { useMemo, useState } from "react";
import type { Buyback, Trade } from "../api";
import Chart, { type ChartMode } from "../Chart";
import FundTicket from "../FundTicket";
import { useSignals } from "../hooks";
import { FUND_ID, FUND_NAME, FUND_TICKER, feeParts, solscan, toCandles, useBuybacks, useFund, useFundChart, useLiquidity, useTrades, type LiquidityAdd, type LiveFund } from "../lib/fund";
import { NewsList, OddsList, PostsList } from "../Signals";
import { OddsRing, OddsSpark, PMLogo } from "../Polymarket";
import { openStory } from "../Story";
import { Avatar, Icon, ago, compact, compactUsd, href, odds, pct, price, signedUsd, sol, usd, useCountdown, useNow } from "../ui";

type Tab = "overview" | "ai" | "news" | "odds" | "posts" | "buybacks" | "liquidity";
const RANGES = { "1H": ["1h", 60], "1D": ["1d", 900], "1W": ["1w", 3600], "1M": ["1m", 4 * 3600], All: ["all", 12 * 3600] } as const;
type Range = keyof typeof RANGES;

export default function Terminal({ id }: { id: string }) {
  if (id !== FUND_ID) {
    return (
      <div className="page" style={{ padding: "100px 0", textAlign: "center" }}>
        <h1 className="display" style={{ fontSize: 44 }}>${id.toUpperCase()} isn't listed</h1>
        <p className="muted">Popstocks is launching one fund at a time. The first is $ELON.</p>
        <a className="btn" href={href.terminal(FUND_ID)}>Go to $ELON</a>
      </div>
    );
  }
  return <FundPage />;
}

function FundPage() {
  const { fund, live, loaded, online } = useFund();
  const [tab, setTab] = useState<Tab>("overview");
  const [range, setRange] = useState<Range>("1D");
  const [mode, setMode] = useState<ChartMode>("area");
  const [overlay, setOverlay] = useState(true);
  const sig = useSignals(FUND_ID);
  const now = useNow(1000);
  const [countdown, cycle] = useCountdown();
  const chart = useFundChart(RANGES[range][0], live);
  const buybacks = useBuybacks(live);
  const trades = useTrades(live);
  const liquidity = useLiquidity(live);

  const s = sig.data;
  const calls = s?.news.filter((n) => n.call === "call").length ?? 0;
  const puts = s?.news.filter((n) => n.call === "put").length ?? 0;
  const watch = (s?.news.length ?? 0) - calls - puts;
  const tr = fund.treasury;
  const halted = !!(tr?.haltedUntil && new Date(tr.haltedUntil) > new Date(now));
  const px = fund.price?.usd ?? null;
  const first = chart.data[0]?.price;
  const chg = px != null && first ? ((px - first) / first) * 100 : null;
  const burnedPct = fund.supply && fund.burned != null ? (fund.burned / fund.supply) * 100 : null;

  const candles = useMemo(() => toCandles(chart.data, RANGES[range][1]), [chart.data, range]);
  const marks = useMemo(() => ({
    bb: buybacks.data.map((b) => Math.floor(new Date(b.at).getTime() / 1000)),
    trades: trades.data.map((t) => ({ time: Math.floor(new Date(t.at).getTime() / 1000), side: t.side })),
    calls: (s?.news ?? []).map((n) => ({ time: Math.floor(new Date(n.publishedAt).getTime() / 1000), call: n.call })),
  }), [buybacks.data, trades.data, s]);

  const tabs: [Tab, string, number | null][] = [
    ["overview", "Overview", null],
    ["ai", "AI trader", trades.data.length || null],
    ["news", "News", s?.news.length ?? null],
    ["odds", "Polymarket", s?.markets.length ?? null],
    ["posts", "Posts on X", s?.xEnabled ? s.posts.length : null],
    ["buybacks", "Buybacks", buybacks.data.length || null],
    ["liquidity", "Liquidity", liquidity.data.length || null],
  ];

  return (
    <div className="page tv">
      <nav className="crumbs" aria-label="Breadcrumb">
        <a href={href.markets}>Markets</a><Icon name="chev" size={12} /><span aria-current="page">{FUND_NAME}</span>
      </nav>

      <header className="sym">
        <Avatar id={FUND_ID} name={FUND_NAME} size={56} />
        <div className="sym-id">
          <div className="sym-name"><h1>{FUND_NAME}</h1><span className="sym-tk">${FUND_TICKER}</span></div>
          <div className="sym-chips">
            <span className="chip"><Icon name="check" size={12} />Official token</span>
            <span className="chip">Solana · Raydium pool · LP locked</span>
            {!live ? <span className="chip chip-warn"><span className="dot" />Launching soon</span>
              : <span className={`chip ${halted ? "chip-warn" : "chip-up"}`}><span className="dot dot-live" />{halted ? "Trader paused" : "AI trader active"}</span>}
            {fund.mint && <a className="chip" href={solscan("token", fund.mint)} target="_blank" rel="noreferrer">{fund.mint.slice(0, 4)}…{fund.mint.slice(-4)} <Icon name="ext" size={11} /></a>}
          </div>
        </div>
        <span className="grow" />
        <div className="sym-px">
          <div className="num big">{px != null ? price(px) : live ? "…" : "Soon"}</div>
          <div className="num">{chg != null ? <><span className={chg >= 0 ? "up" : "down"}>{pct(chg)}</span> <span className="muted">{range}</span></> : <span className="muted">{live ? "Indexing price" : `Seed $${fund.plannedSeedUsd ?? 500}, locked`}</span>}</div>
        </div>
      </header>

      <div className="statstrip" role="list">
        {([
          ["Market cap", fund.marketCapUsd != null ? compactUsd(fund.marketCapUsd) : "—"],
          ["Pool liquidity", fund.pool ? compactUsd(fund.pool.liquidityUsd) : "—"],
          ["Backing / token", fund.backing && live ? price(fund.backing.perTokenUsd) : "—"],
          ["Treasury", tr ? compactUsd(tr.equityUsd) : "—"],
          ["Bought back 24h", fund.buybacks24h ? sol(fund.buybacks24h.sol) : "—"],
          ["Burned", burnedPct != null ? `${burnedPct.toFixed(3)}%` : "—"],
          ["Fees earned", fund.feesLifetimeSol ? sol(fund.feesLifetimeSol.total) : "—"],
          ["Next buyback", live && !halted ? `${countdown}s` : "—"],
        ] as const).map(([k, v]) => (
          <div key={k} className="st" role="listitem"><div className="k">{k}</div><div className="v num">{v}</div></div>
        ))}
        {!online && loaded && <span className="pill pill-warn">API reconnecting</span>}
      </div>

      <div className="tv-grid">
        <div className="tv-main">
          <section className="pcard" aria-label="Chart">
            <div className="toolbar">
              <div className="tf" role="tablist" aria-label="Range">
                {(Object.keys(RANGES) as Range[]).map((r) => <button key={r} role="tab" aria-selected={range === r} onClick={() => setRange(r)} disabled={!live}>{r}</button>)}
              </div>
              <span className="sep" />
              <div className="tf" role="tablist" aria-label="Chart type">
                {([["area", "Area"], ["line", "Line"], ["candles", "Candles"]] as [ChartMode, string][]).map(([m, l]) => <button key={m} role="tab" aria-selected={mode === m} onClick={() => setMode(m)} disabled={!live}>{l}</button>)}
              </div>
              <span className="sep hide-sm" />
              <button type="button" className={`tbtn${overlay ? " on" : ""}`} aria-pressed={overlay} onClick={() => setOverlay((v) => !v)} disabled={!live}><Icon name="pulse" size={14} />Treasury activity</button>
              <span className="grow" />
              {Object.entries(s?.prices ?? {}).slice(0, 3).map(([c, v]) => <span key={c} className="ref hide-sm">{c} <b className="num">{v < 1 ? v.toFixed(4) : v.toLocaleString("en-US", { maximumFractionDigits: 2 })}</b></span>)}
            </div>
            {live && candles.length > 1 ? (
              <Chart candles={candles} buybacks={marks.bb} trades={marks.trades} calls={marks.calls} floor={fund.backing?.perTokenUsd || null} showMarkers={overlay} mode={mode} />
            ) : (
              <ChartEmpty live={live} fund={fund} />
            )}
            <div className="chart-foot"><span className="grow" /><span className="muted">{live ? "Price from the pool, sampled every 30s · hover for details" : "The chart starts with the pool's first trade"}</span></div>
          </section>

          <section className="pcard">
            <div className="tabs2" role="tablist" aria-label="Token information">
              {tabs.map(([k, label, n]) => (
                <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{label}{n != null && <span className="count num">{n}</span>}</button>
              ))}
            </div>
            <div className="tabpanel" role="tabpanel">
              {tab === "overview" && <Overview fund={fund} live={live} halted={halted} xHandle={s?.person.xHandle ?? null} />}
              {tab === "ai" && <AiLog trades={trades.data} now={now} live={live} />}
              {tab === "news" && <NewsList s={s} loading={sig.loading} now={now} />}
              {tab === "odds" && <OddsList s={s} loading={sig.loading} />}
              {tab === "posts" && <PostsList s={s} loading={sig.loading} now={now} />}
              {tab === "buybacks" && <BuybackTable buybacks={buybacks.data} now={now} live={live} />}
              {tab === "liquidity" && <LiquidityTable adds={liquidity.data} now={now} live={live} />}
            </div>
          </section>
        </div>

        <aside className="tv-side">
          <FundTicket />

          <section className="pcard pad">
            <div className="ph"><h3>News sentiment</h3><span className="muted sm">{s ? `${s.news.length} headlines · 48h` : "Loading…"}</span></div>
            <div className="senti" aria-label={`${calls} calls, ${puts} puts, ${watch} watch`}>
              <span className="c" style={{ flex: calls || 0.001 }} /><span className="w" style={{ flex: watch || 0.001 }} /><span className="p" style={{ flex: puts || 0.001 }} />
            </div>
            <div className="senti-k">
              <span><b className="up num">{calls}</b> Calls</span><span><b className="num">{watch}</b> Watch</span><span><b className="down num">{puts}</b> Puts</span>
            </div>
            {s?.markets[0] && (
              <a className="topodds" href={s.markets[0].url} target="_blank" rel="noreferrer" onClick={(e) => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); openStory({ kind: "market", item: s.markets[0]!, who: s.person, more: s.markets }); }}>
                <span className="topodds-h"><PMLogo size={14} /><span className="muted sm">Top market</span></span>
                <span className="topodds-b">
                  <span className="clamp2" style={{ fontWeight: 500, fontSize: 14 }}>{s.markets[0].question}</span>
                  <OddsRing p={s.markets[0].outcomes[0]?.prob ?? 0} size={46} stroke={4} label={s.markets[0].outcomes[0]?.name.slice(0, 10) ?? ""} />
                </span>
                <OddsSpark m={s.markets[0]} h={36} />
              </a>
            )}
          </section>

          <section className="pcard pad">
            <div className="ph"><h3>Elon's treasury</h3>{live && <span className="pill pill-up"><span className="dot dot-live" />Live</span>}</div>
            <div className="num" style={{ font: "600 30px var(--display)", letterSpacing: "-0.03em", marginTop: 6 }}>{tr ? usd(tr.equityUsd) : "$0"}</div>
            {live ? (
              <div className="cd">
                <div className="cd-bar"><span style={{ width: `${(1 - countdown / cycle) * 100}%` }} /></div>
                <span className="muted sm">Next buyback in <b className="num" style={{ color: "var(--text)" }}>{countdown}s</b></span>
              </div>
            ) : <p className="muted sm" style={{ margin: "8px 0 0" }}>Starts at $0 and fills from trading fees once $ELON is live.</p>}
            {tr && <Alloc tr={tr} solUsd={fund.solUsd ?? 0} />}
            <div className="ph" style={{ marginTop: 16 }}><span className="muted sm">Open positions</span><span className="muted sm">Hyperliquid</span></div>
            {tr?.positions.length ? tr.positions.map((x) => (
              <div key={x.market} className="posrow">
                <span className={`tag ${x.side === "short" ? "tag-short" : "tag-long"}`}>{x.side.toUpperCase()}</span>
                <span style={{ fontWeight: 600 }}>{x.market}</span>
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

function ChartEmpty({ live, fund }: { live: boolean; fund: LiveFund }) {
  const p = feeParts(fund.mechanics);
  return (
    <div className="chart-empty">
      <div className="ce-ring"><span className="dot dot-live" /></div>
      <h3>{live ? "Collecting the first price points" : "$ELON launches soon"}</h3>
      <p className="muted">{live ? "The engine samples the pool every 30 seconds. The chart appears after the first few." : `It goes live straight into a Raydium pool seeded with $${fund.plannedSeedUsd ?? 500} of SOL and 100% of supply, locked forever. Every trade pays ${p.total}%: ${p.treasury}% to the treasury, ${p.pool}% back into the pool.`}</p>
      <div className="ce-steps">
        {["Pool seeded & locked", "Trading opens", "Fees fund the treasury", "AI trades the news", "Buy back & burn"].map((t, i) => <span key={t} style={{ animationDelay: `${i * 0.12}s` }}>{t}</span>)}
      </div>
    </div>
  );
}

function Alloc({ tr, solUsd }: { tr: NonNullable<LiveFund["treasury"]>; solUsd: number }) {
  const solSide = (tr.floatSol + tr.buybackBufferSol + tr.liquidityBufferSol + tr.pendingToVenueSol) * solUsd;
  const parts = [
    ["Trading on Hyperliquid", Math.max(0, tr.equityUsd - solSide), "a1"],
    ["Float for instant buybacks", tr.floatSol * solUsd, "a2"],
    ["Queued buybacks", tr.buybackBufferSol * solUsd, "a3"],
    ["Waiting to add to pool", tr.liquidityBufferSol * solUsd, "a4"],
  ] as const;
  const total = parts.reduce((a, [, v]) => a + v, 0);
  if (!total) return null;
  return (
    <div style={{ marginTop: 14 }}>
      <div className="alloc">{parts.map(([k, v, c]) => <span key={k} className={c} style={{ width: `${(v / total) * 100}%` }} title={k} />)}</div>
      <ul className="alloc-k">{parts.map(([k, v, c]) => <li key={k}><i className={c} /><span>{k}</span><span className="num">{compactUsd(v)}</span></li>)}</ul>
    </div>
  );
}

function Overview({ fund, live, halted, xHandle }: { fund: LiveFund; live: boolean; halted: boolean; xHandle: string | null }) {
  const p = feeParts(fund.mechanics);
  const f = fund.feesLifetimeSol;
  return (
    <div className="ov">
      <div className="ov-about">
        <h4>About</h4>
        <p>CEO of Tesla and SpaceX, owner of X. Headlines about him move TSLA, DOGE and the wider risk mood.</p>
        <p className="muted">$ELON is the only official token for Elon Musk. Every buy and sell pays {p.total}%; {p.treasury}% of the trade funds a treasury that trades his news on Hyperliquid and spends its profits buying $ELON back and burning it.</p>
        <div className="ov-links">
          {xHandle && <a className="chip" href={`https://x.com/${xHandle}`} target="_blank" rel="noreferrer"><Icon name="xlogo" size={12} />@{xHandle}</a>}
          <span className="chip">Trades TSLA and DOGE perps</span>
          {fund.mint && <a className="chip" href={solscan("token", fund.mint)} target="_blank" rel="noreferrer">Token on Solscan <Icon name="ext" size={11} /></a>}
          {fund.poolId && <a className="chip" href={`https://raydium.io/swap/?inputMint=sol&outputMint=${fund.mint}`} target="_blank" rel="noreferrer">Pool on Raydium <Icon name="ext" size={11} /></a>}
          <a className="chip" href={href.docs("how-it-works")}>How it works <Icon name="right" size={12} /></a>
        </div>
      </div>

      <div className="ov-grid">
        <div className="kvcard">
          <h4>Token</h4>
          {([
            ["Supply", fund.supply ? compact(fund.supply) : "1B"],
            ["Burned so far", fund.burned != null && fund.supply ? `${compact(fund.burned)} (${((fund.burned / fund.supply) * 100).toFixed(3)}%)` : "—"],
            ["Launch seed", fund.seedUsd ? usd(fund.seedUsd) : `$${fund.plannedSeedUsd ?? 500} planned`],
            ["Pool liquidity", "Locked forever"],
            ["Launched", fund.launchedAt ? new Date(fund.launchedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "Not yet"],
          ] as const).map(([k, v]) => <div key={k} className="kv"><span>{k}</span><span className="num">{v}</span></div>)}
        </div>
        <div className="kvcard">
          <h4>Fees</h4>
          {([
            ["Fee per trade", `${p.total}% (${fund.mechanics.feeOursBps / 100}% ours + ${p.raydium}% LP)`],
            ["To the treasury", `${p.treasury}% of each trade`],
            ["Added to the pool", `${p.pool}% of each trade`],
            ["Lifetime fees", f ? sol(f.total) : "—"],
            ["Lifetime to treasury", f ? sol(f.treasury) : "—"],
            ["Liquidity added", fund.liquidityAdded ? sol(fund.liquidityAdded.sol) : "—"],
          ] as const).map(([k, v]) => <div key={k} className="kv"><span>{k}</span><span className="num">{v}</span></div>)}
        </div>
        <div className="kvcard">
          <h4>Trader status</h4>
          {([
            ["Status", !live ? "Starts at launch" : halted ? "Paused until 00:00 UTC" : "Active"],
            ["Checks the news", "Every 90 seconds"],
            ["Venue", "Hyperliquid perps"],
            ["Signals", "News, Polymarket, X, prices"],
            ["Buybacks", `Every ${fund.mechanics.drip.minSec}–${fund.mechanics.drip.maxSec}s + after every win`],
          ] as const).map(([k, v]) => <div key={k} className="kv"><span>{k}</span><span>{v}</span></div>)}
        </div>
      </div>
    </div>
  );
}

function AiLog({ trades, now, live }: { trades: Trade[]; now: number; live: boolean }) {
  if (!trades.length) return <div className="empty">{live ? "No trades yet. The trader only acts on fresh, important news." : "The AI trader starts once $ELON is live and the treasury has funds."}</div>;
  const closed = trades.filter((t) => t.realisedPnlUsd != null);
  const wins = closed.filter((t) => (t.realisedPnlUsd ?? 0) > 0).length;
  const pnl = closed.reduce((a, t) => a + (t.realisedPnlUsd ?? 0), 0);
  return (
    <div>
      <div className="ai-sum">
        <div><div className="k">Decisions</div><div className="v num">{trades.length}</div></div>
        <div><div className="k">Win rate</div><div className="v num">{closed.length ? Math.round((wins / closed.length) * 100) : 0}%</div></div>
        <div><div className="k">Realised P&L</div><div className={`v num ${pnl >= 0 ? "up" : "down"}`}>{signedUsd(pnl)}</div></div>
        <div><div className="k">Mode</div><div className="v">{trades[0]?.mode === "paper" ? "Paper" : "Live"}</div></div>
      </div>
      <ol className="ailog">
        {trades.map((t) => (
          <li key={t.id}>
            <div className="ai-dot" data-side={t.side} />
            <div className="ai-body">
              <div className="ai-top">
                <span className={`tag ${t.side === "long" ? "tag-long" : t.side === "short" ? "tag-short" : "tag-close"}`}>{t.side.toUpperCase()}</span>
                <b>{t.market}</b>
                <span className="muted num sm">{usd(t.notionalUsd)} · {t.leverage}x</span>
                <span className="grow" />
                {t.realisedPnlUsd != null && <span className={`num ${t.realisedPnlUsd >= 0 ? "up" : "down"}`} style={{ fontWeight: 600 }}>{signedUsd(t.realisedPnlUsd)}</span>}
                <span className="muted sm num">{ago(t.at, now)}</span>
              </div>
              <p className="ai-why">{t.reason}</p>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

function BuybackTable({ buybacks, now, live }: { buybacks: Buyback[]; now: number; live: boolean }) {
  if (!buybacks.length) return <div className="empty">{live ? "No buybacks yet. The first drip fires once the buffer has SOL in it." : "Buybacks start once $ELON is live."}</div>;
  const total = buybacks.reduce((a, b) => a + b.sol, 0);
  return (
    <>
      <div className="ai-sum">
        <div><div className="k">Buybacks shown</div><div className="v num">{buybacks.length}</div></div>
        <div><div className="k">SOL spent</div><div className="v num">{total.toFixed(3)}</div></div>
        <div><div className="k">From winning trades</div><div className="v num">{buybacks.filter((b) => b.kind === "trade").length}</div></div>
        <div><div className="k">Burned</div><div className="v num up">100%</div></div>
      </div>
      <div className="tbl-wrap tape">
        <table className="tbl dense" style={{ minWidth: 560 }}>
          <thead><tr><th scope="col">Time</th><th scope="col">Paid for by</th><th scope="col" className="r">SOL</th><th scope="col" className="r">Impact</th><th scope="col">Transaction</th></tr></thead>
          <tbody>
            {buybacks.map((b) => (
              <tr key={b.id}>
                <td className="muted">{ago(b.at, now)}</td>
                <td>{b.kind === "trade" ? "Winning trade" : "Drip"}</td>
                <td className="r">{sol(b.sol)}</td>
                <td className="r muted">{b.priceImpactBps != null ? `${(b.priceImpactBps / 100).toFixed(2)}%` : "—"}</td>
                <td>{b.signature ? <a className="ok" href={solscan("tx", b.signature)} target="_blank" rel="noreferrer">Burned ↗</a> : <span className="ok">Burned</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function LiquidityTable({ adds, now, live }: { adds: LiquidityAdd[]; now: number; live: boolean }) {
  if (!adds.length) return <div className="empty">{live ? "No liquidity added yet beyond the seed." : "The launch seed and every later addition will be listed here, each locked forever."}</div>;
  const label = { seed: "Launch seed", fees: "From fees", profit: "From profits" } as const;
  return (
    <div className="tbl-wrap tape">
      <table className="tbl dense" style={{ minWidth: 560 }}>
        <thead><tr><th scope="col">Time</th><th scope="col">Source</th><th scope="col" className="r">SOL in</th><th scope="col">Status</th><th scope="col">Transaction</th></tr></thead>
        <tbody>
          {adds.map((a, i) => (
            <tr key={i}>
              <td className="muted">{ago(a.at, now)}</td>
              <td>{label[a.kind]}</td>
              <td className="r">{sol(a.sol)}</td>
              <td>{a.status === "confirmed" ? <span className="ok">Locked</span> : <span className="muted">{a.status}</span>}</td>
              <td>{a.signature ? <a href={solscan("tx", a.signature)} target="_blank" rel="noreferrer">View ↗</a> : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
