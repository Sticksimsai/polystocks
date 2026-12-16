import { useMemo, useState } from "react";
import type { SubjectRow, Wire } from "./api";
import { CATEGORIES, candles, person, stats, type Category } from "./demo";
import { FUND_ID } from "./lib/fund";
import { Avatar, DemoNote, Icon, Sparkline, compactUsd, href, pct, price, sol } from "./ui";

type Filter = "all" | "trending" | "watch" | Category;
type Sort = "trending" | "volume" | "mcap" | "change" | "treasury";
const SORTS: [Sort, string][] = [["trending", "Trending"], ["volume", "24h volume"], ["mcap", "Market cap"], ["change", "24h change"], ["treasury", "Treasury"]];

const watchlist = (): string[] => { try { return JSON.parse(localStorage.getItem("ps-watch") ?? "[]"); } catch { return []; } };

export default function Markets({ rows, wire, demo, title = true, limit }: { rows: SubjectRow[]; wire: Wire | null; demo: boolean; title?: boolean; limit?: number }) {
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
    out = [...out].sort((a, b) => (a.id === FUND_ID ? -1 : b.id === FUND_ID ? 1 : key(b) - key(a)));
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

      {view === "grid" ? (
        <div className="mk-grid">
          {list.map((r, i) => <MarketCard key={r.id} r={r} wire={wire} i={i} />)}
        </div>
      ) : list.length > 0 && (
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
  const isFund = r.id === FUND_ID;
  const go = () => { location.hash = href.terminal(r.id); };
  return (
    <article className={`mk${isFund ? " mk-fund" : " mk-soon"}`} style={{ animationDelay: `${0.04 * i}s` }} onClick={go}>
      <header className="mk-h">
        <Avatar id={r.id} name={r.name} size={40} />
        <div className="mk-id">
          <a href={href.terminal(r.id)} className="mk-name" onClick={(e) => e.stopPropagation()}>{r.name}</a>
          <span className="muted sm">${r.ticker} · {p?.category}</span>
        </div>
        {isFund ? <span className="chip chip-blue"><span className="dot dot-live" />First fund</span> : <span className="soon">Coming soon</span>}
        <span className={`chg ${up ? "up" : "down"}`}>{pct(r.dayChangePct)}</span>
      </header>

      <div className="mk-px">
        <span className="num p">{price(p?.price ?? 0)}</span>
        <span className="muted sm num">MC {compactUsd(s.mcap)}</span>
      </div>
      <div className="mk-spark"><Sparkline values={spark} width={300} height={52} fill /></div>

      <div className="mk-sig">
        {news ? (
          <a href={news.url} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="mk-line">
            <span className={`cp ${news.call ?? "watch"}`}>{news.call === "call" ? "CALL" : news.call === "put" ? "PUT" : "WATCH"}</span>
            <span className="clamp1">{news.title}</span>
          </a>
        ) : <span className="skel" style={{ height: 12, width: "80%" }} />}
        {pm && (
          <a href={pm.url} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="mk-line">
            <span className="pmtag">PM</span>
            <span className="clamp1">{pm.question}</span>
            <b className="num">{Math.round((pm.outcomes[0]?.prob ?? 0) * 100)}%</b>
          </a>
        )}
      </div>

      <div className="mk-stats">
        <div><span>Volume</span><b className="num">{compactUsd(s.vol24)}</b></div>
        <div><span>Treasury</span><b className="num">{compactUsd(r.equityUsd)}</b></div>
        <div><span>Bought back</span><b className="num">{sol(r.boughtBack24hSol)}</b></div>
      </div>

      {isFund ? (
        <div className="mk-act">
          <a className="b-buy" href={href.terminal(r.id)} onClick={(e) => e.stopPropagation()}>Buy ${r.ticker}</a>
          <a className="b-sell" href={href.terminal(r.id)} onClick={(e) => e.stopPropagation()}>Sell</a>
        </div>
      ) : (
        <div className="mk-act one"><a className="b-soon" href={href.terminal(r.id)} onClick={(e) => e.stopPropagation()}>Preview the fund</a></div>
      )}
    </article>
  );
}
