import { useEffect, useMemo, useState } from "react";
import { fetchSubjects, type Post, type SubjectRow, type Who, type Wire } from "../api";
import { openStory } from "../Story";
import { candles, stats } from "../demo";
import Markets from "../Markets";
import { PMCard } from "./Terminal";
import { NewsLead, NewsRow } from "../News";
import { BOOT } from "../Intro";
import LiveLoop from "../LiveLoop";
import { Trending } from "../Carousel";
import { useWire, type Live } from "../hooks";
import {
  Avatar, Icon, Logo, Sparkline, ago, compactUsd, href, useNow, useReveal,
} from "../ui";

export default function Home() {
  const [rows, setRows] = useState<SubjectRow[]>([]);
  const [demo, setDemo] = useState(true);
  const wire = useWire();
  const ref = useReveal<HTMLDivElement>([rows.length, !!wire.data]);

  useEffect(() => {
    let alive = true;
    const load = () => fetchSubjects().then((s) => { if (alive) { setRows(s.data); setDemo(s.demo); } });
    load();
    const t = setInterval(load, 20_000);
    return () => { alive = false; clearInterval(t); };
  }, []);

  return (
    <div className="page" ref={ref}>
      <Hero rows={rows} wire={wire.data} demo={demo} />
      <Marquee wire={wire.data} />
      <Kpis rows={rows} wire={wire.data} />
      <Markets rows={rows} wire={wire.data} demo={demo} featured />
      <Trending wire={wire.data} />
      <How />
      <LiveWire rows={rows} wire={wire} />
    </div>
  );
}

/* ============================== HERO ============================== */

function Hero({ rows, wire }: { rows: SubjectRow[]; wire: Wire | null; demo: boolean }) {
  const words = ["Trade", "the", "people", "moving", "markets"];
  return (
    <section className="hero" aria-labelledby="hero-h">
      <div>
        <div className="kicker" style={{ animationDelay: `${BOOT + 0.05}s` }}><Logo size={34} invert /><strong>Popstocks</strong><span className="hide-xs">Attention markets</span></div>
        <h1 id="hero-h" aria-label={words.join(" ")}>
          {words.map((w, i) => <span key={w} className="w" aria-hidden="true" style={{ animationDelay: `${BOOT + 0.15 + i * 0.07}s` }}>{w}{i < words.length - 1 ? "\u00a0" : ""}</span>)}
        </h1>
        <p className="lead" style={{ animationDelay: `${BOOT + 0.55}s` }}>Every name gets one official token. Its treasury trades their news, long or short, and buys the token back with every win.</p>
        <div className="cta" style={{ animationDelay: `${BOOT + 0.7}s` }}>
          <a className="btn btn-ink" href={href.section("markets")}>Explore markets <span className="arrow-i"><Icon name="right" size={16} /></span></a>
          <a className="btn btn-ghost-ink" href={href.section("how")}>How it works</a>
        </div>
        <div className="proof" style={{ animation: "fadeUp .9s ease both", animationDelay: `${BOOT + 0.85}s` }}>
          {[["2%", "fee on every trade, paid in SOL"], ["20–70s", "between buybacks"], ["100%", "of bought tokens burned"]].map(([v, k]) => (
            <div key={k}><div className="display num pv">{v}</div><div className="pk">{k}</div></div>
          ))}
        </div>
      </div>

      <LiveLoop rows={rows} wire={wire} />
    </section>
  );
}

/* ============================== KPI BAND ============================== */

export function Kpis({ rows, wire }: { rows: SubjectRow[]; wire: Wire | null }) {
  const [extra, setExtra] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setExtra((e) => +(e + 0.3 + Math.random() * 1.2).toFixed(2)), 3200);
    return () => clearInterval(t);
  }, []);
  const tre = rows.reduce((s, r) => s + r.equityUsd, 0);
  const bought = rows.reduce((s, r) => s + r.boughtBack24hSol, 0) + extra;
  const vol = rows.reduce((s, r) => s + stats(r.id).vol24, 0);
  const calls = wire?.news.filter((n) => n.call === "call").length ?? 0;
  const puts = wire?.news.filter((n) => n.call === "put").length ?? 0;
  const items: [string, string, string, number[] | null, string?][] = [
    ["Treasuries", compactUsd(tre), `${rows.length} people`, candles("kpi-t", 30, 3600).map((c) => c.close)],
    ["24h volume", compactUsd(vol), "Preview until launch", candles("kpi-v", 30, 3600).map((c) => c.close)],
    ["Bought back today", `${bought.toFixed(1)} SOL`, "100% burned", null, "tick"],
    ["Headlines tracked", wire ? String(wire.news.length) : "—", wire ? `${calls} calls · ${puts} puts` : "Connecting…", null],
  ];
  return (
    <div className="kpis">
      {items.map(([k, v, sub, sp, t]) => (
        <div key={k} className="kpi">
          <div className="k">{k}</div>
          <div className={`v num${t ? " tick-up" : ""}`} key={t ? v : undefined}>{v}</div>
          <div className="sub">{sub}</div>
          {sp && <div className="kpi-sp"><Sparkline values={sp} width={140} height={34} /></div>}
          {k === "Headlines tracked" && wire && (
            <div className="kpi-bar"><span className="c" style={{ flex: calls || 0.01 }} /><span className="w" style={{ flex: Math.max(0.01, wire.news.length - calls - puts) }} /><span className="p" style={{ flex: puts || 0.01 }} /></div>
          )}
        </div>
      ))}
    </div>
  );
}

function Skel({ rows }: { rows: number }) {
  return <div style={{ display: "grid", gap: 12, marginTop: 6 }}>{Array.from({ length: rows }, (_, i) => <div key={i} className="skel" style={{ height: 12, width: `${90 - i * 12}%` }} />)}</div>;
}

/* ============================== HOW ============================== */

function How() {
  const steps: [string, string, string, string][] = [
    ["news", "You trade $ELON", "Buy or sell in the Raydium pool. Every trade pays 2%, in SOL.", "fees"],
    ["vault", "60% funds his treasury", "Our 1.75% is split 60 / 20 / 20: treasury, locked pool liquidity, platform.", "fees"],
    ["pulse", "The AI trades his news", "Long on good headlines, short on bad, on Hyperliquid. Hard limits on every trade.", "ai-trader"],
    ["fire", "Wins buy $ELON back", "40% of every profit buys instantly. A drip buys every 20–70s. All of it is burned.", "buybacks"],
  ];
  return (
    <section id="how" className="section" aria-labelledby="how-h">
      <div className="section-title"><div><h2 id="how-h">How it works</h2><p>Same loop for every person. Elon is the example.</p></div><a className="btn btn-sm" href={href.docs("how-it-works")}>Read the docs <Icon name="right" size={14} /></a></div>
      <ol className="steps">
        {steps.map(([ic, t, b, doc], i) => (
          <li key={t} className="step">
            <div className="step-top"><span className="step-i"><Icon name={ic} size={16} /></span><span className="step-n num">0{i + 1}</span></div>
            <h3>{t}</h3>
            <p>{b}</p>
            <a href={href.docs(doc)} className="step-l">Learn more <Icon name="right" size={12} /></a>
          </li>
        ))}
      </ol>
    </section>
  );
}

/* ============================== LIVE WIRE ============================== */

function LiveWire({ rows, wire }: { rows: SubjectRow[]; wire: Live<Wire> }) {
  const [who, setWho] = useState<string | null>(null);
  const now = useNow(10_000);
  const w = wire.data;
  const f = <T extends { person: Who }>(xs: T[]) => (who ? xs.filter((x) => x.person.id === who) : xs);

  return (
    <section id="wire" className="section" aria-labelledby="wire-h">
      <div className="section-title reveal">
        <div><div className="kicker-chip"><span className="dot" />Real-time</div><h2 id="wire-h">Live wire</h2><p>What every trader is reading right now: news, odds and posts.</p></div>
        <span className="pill pill-up"><span className="dot dot-live" />{w ? `Updated ${ago(w.at, now)}` : "Connecting…"}</span>
      </div>
      <div className="chips reveal" style={{ marginBottom: 16 }} role="group" aria-label="Filter by person">
        <button aria-pressed={who === null} onClick={() => setWho(null)}>Everyone</button>
        {rows.map((r) => <button key={r.id} aria-pressed={who === r.id} onClick={() => setWho(r.id)}>${r.ticker}</button>)}
      </div>

      {wire.failed && !w && <div className="card empty">Live feeds are reconnecting. Try again in a minute.</div>}

      <div className="wire">
        <div className="card spot reveal d1">
          <div className="card-head"><h3><span className="ico-sq"><Icon name="news" size={14} /></span>News</h3><span className="muted" style={{ fontSize: 13 }}>Google · Bing News</span></div>
          {w && f(w.news)[0] ? (() => {
            const list = f(w.news);
            // Lead with the newest story that has a picture (from the top few).
            const li = Math.max(0, list.slice(0, 8).findIndex((n) => !!n.image));
            const lead = list[li]!;
            const rest = list.filter((_, i) => i !== li).slice(0, 23);
            return (
              <div className="wire-news" aria-live="polite">
                <NewsLead n={lead} who={lead.person} now={now} more={w.news} />
                <ul className="list scroll">
                  {rest.map((n, i) => <li key={`${n.url}${i}`}><NewsRow n={n} who={n.person} now={now} more={w.news} /></li>)}
                </ul>
              </div>
            );
          })() : (
            <ul className="list"><li>{w ? <span className="empty">No headlines in the last two days.</span> : <Skel rows={6} />}</li></ul>
          )}
        </div>

        <div className="card spot reveal d2">
          <div className="card-head"><h3><span className="ico-sq"><Icon name="chart" size={14} /></span>Polymarket</h3><span className="muted" style={{ fontSize: 13 }}>Live odds</span></div>
          <ul className="list scroll">
            {w ? f(w.markets).map((m, i) => (
              <li key={i} className="pm-li"><PMCard m={m} who={`$${m.person.ticker}`} person={m.person} more={w.markets} /></li>
            )) : <li><Skel rows={6} /></li>}
            {w && !f(w.markets).length && <li className="empty">No open markets right now.</li>}
          </ul>
        </div>

        <div className="card spot reveal d3">
          <div className="card-head"><h3><span className="ico-sq"><Icon name="xlogo" size={13} /></span>Posts on X</h3><span className="muted" style={{ fontSize: 13 }}>{w?.xEnabled ? "Live" : "Not connected"}</span></div>
          <ul className="list scroll">
            {w?.xEnabled ? f(w.posts).map((p) => <li key={p.id}><PostCard p={p} who={p.person} now={now} more={w.posts} /></li>) : w ? (
              <li className="empty"><Icon name="xlogo" size={26} /><div style={{ marginTop: 10 }}>The X feed switches on when an X API key is added to the server.</div></li>
            ) : <li><Skel rows={6} /></li>}
            {w?.xEnabled && !f(w.posts).length && <li className="empty">No posts in the last week.</li>}
          </ul>
        </div>
      </div>
    </section>
  );
}

function PostCard({ p, who, now, compact, more }: { p: Post; who: Who; now: number; compact?: boolean; more?: Post[] }) {
  return (
    <a href={p.url} target="_blank" rel="noreferrer" style={{ display: "block" }} onClick={(e) => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); openStory({ kind: "post", item: p, who, more }); }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        {p.avatar ? <img src={p.avatar} alt="" width={28} height={28} style={{ borderRadius: "50%" }} /> : <Avatar id={who.id} name={who.name} size={28} />}
        <div style={{ lineHeight: 1.2, minWidth: 0 }}>
          <div style={{ fontWeight: 600, fontSize: 14 }} className="clamp1">{p.author}</div>
          <div className="muted" style={{ fontSize: 12 }}>@{p.handle} · {ago(p.createdAt, now)}</div>
        </div>
      </div>
      <div className={compact ? "clamp3" : undefined} style={{ marginTop: 8, fontSize: 14, whiteSpace: "pre-wrap" }}>{p.text}</div>
      {!compact && <div className="muted num" style={{ fontSize: 12, marginTop: 8 }}>{p.likes.toLocaleString()} likes · {p.reposts.toLocaleString()} reposts</div>}
    </a>
  );
}

/* ============================== MARQUEE + helpers ============================== */

function Marquee({ wire }: { wire: Wire | null }) {
  const now = useNow(30_000);
  const items = wire?.news.slice(0, 16) ?? [];
  const label = <span className="flag"><span className="dot" />BREAKING</span>;
  if (!items.length) return <div className="breaking" aria-hidden="true">{label}<div className="viewport"><div className="skel" style={{ height: 12, width: "60%", marginLeft: 28 }} /></div></div>;
  const loop = [...items, ...items];
  return (
    <div className="breaking" aria-label="Breaking headlines">
      {label}
      <div className="viewport">
        <div className="track">
          {loop.map((n, i) => {
            const c = n.call ?? "watch";
            return (
              <a key={i} className="item" href={n.url} target="_blank" rel="noreferrer" onClick={(e) => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); openStory({ kind: "news", item: n, who: n.person, more: items }); }} aria-hidden={i >= items.length ? true : undefined} tabIndex={i >= items.length ? -1 : undefined}>
                <span className={`cp ${c}`}>{c === "call" ? "CALL ▲" : c === "put" ? "PUT ▼" : "WATCH"}</span>
                <span className="t">${n.person.ticker}</span>
                <span className="h">{n.title}</span>
                <span className="src">{n.source} · {ago(n.publishedAt, now)}</span>
                {n.breaking && <span className="new">NEW</span>}
              </a>
            );
          })}
        </div>
      </div>
    </div>
  );
}

