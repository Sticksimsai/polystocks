import { useEffect, useMemo, useState } from "react";
import { fetchSubjects, type Post, type SubjectRow, type Who, type Wire } from "../api";
import { candles, stats } from "../demo";
import { FUND_ID, fetchFund, feeParts, impactPct, prelaunchFund, type Fund } from "../lib/fund";
import { PMCard } from "./Terminal";
import { BOOT } from "../Intro";
import LiveLoop from "../LiveLoop";
import { useWire, type Live } from "../hooks";
import {
  Avatar, Icon, Sparkline, ago, compactUsd, href, price, usd, useNow, useReveal,
} from "../ui";

export default function Home() {
  const [rows, setRows] = useState<SubjectRow[]>([]);
  const [fund, setFund] = useState<Fund>(prelaunchFund());
  const wire = useWire();
  const ref = useReveal<HTMLDivElement>([rows.length, !!wire.data, fund.status]);

  useEffect(() => {
    let alive = true;
    const load = () => {
      fetchSubjects().then((s) => { if (alive) setRows(s.data); });
      fetchFund().then((f) => { if (alive) setFund(f.data); });
    };
    load();
    const t = setInterval(load, 20_000);
    return () => { alive = false; clearInterval(t); };
  }, []);

  const elonOnly = useMemo(() => rows.filter((r) => r.id === FUND_ID), [rows]);
  const elonWire = useMemo<Wire | null>(() => wire.data ? {
    ...wire.data,
    news: wire.data.news.filter((n) => n.person.id === FUND_ID),
    markets: wire.data.markets.filter((m) => m.person.id === FUND_ID),
    posts: wire.data.posts.filter((p) => p.person.id === FUND_ID),
  } : null, [wire.data]);

  return (
    <div className="page" ref={ref}>
      <FundHero fund={fund} rows={elonOnly} wire={elonWire} />
      <Marquee wire={elonWire} />
      <FeeSplit fund={fund} />
      <Floor fund={fund} />
      <Impact fund={fund} />
      <LiveWire rows={elonOnly} wire={{ ...wire, data: elonWire }} only />
      <NextFunds rows={rows} wire={wire.data} />
    </div>
  );
}

/* ============================== HERO ============================== */

function FundHero({ fund, rows, wire }: { fund: Fund; rows: SubjectRow[]; wire: Wire | null }) {
  const live = fund.status === "live";
  const parts = feeParts(fund.mechanics);
  const stats: [string, string, string?][] = live ? [
    ["Price", fund.price ? price(fund.price.usd) : "—"],
    ["Backing / token", fund.backing ? price(fund.backing.perTokenUsd) : "—", fund.backing?.belowFloor ? "Below floor: buying ×3" : "Treasury ÷ supply"],
    ["Pool liquidity", fund.pool ? compactUsd(fund.pool.liquidityUsd) : "—", fund.liquidityAdded ? `${fund.liquidityAdded.sol.toFixed(2)} SOL added, locked` : undefined],
    ["Treasury", fund.treasury ? compactUsd(fund.treasury.equityUsd) : "—"],
    ["Burned", fund.burned != null && fund.supply ? `${((fund.burned / fund.supply) * 100).toFixed(2)}%` : "—"],
    ["Fees collected", fund.feesLifetimeSol ? `${fund.feesLifetimeSol.total.toFixed(2)} SOL` : "—"],
  ] : [
    ["Starting pool", `$${fund.plannedSeedUsd ?? 500}`, "Locked forever"],
    ["Fee per trade", `${parts.total}%`, "Paid in SOL"],
    ["To the treasury", `${parts.treasury}%`, "Trades the news"],
    ["Into the pool", `${parts.pool}%`, "Deeper every day"],
    ["Team tokens", "0", "100% in the pool"],
    ["Buybacks", `${fund.mechanics.drip.minSec}–${fund.mechanics.drip.maxSec}s`, "All burned"],
  ];
  const h1a = ["Trade", "the", "news."];
  const h1b = ["Own", "the", "fund."];
  return (
    <section className="fh" aria-labelledby="fh-h">
      <div className="fh-glow" aria-hidden="true" />
      <div className="fh-copy">
        <a className="fh-pill" href={href.terminal(FUND_ID)} style={{ animationDelay: `${BOOT + 0.05}s` }}>
          <span className={`dot ${live ? "dot-live" : ""}`} />{live ? "$ELON is live" : "First fund: $ELON"}<span className="sep" />{live ? "Trade now" : "Launching soon"}<Icon name="right" size={13} />
        </a>
        <h1 id="fh-h" aria-label="Trade the news. Own the fund.">
          <span className="ln">{h1a.map((w, i) => <span key={i} className="w" aria-hidden="true" style={{ animationDelay: `${BOOT + 0.12 + i * 0.07}s` }}>{w}&nbsp;</span>)}</span>
          <span className="ln grad">{h1b.map((w, i) => <span key={i} className="w" aria-hidden="true" style={{ animationDelay: `${BOOT + 0.34 + i * 0.07}s` }}>{w}{i < 2 ? "\u00a0" : ""}</span>)}</span>
        </h1>
        <p className="lead" style={{ animationDelay: `${BOOT + 0.55}s` }}>
          $ELON is a token backed by a treasury that trades Elon Musk's headlines. Every trade pays {parts.total}%. That money trades the news, deepens the pool and buys $ELON back.
        </p>
        <div className="cta" style={{ animationDelay: `${BOOT + 0.68}s` }}>
          <a className="btn btn-blue" href={href.terminal(FUND_ID)}>{live ? "Buy $ELON" : "View the fund"}<span className="arrow-i"><Icon name="right" size={16} /></span></a>
          <a className="btn btn-glass" href="#/home/split">How the money moves</a>
        </div>
      </div>

      <div className="stage" style={{ animationDelay: `${BOOT + 0.45}s` }}>
        <div className="stage-grid" aria-hidden="true" />
        <div className="stage-in"><LiveLoop rows={rows} wire={wire} /></div>
      </div>

      <div className="fh-stats" role="list">
        {stats.map(([k, v, sub], i) => (
          <div key={k} className="fs" role="listitem" style={{ animationDelay: `${BOOT + 0.8 + i * 0.05}s` }}>
            <div className="k">{k}</div><div className="v num">{v}</div>{sub && <div className="s">{sub}</div>}
          </div>
        ))}
        {!live && <span className="fh-note">Planned launch settings. Live numbers appear once $ELON trades.</span>}
      </div>
    </section>
  );
}

/* ============================== WHERE THE 2% GOES ============================== */

const VOLS = [1_000, 2_500, 5_000, 10_000, 25_000, 50_000, 100_000, 250_000, 500_000, 1_000_000];

function FeeSplit({ fund }: { fund: Fund }) {
  const p = feeParts(fund.mechanics);
  const [vi, setVi] = useState(3);
  const vol = VOLS[vi]!;
  const day = (pct: number) => (vol * pct) / 100;
  const segs: [string, number, string, string][] = [
    ["Treasury", p.treasury, "seg-t", "Trades Elon's news on Hyperliquid. 40% of every win buys $ELON back and burns it."],
    ["Pool", p.pool, "seg-p", "Swapped half to $ELON, added to the pool and locked forever. The price gets steadier."],
    ["Platform", p.platform, "seg-x", "Keeps the lights on."],
    ["Raydium", p.raydium, "seg-r", "Raydium's trade fee. Most of it goes to the pool's liquidity, which is ours and locked, so it compounds back in."],
  ];
  return (
    <section id="split" className="section" aria-labelledby="split-h">
      <div className="section-title reveal">
        <div><div className="kicker-chip"><span className="dot" />The mechanics</div><h2 id="split-h">Where every {p.total}% goes</h2><p>Every buy and every sell pays the same fee, collected in SOL every minute. Nothing is ever sold to pay it.</p></div>
        <a className="btn btn-sm" href={href.docs("fees")}>Fee docs <Icon name="right" size={14} /></a>
      </div>

      <div className="split reveal">
        <div className="split-bar" aria-label="Fee split">
          {segs.map(([k, v, c], i) => (
            <div key={k} className={`sb ${c}`} style={{ flexGrow: v, animationDelay: `${0.1 + i * 0.1}s` }}>
              <b className="num">{v}%</b><span>{k}</span>
            </div>
          ))}
        </div>
        <div className="split-grid">
          {segs.map(([k, v, c, d]) => (
            <div key={k} className="sg">
              <div className="sg-h"><i className={c} /><b>{k}</b><span className="num muted">{v}% of each trade</span></div>
              <p>{d}</p>
              <div className="sg-v"><span className="num">{usd(day(v), 0)}</span><span className="muted"> / day</span></div>
            </div>
          ))}
        </div>
        <div className="calc">
          <label htmlFor="vol">If $ELON trades <b className="num">{compactUsd(vol)}</b> a day</label>
          <input id="vol" type="range" min={0} max={VOLS.length - 1} step={1} value={vi} onChange={(e) => setVi(Number(e.target.value))} />
          <div className="calc-out">
            <div><span className="muted">Treasury, per year</span><b className="num">{compactUsd(day(p.treasury) * 365)}</b></div>
            <div><span className="muted">Added to the pool in 30 days</span><b className="num">{compactUsd(day(p.pool) * 30 + day(p.raydium) * 0.84 * 30)}</b></div>
            <div><span className="muted">Platform, per year</span><b className="num">{compactUsd(day(p.platform) * 365)}</b></div>
          </div>
          <div className="muted sm">Illustration. Real fees depend on real volume. The pool figure includes the locked LP's share of Raydium's fee.</div>
        </div>
      </div>
    </section>
  );
}

/* ============================== BACKING FLOOR ============================== */

function Floor({ fund }: { fund: Fund }) {
  const m = fund.mechanics;
  const live = fund.status === "live" && fund.backing && fund.price;
  // Illustrative path: price wanders, backing steps up with every burn and profit.
  const W = 640, H = 240;
  const pts = useMemo(() => {
    const out: { x: number; p: number; b: number }[] = [];
    let p = 0.62, b = 0.3;
    for (let i = 0; i <= 60; i++) {
      const t = i / 60;
      p += Math.sin(i * 0.55) * 0.035 + (i > 22 && i < 34 ? -0.045 : 0.012) + Math.cos(i * 1.7) * 0.012;
      if (i % 6 === 0) b += 0.022;
      out.push({ x: t * W, p: Math.max(0.12, Math.min(0.95, p)), b });
    }
    return out;
  }, []);
  const y = (v: number) => H - v * H;
  const line = (k: "p" | "b") => pts.map((q, i) => `${i ? "L" : "M"}${q.x.toFixed(1)},${y(q[k]).toFixed(1)}`).join(" ");
  const under = pts.filter((q) => q.p < q.b);
  return (
    <section id="floor" className="section" aria-labelledby="floor-h">
      <div className="floor reveal">
        <div className="floor-copy">
          <div className="kicker-chip"><span className="dot" />Backing floor</div>
          <h2 id="floor-h">The treasury defends a floor</h2>
          <p>We publish one number all the time: <b>backing per token</b>, which is the treasury's value divided by every $ELON that still exists.</p>
          <ul className="ticks">
            <li><b>Below the floor, buybacks speed up.</b> The drip buys up to ×{m.floor.maxMultiplier} harder, reaching full speed {m.floor.fullDiscountBps / 100}% under backing.</li>
            <li><b>Below the floor, every profit buys back.</b> Above it, half of each locked profit goes into the pool instead.</li>
            <li><b>Every burn lifts the floor.</b> Fewer tokens share the same treasury.</li>
          </ul>
          <div className="floor-now">
            {live ? (
              <>
                <div><span className="muted sm">Price</span><b className="num">{price(fund.price!.usd)}</b></div>
                <div><span className="muted sm">Backing</span><b className="num">{price(fund.backing!.perTokenUsd)}</b></div>
                <div><span className="muted sm">Status</span><b className={fund.backing!.belowFloor ? "up" : ""}>{fund.backing!.belowFloor ? "Defending" : "Above floor"}</b></div>
              </>
            ) : <span className="muted sm">Live once $ELON launches. Holders have no claim on the treasury; the floor is a target it defends, not a redemption price.</span>}
          </div>
        </div>
        <div className="floor-viz" aria-label="Illustration: price moving around a rising backing line">
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
            <defs>
              <linearGradient id="fpg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#5092CC" stopOpacity=".35" /><stop offset="1" stopColor="#5092CC" stopOpacity="0" /></linearGradient>
            </defs>
            {under.map((q) => <rect key={q.x} x={q.x - 5} y={0} width={10} height={H} className="fz" />)}
            <path d={`${line("p")} L${W},${H} L0,${H} Z`} fill="url(#fpg)" />
            <path d={line("b")} className="fb" />
            <path d={line("p")} className="fp" pathLength={1} />
          </svg>
          <div className="fv-k"><span><i className="k-p" />Price</span><span><i className="k-b" />Backing per token</span><span><i className="k-z" />Buying ×{m.floor.maxMultiplier}</span></div>
          <div className="fv-note">Illustration</div>
        </div>
      </div>
    </section>
  );
}

/* ============================== PRICE IMPACT ============================== */

const BUYS = [10, 25, 50, 100, 250, 500, 1000, 2500, 5000];

function Impact({ fund }: { fund: Fund }) {
  const [bi, setBi] = useState(3);
  const buy = BUYS[bi]!;
  const sideUsd = fund.pool ? fund.pool.liquidityUsd / 2 : fund.plannedSeedUsd ?? 500;
  const rows: [string, number][] = [
    [fund.pool ? "Pool today" : "At launch", sideUsd],
    ["After ~$5k added", sideUsd + 5_000],
    ["After ~$50k added", sideUsd + 50_000],
  ];
  return (
    <section id="impact" className="section" aria-labelledby="imp-h">
      <div className="section-title reveal">
        <div><div className="kicker-chip"><span className="dot" />Honest numbers</div><h2 id="imp-h">Why the pool has to get deeper</h2><p>$ELON starts with a small pool, so early trades move the price a lot. Fees and profits deepen it, and that liquidity is locked for good.</p></div>
      </div>
      <div className="impact reveal">
        <label htmlFor="buy">A <b className="num">{usd(buy, 0)}</b> buy moves the price by…</label>
        <input id="buy" type="range" min={0} max={BUYS.length - 1} value={bi} onChange={(e) => setBi(Number(e.target.value))} />
        <div className="imp-rows">
          {rows.map(([k, side]) => {
            const pct = impactPct(buy, side);
            const moved = ((side + buy) ** 2 / side ** 2 - 1) * 100; // price change after the buy
            return (
              <div key={k} className="ir">
                <div className="ir-k"><b>{k}</b><span className="muted sm num">{compactUsd(side * 2)} pool</span></div>
                <div className="ir-bar"><span style={{ width: `${Math.min(100, moved)}%` }} /></div>
                <div className="ir-v num">+{moved < 10 ? moved.toFixed(1) : Math.round(moved)}%<span className="muted sm"> · you pay {pct.toFixed(1)}% over spot</span></div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

/* ============================== NEXT FUNDS ============================== */

function NextFunds({ rows, wire }: { rows: SubjectRow[]; wire: Wire | null }) {
  const next = rows.filter((r) => r.id !== FUND_ID);
  if (!next.length) return null;
  return (
    <section id="next" className="section" aria-labelledby="next-h">
      <div className="section-title reveal"><div><h2 id="next-h">Next funds</h2><p>One at a time. Each gets its own pool, its own treasury and its own floor.</p></div><a className="btn btn-sm" href={href.markets}>All markets <Icon name="right" size={14} /></a></div>
      <div className="next reveal">
        {next.map((r) => {
          const n = wire?.news.find((x) => x.person.id === r.id);
          return (
            <a key={r.id} className="nf" href={href.terminal(r.id)}>
              <Avatar id={r.id} name={r.name} size={40} />
              <div className="nf-b"><b>{r.name}</b><span className="muted sm">${r.ticker}</span></div>
              <span className="soon">Coming soon</span>
              {n && <div className="nf-n clamp2"><span className={`cp ${n.call ?? "watch"}`}>{n.call === "call" ? "CALL" : n.call === "put" ? "PUT" : "WATCH"}</span> {n.title}</div>}
            </a>
          );
        })}
      </div>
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

/* ============================== LIVE WIRE ============================== */

function LiveWire({ rows, wire, only }: { rows: SubjectRow[]; wire: Live<Wire>; only?: boolean }) {
  const [who, setWho] = useState<string | null>(null);
  const now = useNow(10_000);
  const w = wire.data;
  const f = <T extends { person: Who }>(xs: T[]) => (who ? xs.filter((x) => x.person.id === who) : xs);

  return (
    <section id="wire" className="section" aria-labelledby="wire-h">
      <div className="section-title reveal">
        <div><div className="kicker-chip"><span className="dot" />Real-time</div><h2 id="wire-h">{only ? "What the treasury is reading" : "Live wire"}</h2><p>{only ? "Elon's headlines, Polymarket odds and posts. The AI checks them every 90 seconds." : "What every trader is reading right now: news, odds and posts."}</p></div>
        <span className="pill pill-up"><span className="dot dot-live" />{w ? `Updated ${ago(w.at, now)}` : "Connecting…"}</span>
      </div>
      {!only && <div className="chips reveal" style={{ marginBottom: 16 }} role="group" aria-label="Filter by person">
        <button aria-pressed={who === null} onClick={() => setWho(null)}>Everyone</button>
        {rows.map((r) => <button key={r.id} aria-pressed={who === r.id} onClick={() => setWho(r.id)}>${r.ticker}</button>)}
      </div>}

      {wire.failed && !w && <div className="card empty">Live feeds are reconnecting. Try again in a minute.</div>}

      <div className="wire">
        <div className="card spot reveal d1">
          <div className="card-head"><h3><span className="ico-sq"><Icon name="news" size={14} /></span>News</h3><span className="muted" style={{ fontSize: 13 }}>Google News</span></div>
          <ul className="list scroll" aria-live="polite">
            {w ? f(w.news).slice(0, 20).map((n, i) => (
              <li key={i}>
                <a href={n.url} target="_blank" rel="noreferrer" style={{ display: "block" }}>
                  <div className="who"><Avatar id={n.person.id} name={n.person.name} size={18} />${n.person.ticker} · {n.source} · {ago(n.publishedAt, now)}{n.breaking && <span className="cp put" style={{ marginLeft: 4 }}>BREAKING</span>}</div>
                  <div className="hl" style={{ marginTop: 4, fontWeight: 500 }}><span className={`cp ${n.call ?? "watch"}`} style={{ marginRight: 8 }}>{n.call === "call" ? "CALL ▲" : n.call === "put" ? "PUT ▼" : "WATCH"}</span>{n.title}</div>
                </a>
              </li>
            )) : <li><Skel rows={6} /></li>}
            {w && !f(w.news).length && <li className="empty">No headlines in the last two days.</li>}
          </ul>
        </div>

        <div className="card spot reveal d2">
          <div className="card-head"><h3><span className="ico-sq"><Icon name="chart" size={14} /></span>Polymarket</h3><span className="muted" style={{ fontSize: 13 }}>Live odds</span></div>
          <ul className="list scroll">
            {w ? f(w.markets).map((m, i) => (
              <li key={i} className="pm-li"><PMCard m={m} who={`$${m.person.ticker}`} /></li>
            )) : <li><Skel rows={6} /></li>}
            {w && !f(w.markets).length && <li className="empty">No open markets right now.</li>}
          </ul>
        </div>

        <div className="card spot reveal d3">
          <div className="card-head"><h3><span className="ico-sq"><Icon name="xlogo" size={13} /></span>Posts on X</h3><span className="muted" style={{ fontSize: 13 }}>{w?.xEnabled ? "Live" : "Not connected"}</span></div>
          <ul className="list scroll">
            {w?.xEnabled ? f(w.posts).map((p) => <li key={p.id}><PostCard p={p} who={p.person} now={now} /></li>) : w ? (
              <li className="empty"><Icon name="xlogo" size={26} /><div style={{ marginTop: 10 }}>The X feed switches on when an X API key is added to the server.</div></li>
            ) : <li><Skel rows={6} /></li>}
            {w?.xEnabled && !f(w.posts).length && <li className="empty">No posts in the last week.</li>}
          </ul>
        </div>
      </div>
    </section>
  );
}

function PostCard({ p, who, now, compact }: { p: Post; who: Who; now: number; compact?: boolean }) {
  return (
    <a href={p.url} target="_blank" rel="noreferrer" style={{ display: "block" }}>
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
              <a key={i} className="item" href={n.url} target="_blank" rel="noreferrer" aria-hidden={i >= items.length ? true : undefined} tabIndex={i >= items.length ? -1 : undefined}>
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

