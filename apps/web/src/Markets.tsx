import { useMemo, useState } from "react";
import Chart from "./Chart";
import { openStory } from "./Story";
import { demoBacking, rng } from "./demo";
import type { SubjectRow, Wire } from "./api";
import { CATEGORIES, candles, person, stats, type Category } from "./demo";
import { Avatar, DemoNote, Icon, Sparkline, compactUsd, href, pct, price, sol, odds } from "./ui";

type Filter = "all" | "trending" | "watch" | Category;
type Sort = "trending" | "volume" | "mcap" | "change" | "treasury";
const SORTS: [Sort, string][] = [["trending", "Trending"], ["volume", "24h volume"], ["mcap", "Market cap"], ["change", "24h change"], ["treasury", "Treasury"]];

const watchlist = (): string[] => { try { return JSON.parse(localStorage.getItem("ps-watch") ?? "[]"); } catch { return []; } };

export default function Markets({ rows, wire, demo, title = true, limit, featured = false }: { rows: SubjectRow[]; wire: Wire | null; demo: boolean; title?: boolean; limit?: number; featured?: boolean }) {
  const [pick, setPick] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<Sort>("trending");
  const [view, setView] = useState<"grid" | "list">("grid");
  const [q, setQ] = useState("");

  const list = useMemo(() => {
    const w = watchlist();
    let out = rows.filter((r) => {
      const p = person(r.id);
      if (q && !`${r.name} ${r.ticker}`.toLowerCase().includes(q.toLowerCase())) return false;
      if (filter === "watch") return w.includes(r.id);
      if (filter === "trending") return Math.abs(r.dayChangePct) > 5;
      if (filter !== "all") return p?.category === filter;
      return true;
    });
    const key = (r: SubjectRow) => {
      const s = stats(r.id);
      return sort === "volume" ? s.vol24 : sort === "mcap" ? s.mcap : sort === "change" ? r.dayChangePct : sort === "treasury" ? r.equityUsd : s.vol24 * (1 + Math.abs(r.dayChangePct) / 20);
    };
    out = [...out].sort((a, b) => key(b) - key(a));
    return limit ? out.slice(0, limit) : out;
  }, [rows, filter, sort, q, limit]);

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const r of rows) { const k = person(r.id)?.category; if (k) c[k] = (c[k] ?? 0) + 1; }
    return c;
  }, [rows]);

  return (
    <section id="markets" className="section" aria-labelledby={title ? "mk-h" : undefined}>
      {title && (
        <div className="section-title">
          <div><h2 id="mk-h">Markets</h2><p>One official token per person. Each one funds a treasury that trades their news.</p></div>
          <DemoNote demo={demo}>Preview prices</DemoNote>
        </div>
      )}

      <div className="mk-bar">
        <div className="mk-filters" role="group" aria-label="Filter markets">
          {([["all", "All"], ["trending", "Trending"], ["watch", "Watchlist"]] as [Filter, string][]).map(([k, l]) => (
            <button key={k} aria-pressed={filter === k} onClick={() => setFilter(k)}>
              {k === "trending" && <Icon name="fire" size={13} />}{k === "watch" && <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z" /></svg>}{l}
            </button>
          ))}
          <span className="vsep" />
          {CATEGORIES.map((c) => (
            <button key={c} aria-pressed={filter === c} onClick={() => setFilter(c)}>{c}<span className="n num">{counts[c] ?? 0}</span></button>
          ))}
        </div>
        <span className="grow" />
        <label className="mk-search">
          <Icon name="search" size={15} />
          <span className="sr">Filter markets</span>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter" />
        </label>
        <label className="mk-sort">
          <span className="sr">Sort by</span>
          <select value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
            {SORTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </label>
        <div className="tf" role="tablist" aria-label="View">
          <button role="tab" aria-selected={view === "grid"} onClick={() => setView("grid")} aria-label="Grid view">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="3" y="3" width="8" height="8" rx="2" /><rect x="13" y="3" width="8" height="8" rx="2" /><rect x="3" y="13" width="8" height="8" rx="2" /><rect x="13" y="13" width="8" height="8" rx="2" /></svg>
          </button>
          <button role="tab" aria-selected={view === "list"} onClick={() => setView("list")} aria-label="List view">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16" /></svg>
          </button>
        </div>
      </div>

      {!list.length && <div className="pcard empty">{filter === "watch" ? "Your watchlist is empty. Tap the star on any token page to add it." : "Nothing matches that filter."}</div>}

      {view === "grid" ? (() => {
        const main = featured ? list.find((r) => r.id === pick) ?? list[0] : undefined;
        const rest = main ? list.filter((r) => r !== main) : list;
        return <>
          {main && <Featured rows={list} main={main} onPick={setPick} wire={wire} />}
          {main && rest.length > 0 && <div className="mk-sub"><h3>More markets</h3><span className="muted sm">{rest.length} tokens</span></div>}
          <div className="mk-grid">
            {rest.map((r, i) => <MarketCard key={r.id} r={r} wire={wire} i={i} />)}
          </div>
        </>;
      })() : list.length > 0 && (
        <div className="pcard">
          <div className="tbl-wrap">
            <table className="tbl" style={{ minWidth: 980 }}>
              <thead><tr>
                <th scope="col">#</th><th scope="col">Name</th><th scope="col" className="r">Price</th><th scope="col" className="r">24h</th>
                <th scope="col" className="r">Market cap</th><th scope="col" className="r">Volume</th><th scope="col" className="r">Treasury</th><th scope="col">7d</th><th scope="col" />
              </tr></thead>
              <tbody>
                {list.map((r, i) => {
                  const p = person(r.id);
                  const s = stats(r.id);
                  return (
                    <tr key={r.id} onClick={() => (location.hash = href.terminal(r.id))} style={{ cursor: "pointer" }}>
                      <td className="muted num">{i + 1}</td>
                      <th scope="row"><a className="rowlink" href={href.terminal(r.id)}><Avatar id={r.id} name={r.name} size={32} /><span><b style={{ display: "block" }}>{r.name}</b><span className="muted sm">${r.ticker} · {p?.category}</span></span></a></th>
                      <td className="r">{price(p?.price ?? 0)}</td>
                      <td className="r"><span className={`chg ${r.dayChangePct >= 0 ? "up" : "down"}`}>{pct(r.dayChangePct)}</span></td>
                      <td className="r">{compactUsd(s.mcap)}</td>
                      <td className="r">{compactUsd(s.vol24)}</td>
                      <td className="r">{compactUsd(r.equityUsd)}</td>
                      <td style={{ width: 120 }}><Sparkline values={candles(r.id, 42, 4 * 3600).map((c) => c.close)} width={110} height={30} /></td>
                      <td className="r"><a className="btn btn-sm" href={href.terminal(r.id)} onClick={(e) => e.stopPropagation()}>Trade</a></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}

function MarketCard({ r, wire, i }: { r: SubjectRow; wire: Wire | null; i: number }) {
  const p = person(r.id);
  const s = stats(r.id);
  const spark = useMemo(() => candles(r.id, 48, 1800).map((c) => c.close), [r.id]);
  const news = wire?.news.find((x) => x.person.id === r.id);
  const pm = wire?.markets.find((x) => x.person.id === r.id);
  const up = r.dayChangePct >= 0;
  const go = () => { location.hash = href.terminal(r.id); };
  return (
    <article className="mk" style={{ animationDelay: `${0.04 * i}s` }} onClick={go}>
      <header className="mk-h">
        <Avatar id={r.id} name={r.name} size={40} />
        <div className="mk-id">
          <a href={href.terminal(r.id)} className="mk-name" onClick={(e) => e.stopPropagation()}>{r.name}</a>
          <span className="muted sm">${r.ticker} · {p?.category}</span>
        </div>
        {r.halted && <span className="chip chip-warn" title="AI trader paused until 00:00 UTC">Paused</span>}
        <span className={`chg ${up ? "up" : "down"}`}>{pct(r.dayChangePct)}</span>
      </header>

      <div className="mk-px">
        <span className="num p">{price(p?.price ?? 0)}</span>
        <span className="muted sm num">MC {compactUsd(s.mcap)}</span>
      </div>
      <div className="mk-spark"><Sparkline values={spark} width={300} height={52} fill /></div>

      <div className="mk-sig">
        {news ? (
          <a href={news.url} target="_blank" rel="noreferrer" onClick={(e) => { e.stopPropagation(); if (e.metaKey || e.ctrlKey) return; e.preventDefault(); openStory({ kind: "news", item: news, who: news.person, more: wire?.news }); }} className="mk-line">
            <span className={`cp ${news.call ?? "watch"}`}>{news.call === "call" ? "CALL" : news.call === "put" ? "PUT" : "WATCH"}</span>
            <span className="clamp1">{news.title}</span>
          </a>
        ) : <span className="skel" style={{ height: 12, width: "80%" }} />}
        {pm && (
          <a href={pm.url} target="_blank" rel="noreferrer" onClick={(e) => { e.stopPropagation(); if (e.metaKey || e.ctrlKey) return; e.preventDefault(); openStory({ kind: "market", item: pm, who: pm.person, more: wire?.markets }); }} className="mk-line">
            <span className="pmtag">PM</span>
            <span className="clamp1">{pm.question}</span>
            <b className="num">{odds(pm.outcomes[0]?.prob ?? 0)}%</b>
          </a>
        )}
      </div>

      <div className="mk-stats">
        <div><span>Volume</span><b className="num">{compactUsd(s.vol24)}</b></div>
        <div><span>Treasury</span><b className="num">{compactUsd(r.equityUsd)}</b></div>
        <div><span>Bought back</span><b className="num">{sol(r.boughtBack24hSol)}</b></div>
      </div>

      <div className="mk-act">
        <a className="b-buy" href={href.terminal(r.id)} onClick={(e) => e.stopPropagation()}>Buy ${r.ticker}</a>
        <a className="b-sell" href={href.terminal(r.id)} onClick={(e) => e.stopPropagation()}>Sell</a>
      </div>
    </article>
  );
}

const RANGES = { "1D": [96, 900], "1W": [168, 3600], "1M": [180, 4 * 3600], "3M": [180, 12 * 3600] } as const;
type R = keyof typeof RANGES;

/** The headline market: a large chart with every treasury and news marker, plus the key numbers beside it. */
function Featured({ rows, main, onPick, wire }: { rows: SubjectRow[]; main: SubjectRow; onPick: (id: string) => void; wire: Wire | null }) {
  const [range, setRange] = useState<R>("1W");
  const p = person(main.id);
  const s = stats(main.id);
  const ks = useMemo(() => candles(main.id, RANGES[range][0], RANGES[range][1]), [main.id, range]);
  const marks = useMemo(() => {
    const r = rng(main.id + range + "feat");
    const bb = ks.filter((_, i) => i % 14 === 5).map((c) => c.time);
    const trades = ks.filter((_, i) => i > 12 && r() < 0.045).map((c, i) => ({ time: c.time, side: i % 4 === 3 ? "close" : r() > 0.4 ? "long" : "short" }));
    const demoCalls = ks.filter((_, i) => i > 8 && i < ks.length - 20 && r() < 0.035).map((c) => ({ time: c.time, call: (r() > 0.4 ? "call" : "put") as "call" | "put" }));
    const real = (wire?.news ?? []).filter((n) => n.person.id === main.id).map((n) => ({ time: Math.floor(new Date(n.publishedAt).getTime() / 1000), call: n.call }));
    return { bb, trades, calls: [...demoCalls, ...real] };
  }, [ks, main.id, range, wire]);
  const last = ks[ks.length - 1]?.close ?? p?.price ?? 0;
  const first = ks[0]?.open ?? last;
  const chg = ((last - first) / first) * 100;
  const backing = demoBacking(main.id, p?.price ?? last);
  const news = wire?.news.filter((x) => x.person.id === main.id) ?? [];
  const pms = wire?.markets.filter((x) => x.person.id === main.id) ?? [];
  const n0 = news[0], pm = pms[0];
  const up = chg >= 0;

  return (
    <div className="mkf-wrap">
      <div className="mkf-tabs" role="tablist" aria-label="Featured market">
        {rows.slice(0, 8).map((r) => (
          <button key={r.id} role="tab" aria-selected={r.id === main.id} onClick={() => onPick(r.id)}>
            <Avatar id={r.id} name={r.name} size={22} /><b>${r.ticker}</b><span className={`num ${r.dayChangePct >= 0 ? "up" : "down"}`}>{pct(r.dayChangePct)}</span>
          </button>
        ))}
      </div>
      <div className="mkf" key={main.id}>
        <div className="mkf-main">
          <div className="mkf-h">
            <Avatar id={main.id} name={main.name} size={52} />
            <div className="mkf-id">
              <div className="mkf-badges"><span className="kicker-chip"><span className="dot" />Featured market</span><span className="muted sm">{p?.category}</span></div>
              <a href={href.terminal(main.id)} className="mkf-name">{main.name} <span className="muted">${main.ticker}</span></a>
            </div>
            <div className="mkf-px">
              <span className="num">{price(last)}</span>
              <span className={`chg ${up ? "up" : "down"}`}>{pct(chg)} <small>{range}</small></span>
            </div>
          </div>
          <div className="mkf-tools">
            <div className="tf" role="tablist" aria-label="Timeframe">
              {(Object.keys(RANGES) as R[]).map((k) => <button key={k} role="tab" aria-selected={range === k} onClick={() => setRange(k)}>{k}</button>)}
            </div>
            <span className="muted sm">Treasury trades, news calls and buybacks on one chart. Click the key to filter.</span>
          </div>
          <Chart candles={ks} buybacks={marks.bb} trades={marks.trades} calls={marks.calls} floor={backing} showMarkers mode="area" />
        </div>

        <aside className="mkf-side">
          <div className="mkf-stats">
            <div><span>Market cap</span><b className="num">{compactUsd(s.mcap)}</b></div>
            <div><span>24h volume</span><b className="num">{compactUsd(s.vol24)}</b></div>
            <div><span>Treasury</span><b className="num">{compactUsd(main.equityUsd)}</b></div>
            <div><span>Backing / token</span><b className="num">{price(backing)}</b></div>
            <div><span>Bought back 24h</span><b className="num">{sol(main.boughtBack24hSol)}</b></div>
            <div><span>Holders</span><b className="num">{s.holders.toLocaleString()}</b></div>
          </div>
          <div className="mkf-floor">
            <div className="mkf-floor-h"><span>Price vs backing</span><b className={`num ${last >= backing ? "up" : "down"}`}>{last >= backing ? "+" : ""}{Math.round((last / backing - 1) * 100)}%</b></div>
            <div className="mkf-floor-bar"><i style={{ width: `${Math.min(100, (backing / last) * 100)}%` }} /><em style={{ left: `${Math.min(100, (backing / last) * 100)}%` }} /></div>
            <div className="muted sm">{last >= backing ? "Below the floor, buybacks speed up to 3×." : "Under the floor: buybacks are running faster."}</div>
          </div>
          {n0 && (
            <button type="button" className="mkf-sig" onClick={() => openStory({ kind: "news", item: n0, who: n0.person, more: news })}>
              <span className={`cp ${n0.call ?? "watch"}`}>{n0.call === "call" ? "CALL" : n0.call === "put" ? "PUT" : "WATCH"}</span>
              <span className="clamp2">{n0.title}</span>
            </button>
          )}
          {pm && (
            <button type="button" className="mkf-sig" onClick={() => openStory({ kind: "market", item: pm, who: pm.person, more: pms })}>
              <span className="pmtag">PM</span>
              <span className="clamp2">{pm.question}</span>
              <b className="num">{odds(pm.outcomes[0]?.prob ?? 0)}%</b>
            </button>
          )}
          <div className="mkf-act">
            <a className="b-buy" href={href.terminal(main.id)}>Buy ${main.ticker}</a>
            <a className="b-sell" href={href.terminal(main.id)}>Sell</a>
          </div>
          <a className="mkf-open" href={href.terminal(main.id)}>Open full terminal <Icon name="right" size={14} /></a>
        </aside>
      </div>
    </div>
  );
}
