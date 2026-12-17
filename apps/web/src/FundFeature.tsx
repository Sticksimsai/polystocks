import { useMemo, useState } from "react";
import type { Wire } from "./api";
import Chart from "./Chart";
import { FUND_ID, FUND_NAME, FUND_TICKER, feeParts, toCandles, useBuybacks, useFund, useFundChart, useTrades } from "./lib/fund";
import { OddsRing, PMLogo } from "./Polymarket";
import { openStory } from "./Story";
import { Avatar, Icon, compactUsd, href, odds, pct, price, sol, useCountdown } from "./ui";

const RANGES = { "1D": ["1d", 900], "1W": ["1w", 3600], "1M": ["1m", 4 * 3600], All: ["all", 12 * 3600] } as const;
type R = keyof typeof RANGES;

/** The headline market: $ELON with its live chart and the numbers that matter, or its launch plan before it trades. */
export default function FundFeature({ wire, title = true }: { wire: Wire | null; title?: boolean }) {
  const { fund, live } = useFund();
  const [range, setRange] = useState<R>("1W");
  const chart = useFundChart(RANGES[range][0], live);
  const buybacks = useBuybacks(live);
  const trades = useTrades(live);
  const [countdown] = useCountdown();
  const p = feeParts(fund.mechanics);

  const ks = useMemo(() => toCandles(chart.data, RANGES[range][1]), [chart.data, range]);
  const news = wire?.news.filter((x) => x.person.id === FUND_ID) ?? [];
  const pms = wire?.markets.filter((x) => x.person.id === FUND_ID) ?? [];
  const marks = useMemo(() => ({
    bb: buybacks.data.map((b) => Math.floor(new Date(b.at).getTime() / 1000)),
    trades: trades.data.map((t) => ({ time: Math.floor(new Date(t.at).getTime() / 1000), side: t.side })),
    calls: news.map((n) => ({ time: Math.floor(new Date(n.publishedAt).getTime() / 1000), call: n.call })),
  }), [buybacks.data, trades.data, news]);

  const px = fund.price?.usd ?? null;
  const first = chart.data[0]?.price;
  const chg = px != null && first ? ((px - first) / first) * 100 : null;
  const backing = fund.backing?.perTokenUsd ?? 0;
  const n0 = news[0], pm = pms[0];

  return (
    <section id="markets" className="section" aria-labelledby={title ? "mk-h" : undefined}>
      {title && (
        <div className="section-title">
          <div><h2 id="mk-h">The first fund</h2><p>One official token per person, each backed by a treasury that trades their news. We're starting with one.</p></div>
          <span className={`pill ${live ? "pill-up" : "pill-warn"}`}><span className={`dot${live ? " dot-live" : ""}`} />{live ? "Live" : "Launching soon"}</span>
        </div>
      )}
      <div className="mkf">
        <div className="mkf-main">
          <div className="mkf-h">
            <Avatar id={FUND_ID} name={FUND_NAME} size={52} />
            <div className="mkf-id">
              <div className="mkf-badges"><span className="kicker-chip"><span className="dot" />Fund #1</span><span className="muted sm">Tech</span></div>
              <a href={href.terminal(FUND_ID)} className="mkf-name">{FUND_NAME} <span className="muted">${FUND_TICKER}</span></a>
            </div>
            <div className="mkf-px">
              <span className="num">{px != null ? price(px) : "Soon"}</span>
              {chg != null ? <span className={`chg ${chg >= 0 ? "up" : "down"}`}>{pct(chg)} <small>{range}</small></span> : <span className="muted sm">{live ? "Indexing price" : `$${fund.plannedSeedUsd ?? 500} seed, locked`}</span>}
            </div>
          </div>
          {live && ks.length > 1 ? (
            <>
              <div className="mkf-tools">
                <div className="tf" role="tablist" aria-label="Range">
                  {(Object.keys(RANGES) as R[]).map((k) => <button key={k} role="tab" aria-selected={range === k} onClick={() => setRange(k)}>{k}</button>)}
                </div>
                <span className="muted sm">Treasury trades, news calls and buybacks on one chart. Click the key to filter.</span>
              </div>
              <Chart candles={ks} buybacks={marks.bb} trades={marks.trades} calls={marks.calls} floor={backing || null} showMarkers mode="area" />
            </>
          ) : (
            <div className="chart-empty tall">
              <div className="ce-ring"><span className="dot dot-live" /></div>
              <h3>{live ? "Collecting the first price points" : "$ELON opens for trading soon"}</h3>
              <p className="muted">{live ? "The engine samples the pool every 30 seconds; the chart appears after the first few." : `It launches straight into a Raydium pool with $${fund.plannedSeedUsd ?? 500} of SOL and 100% of supply, locked forever. No presale, no team tokens.`}</p>
              <div className="ce-steps">
                {["Pool seeded & locked", "Trading opens", "Fees fund the treasury", "AI trades the news", "Buy back & burn"].map((t, i) => <span key={t} style={{ animationDelay: `${i * 0.12}s` }}>{t}</span>)}
              </div>
            </div>
          )}
        </div>

        <aside className="mkf-side">
          <div className="mkf-stats">
            <div><span>Market cap</span><b className="num">{fund.marketCapUsd != null ? compactUsd(fund.marketCapUsd) : "—"}</b></div>
            <div><span>Pool liquidity</span><b className="num">{fund.pool ? compactUsd(fund.pool.liquidityUsd) : `$${fund.plannedSeedUsd ?? 500}`}</b></div>
            <div><span>Treasury</span><b className="num">{fund.treasury ? compactUsd(fund.treasury.equityUsd) : "$0"}</b></div>
            <div><span>Backing / token</span><b className="num">{live && backing ? price(backing) : "—"}</b></div>
            <div><span>Bought back 24h</span><b className="num">{fund.buybacks24h ? sol(fund.buybacks24h.sol) : "—"}</b></div>
            <div><span>{live ? "Next buyback" : "Fee per trade"}</span><b className="num">{live ? `${countdown}s` : `${p.total}%`}</b></div>
          </div>
          {live && px != null && backing > 0 ? (
            <div className="mkf-floor">
              <div className="mkf-floor-h"><span>Price vs backing</span><b className={`num ${px >= backing ? "up" : "down"}`}>{px >= backing ? "+" : ""}{Math.round((px / backing - 1) * 100)}%</b></div>
              <div className="mkf-floor-bar"><i style={{ width: `${Math.min(100, (backing / px) * 100)}%` }} /><em style={{ left: `${Math.min(100, (backing / px) * 100)}%` }} /></div>
              <div className="muted sm">{px >= backing ? "Below the floor, buybacks speed up to 3×." : "Under the floor: buybacks are running faster."}</div>
            </div>
          ) : (
            <div className="mkf-floor">
              <div className="mkf-floor-h"><span>Where each trade's {p.total}% goes</span></div>
              <div className="feebar" aria-hidden="true">
                <span className="seg-t" style={{ flexGrow: p.treasury }} /><span className="seg-p" style={{ flexGrow: p.pool }} /><span className="seg-x" style={{ flexGrow: p.platform }} /><span className="seg-r" style={{ flexGrow: p.raydium }} />
              </div>
              <div className="feekeys">
                <span><i className="seg-t" />Treasury {p.treasury}%</span><span><i className="seg-p" />Pool {p.pool}%</span>
                <span><i className="seg-x" />Platform {p.platform}%</span><span><i className="seg-r" />Raydium {p.raydium}%</span>
              </div>
            </div>
          )}
          {n0 && (
            <button type="button" className="mkf-sig" onClick={() => openStory({ kind: "news", item: n0, who: n0.person, more: news })}>
              <span className={`cp ${n0.call ?? "watch"}`}>{n0.call === "call" ? "CALL" : n0.call === "put" ? "PUT" : "WATCH"}</span>
              <span className="clamp2">{n0.title}</span>
            </button>
          )}
          {pm && (
            <button type="button" className="mkf-sig" onClick={() => openStory({ kind: "market", item: pm, who: pm.person, more: pms })}>
              <PMLogo size={16} label={false} />
              <span className="clamp2">{pm.question}</span>
              <OddsRing p={pm.outcomes[0]?.prob ?? 0} size={34} stroke={3.5} label="" />
            </button>
          )}
          <div className="mkf-act">
            <a className="b-buy" href={href.terminal(FUND_ID)}>{live ? "Buy $ELON" : "View $ELON"}</a>
            <a className="b-sell" href={live ? href.terminal(FUND_ID) : href.docs("launch")}>{live ? "Sell" : "Docs"}</a>
          </div>
          <a className="mkf-open" href={href.terminal(FUND_ID)}>Open full terminal <Icon name="right" size={14} /></a>
        </aside>
      </div>
    </section>
  );
}
