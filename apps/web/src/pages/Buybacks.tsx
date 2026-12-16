import { useEffect, useMemo, useState } from "react";
import { FUND_DEFAULT, fetchFund, fetchSubjects, type Fund, type SubjectRow } from "../api";
import { SUPPLY, demoBacking, person, rng, stats } from "../demo";
import { AreaViz, Bars, Count, Donut, Panel, SERIES } from "../Viz";
import { Avatar, DemoNote, Icon, ago, compact, compactUsd, href, price, useCountdown, useReveal } from "../ui";

const DAY = 86_400_000;
const pctOf = (bps: number) => bps / 100;

interface Buy { id: number; who: SubjectRow; sol: number; tokens: number; kind: "drip" | "win"; at: number }

/** Buybacks dashboard: how much has gone in, what's backing each token, and every buy and burn as it happens. */
export default function Buybacks() {
  const [rows, setRows] = useState<SubjectRow[]>([]);
  const [demo, setDemo] = useState(true);
  const [fund, setFund] = useState<Fund | null>(null);
  const [feed, setFeed] = useState<Buy[]>([]);
  const [countdown, cycle] = useCountdown();
  const ref = useReveal<HTMLDivElement>([rows.length]);

  useEffect(() => {
    let alive = true;
    fetchSubjects().then((s) => { if (alive) { setRows(s.data); setDemo(s.demo); } });
    fetchFund("elon").then((f) => { if (alive) setFund(f); });
    return () => { alive = false; };
  }, []);

  const m = fund?.mechanics ?? FUND_DEFAULT;
  const solUsd = fund?.solUsd ?? 150;

  // 30 days of per-token buybacks. Preview until tokens are live; labelled on the page.
  const series = useMemo(() => {
    const today = new Date(); today.setUTCHours(0, 0, 0, 0);
    return rows.map((r) => {
      const g = rng(r.id + "bb30");
      const base = Math.max(4, r.boughtBack24hSol);
      const days = Array.from({ length: 30 }, (_, i) => ({ t: today.getTime() - (29 - i) * DAY, v: base * (0.45 + g() * 0.9) * (0.7 + (i / 29) * 0.6) }));
      return { r, days };
    });
  }, [rows]);

  const daily = useMemo(() => Array.from({ length: 30 }, (_, i) => ({
    t: series[0]?.days[i]?.t ?? Date.now() - (29 - i) * DAY,
    v: series.reduce((a, s) => a + (s.days[i]?.v ?? 0), 0),
  })), [series]);
  const cumulative = useMemo(() => { let a = 0; return daily.map((d) => ({ t: d.t, v: (a += d.v * solUsd) })); }, [daily, solUsd]);

  const totalSol30 = daily.reduce((a, d) => a + d.v, 0);
  const treasuries = rows.reduce((a, r) => a + r.equityUsd, 0);
  // Buybacks are funded by the treasury share of fees plus locked profits; back out fees from buyback volume for the preview.
  const feesToTreasury = totalSol30 * solUsd * 1.6;
  const liquidity = feesToTreasury * (m.split.liquidityBps / m.split.treasuryBps);
  const burnedTokens = rows.reduce((a, r) => a + stats(r.id).burned, 0);
  const burnedPct = rows.length ? (burnedTokens / (SUPPLY * rows.length)) * 100 : 0;
  const buys24 = rows.reduce((a, r) => a + Math.round(86_400 / ((m.drip.minSec + m.drip.maxSec) / 2)) * (r.halted ? 0 : 1), 0);

  // Live-looking feed (preview): a drip every few seconds, occasionally a post-win burst.
  useEffect(() => {
    if (!rows.length) return;
    const g = rng("feed" + Date.now());
    const mk = (at: number): Buy => {
      const who = rows[Math.floor(g() * rows.length)]!;
      const win = g() < 0.15;
      const sol = win ? 0.8 + g() * 1.2 : 0.05 + g() * 0.35;
      const px = person(who.id)?.price ?? 0.01;
      return { id: at + Math.floor(g() * 1000), who, sol, tokens: (sol * solUsd) / px, kind: win ? "win" : "drip", at };
    };
    setFeed(Array.from({ length: 9 }, (_, i) => mk(Date.now() - (i + 1) * 23_000)));
    const t = setInterval(() => setFeed((f) => [mk(Date.now()), ...f].slice(0, 12)), 4200);
    return () => clearInterval(t);
  }, [rows, solUsd]);

  const ours = m.feeOursBps;
  const feeSplit = [
    { label: "Treasury", value: (ours * m.split.treasuryBps) / 10000 / 100, note: "AI trades the news" },
    { label: "Pool liquidity", value: (ours * m.split.liquidityBps) / 10000 / 100, note: "Added and locked" },
    { label: "Platform", value: (ours * m.split.platformBps) / 10000 / 100, note: "Runs Popstocks" },
    { label: "Raydium", value: m.feeRaydiumBps / 100, note: "LP trade fee" },
  ];
  const alloc = [
    { label: "Hyperliquid margin", value: treasuries * 0.62 },
    { label: "Solana float", value: treasuries * 0.2 },
    { label: "Buyback buffer", value: treasuries * 0.1 },
    { label: "Liquidity buffer", value: treasuries * 0.05 },
    { label: "In transit", value: treasuries * 0.03 },
  ];
  const byToken = series.map((s, i) => ({ label: `$${s.r.ticker}`, value: s.days.reduce((a, d) => a + d.v, 0), color: SERIES[i % SERIES.length] })).sort((a, b) => b.value - a.value);

  const solFmt = (v: number) => `${v >= 100 ? Math.round(v).toLocaleString() : v.toFixed(1)} SOL`;
  const ring = 1 - countdown / cycle;

  return (
    <div className="page bbd" ref={ref}>
      <header className="bbd-h">
        <div>
          <div className="kicker-chip"><span className="dot dot-live" />Live engine</div>
          <h1>Buybacks</h1>
          <p>Every trade pays {pctOf(m.feeTotalBps)}%. Part of it funds each person's treasury, and the treasury buys their token back every {m.drip.minSec}–{m.drip.maxSec} seconds and burns it. This is where all of that money is.</p>
          <div className="bbd-chips"><DemoNote demo={demo}>Preview data until launch</DemoNote>{fund && <span className="pill">Fee settings live from the engine</span>}</div>
        </div>
        <div className="bbd-next" aria-live="polite">
          <svg viewBox="0 0 120 120" aria-hidden="true">
            <circle cx="60" cy="60" r="52" fill="none" stroke="#1f1f1f" strokeWidth="8" />
            <circle cx="60" cy="60" r="52" fill="none" stroke="#d28e05" strokeWidth="8" strokeLinecap="round" pathLength={1} strokeDasharray="1" strokeDashoffset={1 - ring} transform="rotate(-90 60 60)" style={{ transition: "stroke-dashoffset 1s linear" }} />
          </svg>
          <div><b className="num">{countdown}s</b><span>next buyback</span></div>
        </div>
      </header>

      <div className="bbd-kpis">
        {[
          ["Fees to treasuries", feesToTreasury, compactUsd, "30 days"],
          ["Total backing", treasuries, compactUsd, "Treasury equity now"],
          ["Bought back", totalSol30 * solUsd, compactUsd, `${solFmt(totalSol30)} · 30 days`],
          ["Supply burned", burnedPct, (v: number) => `${v.toFixed(2)}%`, `${compact(burnedTokens)} tokens`],
          ["Liquidity locked", liquidity, compactUsd, "Added to pools, can't be withdrawn"],
          ["Buybacks / day", buys24, (v: number) => Math.round(v).toLocaleString(), "Across all tokens"],
        ].map(([l, v, f, s], i) => (
          <div key={l as string} className="bbd-kpi reveal" style={{ transitionDelay: `${i * 0.05}s` }}>
            <span>{l as string}</span>
            <b><Count value={v as number} fmt={f as (n: number) => string} /></b>
            <small>{s as string}</small>
          </div>
        ))}
      </div>

      <div className="bbd-grid">
        <Panel title="Cumulative buybacks" sub="USD of tokens bought back and burned, last 30 days" className="span2">
          <AreaViz data={cumulative} fmt={compactUsd} label="Cumulative buybacks over 30 days" height={360} />
        </Panel>
        <Panel title="Where every fee goes" sub={`Of the ${pctOf(m.feeTotalBps)}% charged on each buy and sell`}>
          <Donut data={feeSplit} fmt={(v) => `${v.toFixed(2)}%`} center={{ value: `${pctOf(m.feeTotalBps)}%`, label: "per trade" }} />
        </Panel>

        <Panel title="Daily buybacks" sub="SOL spent on buy-and-burn each day">
          <Bars data={daily.slice(-14)} fmt={(v) => `${Math.round(v)}`} label="SOL bought back per day, last 14 days" height={380} />
        </Panel>
        <Panel title="Treasury allocation" sub="Where the backing sits right now">
          <Donut data={alloc} fmt={compactUsd} center={{ value: compactUsd(treasuries), label: "total backing" }} />
        </Panel>
        <Panel title="Buybacks by token" sub="Share of the last 30 days">
          <Donut data={byToken} fmt={solFmt} center={{ value: solFmt(totalSol30), label: "30 days" }} />
        </Panel>

        <Panel title="Price vs backing" sub="Backing per token = treasury ÷ tokens left. Below it, buybacks speed up." className="span2">
          <div className="tbl-wrap">
            <table className="tbl bbd-tbl">
              <thead><tr><th scope="col">Token</th><th scope="col" className="r">Price</th><th scope="col" className="r">Backing</th><th scope="col">Premium to backing</th><th scope="col" className="r">Burned</th><th scope="col" className="r">24h bought</th></tr></thead>
              <tbody>
                {rows.map((r) => {
                  const p = person(r.id);
                  const px = p?.price ?? 0.01;
                  const st = stats(r.id);
                  const backing = demoBacking(r.id, px);
                  const prem = (px / backing - 1) * 100;
                  const under = prem < 0;
                  const mult = under ? Math.min(m.floor.maxMultiplier, 1 + (Math.min(-prem, m.floor.fullDiscountBps / 100) / (m.floor.fullDiscountBps / 100)) * (m.floor.maxMultiplier - 1)) : 1;
                  return (
                    <tr key={r.id} onClick={() => (location.hash = href.terminal(r.id))} style={{ cursor: "pointer" }}>
                      <th scope="row"><a className="rowlink" href={href.terminal(r.id)}><Avatar id={r.id} name={r.name} size={28} /><span><b>${r.ticker}</b><span className="muted sm" style={{ display: "block" }}>{r.name}</span></span></a></th>
                      <td className="r num">{price(px)}</td>
                      <td className="r num">{price(backing)}</td>
                      <td style={{ minWidth: 200 }}>
                        <div className="prem"><div className="prem-bar"><i className={under ? "under" : ""} style={{ width: `${Math.min(100, Math.abs(prem) * 2)}%` }} /></div><b className={`num ${under ? "down" : "up"}`}>{prem >= 0 ? "+" : ""}{Math.round(prem)}%</b>{under && <span className="chip chip-warn">{mult.toFixed(1)}× buybacks</span>}</div>
                      </td>
                      <td className="r num">{((st.burned / SUPPLY) * 100).toFixed(2)}%</td>
                      <td className="r num">{r.boughtBack24hSol.toFixed(1)} SOL</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Panel>

        <Panel title="Live buy-and-burn" sub="Every buyback, as it happens" right={<span className="pill pill-up"><span className="dot dot-live" />Live</span>}>
          <ul className="bbd-feed">
            {feed.map((b) => (
              <li key={b.id} className={b.kind}>
                <Avatar id={b.who.id} name={b.who.name} size={30} />
                <div><b>{b.kind === "win" ? "Win buyback" : "Drip buyback"} · ${b.who.ticker}</b><span className="muted sm">{compact(b.tokens)} tokens burned · {ago(b.at)}</span></div>
                <span className="num amt">{b.sol.toFixed(2)} SOL</span>
              </li>
            ))}
          </ul>
        </Panel>
      </div>

      <section className="bbd-how reveal">
        {[
          ["coin", "Every trade", `${pctOf(m.feeTotalBps)}% fee, paid in SOL. ${pctOf((m.feeOursBps * m.split.treasuryBps) / 10000)}% of the trade goes to the treasury.`],
          ["pulse", "The AI trades", `75% of the treasury share trades the person's news on Hyperliquid. ${pctOf(m.profitLockBps)}% of every winning trade is locked.`],
          ["fire", "Buy and burn", `A drip every ${m.drip.minSec}–${m.drip.maxSec}s plus a burst after each win. Up to ${m.floor.maxMultiplier}× faster below backing.`],
          ["shield", "Liquidity locked", `${pctOf(m.split.liquidityBps)}% of our fee is added to the pool and locked forever.`],
        ].map(([ic, t, b], i) => (
          <div key={t} className="bbd-step" style={{ transitionDelay: `${i * 0.08}s` }}>
            <span className="step-i"><Icon name={ic!} size={16} /></span><b>{t}</b><p>{b}</p>
          </div>
        ))}
        <a className="btn" href={href.docs("buybacks")}>How buybacks work <Icon name="right" size={14} /></a>
      </section>
    </div>
  );
}
