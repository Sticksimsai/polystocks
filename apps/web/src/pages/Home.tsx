import { useEffect, useMemo, useState } from "react";
import { fetchSubjects, type PMarket, type Post, type SubjectRow, type Who, type Wire } from "../api";
import { candles, demoTrades, person, rng } from "../demo";
import { useWire, type Live } from "../hooks";
import {
  Avatar, DemoNote, Icon, Logo, Sparkline, ago, compactUsd, href, pct, price, signedUsd, sol, usd, useNow, useReveal,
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
      <Features rows={rows} wire={wire} />
      <Markets rows={rows} wire={wire.data} demo={demo} />
      <How />
      <LiveWire rows={rows} wire={wire} />
      <footer className="footer">
        <span>© Polystocks · one official token per person · fees fund each person's treasury</span>
        <span>Tokens are not shares and give no claim on any person or company. Trading is risky.</span>
      </footer>
    </div>
  );
}

/* ============================== HERO ============================== */

function Hero({ rows, wire, demo }: { rows: SubjectRow[]; wire: Wire | null; demo: boolean }) {
  const people = rows.slice(0, 3);
  const [tab, setTab] = useState(0);
  const [toast, setToast] = useState<{ key: number; sol: number } | null>(null);
  const [paused, setPaused] = useState(false);
  const cur = people[tab % Math.max(1, people.length)];
  const p = cur ? person(cur.id) : undefined;

  useEffect(() => {
    if (paused || people.length < 2) return;
    const t = setInterval(() => setTab((x) => (x + 1) % people.length), 9000);
    return () => clearInterval(t);
  }, [paused, people.length]);

  useEffect(() => {
    const r = rng(String(Date.now()));
    const fire = () => setToast({ key: Date.now(), sol: +(0.6 + r() * 1.6).toFixed(2) });
    const first = setTimeout(fire, 1400);
    const t = setInterval(fire, 4200);
    return () => { clearTimeout(first); clearInterval(t); };
  }, [cur?.id]);

  // Preview price ticks with a flash, until the price indexer ships.
  const [tickPx, setTickPx] = useState<{ v: number; dir: "up" | "down" | null }>({ v: 0, dir: null });
  const base = p?.price ?? 0.01;
  useEffect(() => {
    setTickPx({ v: base, dir: null });
    const t = setInterval(() => setTickPx((o) => {
      const v = Math.max(base * 0.97, Math.min(base * 1.03, (o.v || base) * (1 + (Math.random() - 0.47) * 0.006)));
      return { v, dir: v >= (o.v || base) ? "up" : "down" };
    }), 2200);
    return () => clearInterval(t);
  }, [base]);

  const headline = wire?.news.find((n) => n.person.id === cur?.id);
  const market = wire?.markets.find((m) => m.person.id === cur?.id);
  const top = market?.outcomes[0];
  const go = () => { if (cur) location.hash = href.terminal(cur.id); };

  return (
    <section className="hero" aria-labelledby="hero-h">
      <span className="blob b1" aria-hidden="true" /><span className="blob b2" aria-hidden="true" /><span className="blob b3" aria-hidden="true" />
      <span className="grain" aria-hidden="true" />
      <div>
        <div className="kicker"><Logo size={34} invert /><strong>Polystocks</strong><span className="hide-xs">Attention markets</span></div>
        <h1 id="hero-h" aria-label="Trade the people moving markets">
          {["Trade", "the", "people"].map((w, i) => <span key={w} className="w" aria-hidden="true" style={{ animationDelay: `${0.1 + i * 0.08}s` }}>{w}&nbsp;</span>)}
          <span className="mark" aria-hidden="true">
            {["moving", "markets"].map((w, i) => <span key={w} className="w" style={{ animationDelay: `${0.36 + i * 0.08}s` }}>{w}{i === 0 ? "\u00a0" : ""}</span>)}
          </span>
        </h1>
        <p className="lead">Every name gets one official token. Its treasury trades their news, long or short, and buys the token back with every win.</p>
        <div className="cta">
          <a className="btn btn-ink" href={href.section("markets")}>Explore markets</a>
          <a className="btn btn-ghost-ink" href={href.section("how")}>How it works</a>
        </div>
      </div>

      <div className="vrule" aria-hidden="true" />

      <div className="compare">
        <div className="k">Most memecoins, back to holders</div>
        <div className="old" aria-label="0 percent, crossed out">0%</div>
        <div className="k">Polystocks</div>
        <div className="new">80%</div>
        <div className="k" style={{ marginTop: 6 }}>of every fee works for holders</div>
      </div>

      <div style={{ position: "relative" }} onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
        <div className="panel" aria-label="Live token panel">
          <div className="panel-tabs" role="tablist" aria-label="Choose a person">
            <Logo size={24} />
            {people.map((r, i) => (
              <button key={r.id} role="tab" aria-selected={i === tab} onClick={() => setTab(i)}>${r.ticker}</button>
            ))}
            <span className="grow" />
            <span className="pill pill-up hide-xs"><span className="dot dot-live" />Live</span>
          </div>

          {cur && (
            <div key={cur.id} className="panel-body">
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <Avatar id={cur.id} name={cur.name} size={40} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 600 }}>{cur.name}</div>
                  <div className="muted" style={{ fontSize: 13 }}>${cur.ticker} / SOL</div>
                </div>
                <div style={{ textAlign: "right" }}>
                  <div key={tickPx.v} className={`num ${tickPx.dir === "up" ? "price-flash-up" : tickPx.dir === "down" ? "price-flash-down" : ""}`} style={{ fontWeight: 600, fontSize: 20 }}>{price(tickPx.v || base)}</div>
                  <div className={`num ${cur.dayChangePct >= 0 ? "up" : "down"}`} style={{ fontSize: 13 }}>{pct(cur.dayChangePct)}</div>
                </div>
              </div>

              <div className="row"><h4>Buy</h4><span className="muted num" style={{ fontSize: 14 }}>SOL</span></div>
              <div className="qgrid buy">
                {["0.1", "0.25", "0.5", "1", "1.5", "2", "3", "5"].map((v) => <button key={v} onClick={go} onPointerDown={ripple}>{v}</button>)}
              </div>
              {toast && (
                <div key={toast.key} className="toast" role="status">
                  <Icon name="loop" size={16} />
                  <span><strong>Bought back {toast.sol} SOL</strong><br /><span className="up" style={{ fontSize: 13 }}>${cur.ticker} burned by the treasury</span></span>
                </div>
              )}
              <div className="row"><h4>Sell</h4><span className="muted num" style={{ fontSize: 14 }}>% of bag</span></div>
              <div className="qgrid sell">
                {["10%", "25%", "50%", "100%"].map((v) => <button key={v} onClick={go} onPointerDown={ripple}>{v}</button>)}
              </div>

              <div style={{ marginTop: 14, display: "grid", gap: 8 }}>
                <a href={headline?.url ?? "#"} target="_blank" rel="noreferrer" className="mini-row" style={{ borderBottom: "1px solid #1e1e1e" }}>
                  <span className="tag tag-close" style={{ minWidth: 48 }}>NEWS</span>
                  <span className="clamp1" style={{ flex: 1 }}>{headline ? headline.title : <span className="skel" style={{ display: "inline-block", width: "90%", height: 12 }} />}</span>
                </a>
                <a href={market?.url ?? "#"} target="_blank" rel="noreferrer" className="mini-row" style={{ border: 0 }}>
                  <span className="tag tag-buy" style={{ minWidth: 48 }}>ODDS</span>
                  <span className="clamp1" style={{ flex: 1 }}>{market ? market.question : <span className="skel" style={{ display: "inline-block", width: "80%", height: 12 }} />}</span>
                  {top && <strong className="num">{Math.round(top.prob * 100)}%</strong>}
                </a>
              </div>

              <div className="panel-foot">
                <div><div className="k">Treasury</div><div className="v">{compactUsd(cur.equityUsd)}</div></div>
                <div><div className="k">Bought 24h</div><div className="v">{cur.boughtBack24hSol.toFixed(1)}</div></div>
                <div><div className="k">To treasury</div><div className="v">80%</div></div>
                <div><div className="k">Trader 30d</div><div className={`v ${(p?.pnl30 ?? 0) >= 0 ? "up" : "down"}`}>{p ? signedUsd(p.pnl30) : "—"}</div></div>
              </div>
            </div>
          )}
        </div>
        {demo && <div className="demo-chip"><span className="pill">Preview prices · live news & odds</span></div>}
      </div>
      <button className="hero-next" aria-label="Next person" onClick={() => setTab((x) => (x + 1) % Math.max(1, people.length))}><Icon name="chev" size={22} /></button>
    </section>
  );
}

/* ============================== FEATURE CARDS ============================== */

function Features({ rows, wire }: { rows: SubjectRow[]; wire: Live<Wire> }) {
  const w = wire.data;
  const trades = useMemo(() => demoTrades("elon").slice(0, 4), []);
  const bought = rows.reduce((s, r) => s + r.boughtBack24hSol, 0);
  const heat = useMemo(() => { const r = rng("heat"); return Array.from({ length: 35 }, () => r()); }, []);
  const now = useNow(15_000);

  return (
    <div className="features">
      <a className="feature reveal d1" href={href.section("wire")}>
        <div className="preview spot">
          <div className="eyebrow" style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}><span>Headlines</span><span className="up">● live</span></div>
          {w ? w.news.slice(0, 4).map((n, i) => (
            <div key={i} className="mini-row"><span style={{ color: "var(--muted)", width: 68, flex: "none" }}>${n.person.ticker}</span><span className="clamp1">{n.title}</span></div>
          )) : <Skel rows={4} />}
        </div>
        <h3><span className="icon-chip" style={{ background: "rgba(124,108,255,.18)", color: "var(--accent)" }}><Icon name="news" size={16} /></span>Read the news</h3><p>Live headlines for every name</p>
      </a>

      <a className="feature reveal d2" href={href.section("wire")}>
        <div className="preview spot">
          <div className="eyebrow" style={{ marginBottom: 8 }}>Polymarket</div>
          {w ? w.markets.slice(0, 2).map((m, i) => <MiniOdds key={i} m={m} />) : <Skel rows={4} />}
        </div>
        <h3><span className="icon-chip" style={{ background: "rgba(255,138,91,.16)", color: "var(--coral)" }}><Icon name="chart" size={16} /></span>Follow the odds</h3><p>Prediction markets in real time</p>
      </a>

      <a className="feature reveal d3" href={href.section("wire")}>
        <div className="preview spot">
          <div className="eyebrow" style={{ marginBottom: 8 }}>Posts on X</div>
          {w?.xEnabled && w.posts[0] ? (
            <PostCard p={w.posts[0]} who={w.posts[0].person} now={now} compact />
          ) : w && !w.xEnabled ? (
            <div style={{ display: "grid", placeItems: "center", height: 150, textAlign: "center", color: "var(--muted)", fontSize: 14 }}>
              <div><Icon name="xlogo" size={28} /><div style={{ marginTop: 10 }}>Posts appear here once<br />the X feed is connected</div></div>
            </div>
          ) : <Skel rows={4} />}
        </div>
        <h3><span className="icon-chip" style={{ background: "rgba(255,255,255,.08)", color: "var(--text)" }}><Icon name="xlogo" size={14} /></span>Watch their posts</h3><p>Every post, as it lands</p>
      </a>

      <a className="feature reveal d4" href={href.terminal("elon")}>
        <div className="preview spot">
          <div className="eyebrow" style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}><span>$ELON treasury</span><span>Preview</span></div>
          {trades.map((t) => (
            <div key={t.id} className="mini-row">
              <span className={`tag ${t.side === "long" ? "tag-long" : t.side === "short" ? "tag-short" : "tag-close"}`} style={{ minWidth: 50 }}>{t.side.toUpperCase()}</span>
              <span style={{ flex: 1 }}>{t.market}</span>
              <span className={`num ${t.realisedPnlUsd == null ? "muted" : t.realisedPnlUsd >= 0 ? "up" : "down"}`}>{t.realisedPnlUsd == null ? usd(t.notionalUsd) : signedUsd(t.realisedPnlUsd)}</span>
            </div>
          ))}
        </div>
        <h3><span className="icon-chip" style={{ background: "rgba(61,220,151,.14)", color: "var(--up)" }}><Icon name="pulse" size={16} /></span>See the trades</h3><p>Every trade, with its reason</p>
      </a>

      <a className="feature reveal d5" href={href.leaderboard}>
        <div className="preview spot" style={{ display: "grid", gridTemplateColumns: "1fr 1.2fr", gap: 14, alignItems: "center" }}>
          <div>
            <div className="eyebrow">Today</div>
            <div className="num up" style={{ fontSize: 26, fontWeight: 600, marginTop: 4 }}>{bought.toFixed(1)}</div>
            <div className="eyebrow">SOL bought back</div>
            <div className="num" style={{ fontSize: 20, fontWeight: 600, marginTop: 10 }}>100%</div>
            <div className="eyebrow">burned</div>
          </div>
          <div className="heat" aria-hidden="true">
            {heat.map((v, i) => <i key={i} className={v > 0.25 ? "on" : undefined} style={{ background: v > 0.25 ? `rgba(61,220,151,${0.25 + v * 0.65})` : undefined, animationDelay: `${(i % 7) * 0.18 + Math.floor(i / 7) * 0.1}s` }} />)}
          </div>
        </div>
        <h3><span className="icon-chip" style={{ background: "rgba(255,181,71,.14)", color: "var(--warn)" }}><Icon name="fire" size={16} /></span>Every buyback</h3><p>Bought, burned, on the record</p>
      </a>
    </div>
  );
}

function Skel({ rows }: { rows: number }) {
  return <div style={{ display: "grid", gap: 12, marginTop: 6 }}>{Array.from({ length: rows }, (_, i) => <div key={i} className="skel" style={{ height: 12, width: `${90 - i * 12}%` }} />)}</div>;
}

function MiniOdds({ m }: { m: PMarket }) {
  return (
    <div style={{ marginBottom: 12 }}>
      <div className="clamp1" style={{ fontSize: 13, fontWeight: 500 }}>{m.question}</div>
      <div className="odds" style={{ marginTop: 6 }}>
        {m.outcomes.slice(0, 2).map((o) => (
          <div key={o.name} className="o">
            <span className="clamp1 muted">{o.name}</span><strong className="num" style={{ textAlign: "right" }}>{Math.round(o.prob * 100)}%</strong>
            <div className="bar"><span style={{ width: `${o.prob * 100}%` }} /></div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ============================== MARKETS ============================== */

function Markets({ rows, wire, demo }: { rows: SubjectRow[]; wire: Wire | null; demo: boolean }) {
  return (
    <section id="markets" className="section" aria-labelledby="mk-h">
      <div className="section-title reveal">
        <div><div className="kicker-chip"><span className="src-dot" style={{ background: "var(--accent)" }} />Every official token</div><h2 id="mk-h">Markets</h2><p>One official token per person. Click any row to trade.</p></div>
        <DemoNote demo={demo}>Preview prices</DemoNote>
      </div>
      <div className="card reveal d1">
        <div className="tbl-wrap">
          <table className="tbl" style={{ minWidth: 1000 }}>
            <thead><tr>
              <th scope="col">Person</th><th scope="col" className="r">Price</th><th scope="col" className="r">24h</th><th scope="col">7d</th>
              <th scope="col" className="r">Treasury</th><th scope="col" className="r">Bought back 24h</th><th scope="col" style={{ width: "30%" }}>In the news</th>
            </tr></thead>
            <tbody>
              {rows.map((r) => {
                const p = person(r.id);
                const spark = candles(r.id, 42, 4 * 3600).map((c) => c.close);
                const n = wire?.news.find((x) => x.person.id === r.id);
                return (
                  <tr key={r.id} onClick={() => (location.hash = href.terminal(r.id))} style={{ cursor: "pointer" }}>
                    <th scope="row">
                      <a className="rowlink" href={href.terminal(r.id)}>
                        <Avatar id={r.id} name={r.name} />
                        <span><span style={{ display: "block", fontWeight: 600 }}>{r.name}</span><span className="muted" style={{ fontSize: 13 }}>${r.ticker}{r.halted ? " · paused" : ""}</span></span>
                      </a>
                    </th>
                    <td className="r">{price(p?.price ?? 0)}</td>
                    <td className={`r ${r.dayChangePct >= 0 ? "up" : "down"}`}>{pct(r.dayChangePct)}</td>
                    <td style={{ width: 130 }}><Sparkline values={spark} width={120} height={32} /></td>
                    <td className="r">{usd(r.equityUsd)}</td>
                    <td className="r">{sol(r.boughtBack24hSol)}</td>
                    <td style={{ whiteSpace: "normal", maxWidth: 360 }}>
                      {n ? <a href={n.url} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="clamp1" style={{ color: "var(--muted)" }}>{n.title}</a> : <span className="skel" style={{ display: "block", height: 12, width: "80%" }} />}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

/* ============================== HOW ============================== */

function How() {
  const steps = [
    ["01", "You buy $ELON", "Every trade pays a 1.5% fee."],
    ["02", "80% funds his treasury", "The other 20% runs the platform."],
    ["03", "It trades his news", "Long on good headlines, short on bad. Max 10% per trade."],
    ["04", "Wins buy $ELON back", "Every 20–70 seconds, then the tokens are burned."],
  ];
  return (
    <section id="how" className="section" aria-labelledby="how-h">
      <div className="section-title reveal"><div><div className="kicker-chip" style={{ color: "var(--coral)" }}><span className="src-dot" style={{ background: "var(--coral)" }} />The loop</div><h2 id="how-h">How it works</h2><p>Same loop for every person. Elon is the example.</p></div></div>
      <div className="features" style={{ gridTemplateColumns: "repeat(4, minmax(0, 1fr))", marginTop: 0 }}>
        {steps.map(([n, t, b], i) => {
          const c = ["#7c6cff", "#ff8a5b", "#3ddc97", "#ffb547"][i]!;
          return (
            <div key={n} className={`reveal d${i + 1}`}>
              <div className="card how-card spot tilt" style={{ height: "100%" }}>
                <span className="glow" style={{ background: c }} aria-hidden="true" />
                <span className="step-n" style={{ background: `${c}22`, color: c }}>{n}</span>
                <div style={{ fontSize: 22, fontWeight: 600, letterSpacing: "-0.02em", margin: "36px 0 6px" }}>{t}</div>
                <div className="muted">{b}</div>
              </div>
            </div>
          );
        })}
      </div>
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
        <div><div className="kicker-chip" style={{ color: "var(--up)" }}><span className="src-dot" style={{ background: "var(--up)" }} />Real-time</div><h2 id="wire-h">Live wire</h2><p>What every trader is reading right now: news, odds and posts.</p></div>
        <span className="pill pill-up"><span className="dot dot-live" />{w ? `Updated ${ago(w.at, now)}` : "Connecting…"}</span>
      </div>
      <div className="chips reveal" style={{ marginBottom: 16 }} role="group" aria-label="Filter by person">
        <button aria-pressed={who === null} onClick={() => setWho(null)}>Everyone</button>
        {rows.map((r) => <button key={r.id} aria-pressed={who === r.id} onClick={() => setWho(r.id)}>${r.ticker}</button>)}
      </div>

      {wire.failed && !w && <div className="card empty">Live feeds are reconnecting. Try again in a minute.</div>}

      <div className="wire">
        <div className="card reveal d1">
          <div className="card-head"><h3><span className="src-dot" style={{ background: "var(--accent)" }} />News</h3><span className="muted" style={{ fontSize: 13 }}>Google News</span></div>
          <ul className="list scroll" aria-live="polite">
            {w ? f(w.news).slice(0, 20).map((n, i) => (
              <li key={i}>
                <a href={n.url} target="_blank" rel="noreferrer" style={{ display: "block" }}>
                  <div className="who"><Avatar id={n.person.id} name={n.person.name} size={18} />${n.person.ticker} · {n.source} · {ago(n.publishedAt, now)}</div>
                  <div className="hl" style={{ marginTop: 4, fontWeight: 500 }}>{n.title}</div>
                </a>
              </li>
            )) : <li><Skel rows={6} /></li>}
            {w && !f(w.news).length && <li className="empty">No headlines in the last two days.</li>}
          </ul>
        </div>

        <div className="card reveal d2">
          <div className="card-head"><h3><span className="src-dot" style={{ background: "var(--coral)" }} />Polymarket</h3><span className="muted" style={{ fontSize: 13 }}>Live odds</span></div>
          <ul className="list scroll">
            {w ? f(w.markets).map((m, i) => (
              <li key={i}>
                <a href={m.url} target="_blank" rel="noreferrer" style={{ display: "block" }}>
                  <div className="who"><Avatar id={m.person.id} name={m.person.name} size={18} />${m.person.ticker} · {compactUsd(m.volumeUsd)} volume</div>
                  <div className="hl" style={{ marginTop: 4, fontWeight: 500 }}>{m.question}</div>
                  <div className="odds">
                    {m.outcomes.slice(0, 3).map((o) => (
                      <div key={o.name} className="o">
                        <span className="clamp1 muted">{o.name}</span><strong className="num" style={{ textAlign: "right" }}>{(o.prob * 100).toFixed(o.prob < 0.1 ? 1 : 0)}%</strong>
                        <div className="bar"><span style={{ width: `${o.prob * 100}%` }} /></div>
                      </div>
                    ))}
                  </div>
                </a>
              </li>
            )) : <li><Skel rows={6} /></li>}
            {w && !f(w.markets).length && <li className="empty">No open markets right now.</li>}
          </ul>
        </div>

        <div className="card reveal d3">
          <div className="card-head"><h3><span className="src-dot" style={{ background: "var(--text)" }} />Posts on X</h3><span className="muted" style={{ fontSize: 13 }}>{w?.xEnabled ? "Live" : "Not connected"}</span></div>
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
  const items = wire?.news.slice(0, 14) ?? [];
  if (!items.length) return <div className="marquee" aria-hidden="true"><span className="label"><span className="dot dot-live up" />Live headlines</span><div className="viewport"><div className="skel" style={{ height: 12, width: "60%", marginLeft: 24 }} /></div></div>;
  const loop = [...items, ...items];
  return (
    <div className="marquee" aria-label="Live headlines">
      <span className="label"><span className="dot dot-live up" />Live headlines</span>
      <div className="viewport">
        <div className="track">
          {loop.map((n, i) => (
            <a key={i} className="item" href={n.url} target="_blank" rel="noreferrer" aria-hidden={i >= items.length ? true : undefined} tabIndex={i >= items.length ? -1 : undefined}>
              <span className="t">${n.person.ticker}</span><span className="h">{n.title}</span><span className="src">{n.source}</span>
            </a>
          ))}
        </div>
      </div>
    </div>
  );
}

function ripple(e: React.PointerEvent<HTMLButtonElement>) {
  const r = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty("--px", `${e.clientX - r.left}px`);
  e.currentTarget.style.setProperty("--py", `${e.clientY - r.top}px`);
}
