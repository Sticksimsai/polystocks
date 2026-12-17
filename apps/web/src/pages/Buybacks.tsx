import { useMemo } from "react";
import { FUND_ID, FUND_NAME, feeParts, solscan, useBuybacks, useFund, useHistory } from "../lib/fund";
import { AreaViz, Bars, Count, Donut, Panel } from "../Viz";
import { Avatar, Icon, ago, compact, compactUsd, href, navigate, price, useCountdown, useNow, useReveal } from "../ui";

const DAY = 86_400_000;

/** Buybacks dashboard: money in, backing, burns and every buy-and-burn, all from the engine. */
export default function Buybacks() {
  const { fund, live } = useFund();
  const hist = useHistory(30, live);
  const bb = useBuybacks(live);
  const [countdown, cycle] = useCountdown();
  const now = useNow(5000);
  const ref = useReveal<HTMLDivElement>([live, hist.data.length]);

  const m = fund.mechanics;
  const p = feeParts(m);
  const solUsd = fund.solUsd ?? 0;
  const days = useMemo(() => {
    if (hist.data.length) return hist.data.map((d) => ({ ...d, t: new Date(d.day + "T00:00:00Z").getTime() }));
    const today = new Date(); today.setUTCHours(0, 0, 0, 0);
    return Array.from({ length: 30 }, (_, i) => ({ t: today.getTime() - (29 - i) * DAY, buybackSol: 0, buybacks: 0, burned: 0, feesSol: { treasury: 0, liquidity: 0, platform: 0 }, liquidityAddedSol: 0, day: "" }));
  }, [hist.data]);
  const cumulative = useMemo(() => { let a = 0; return days.map((d) => ({ t: d.t, v: (a += d.buybackSol * solUsd) })); }, [days, solUsd]);
  const daily = days.slice(-14).map((d) => ({ t: d.t, v: d.buybackSol }));
  const sol30 = days.reduce((a, d) => a + d.buybackSol, 0);
  const any30 = sol30 > 0;

  const tr = fund.treasury;
  const fees = fund.feesLifetimeSol;
  const burnedPct = fund.supply && fund.burned != null ? (fund.burned / fund.supply) * 100 : 0;
  const px = fund.price?.usd ?? null;
  const backing = fund.backing?.perTokenUsd ?? 0;
  const prem = px != null && backing > 0 ? (px / backing - 1) * 100 : null;
  const full = m.floor.fullDiscountBps / 100;
  const mult = prem != null && prem < 0 ? 1 + (Math.min(-prem, full) / full) * (m.floor.maxMultiplier - 1) : 1;

  const feeSplit = [
    { label: "Treasury", value: p.treasury, note: "AI trades the news" },
    { label: "Pool liquidity", value: p.pool, note: "Added and locked" },
    { label: "Platform", value: p.platform, note: "Runs Popstock" },
    { label: "Raydium LP", value: p.raydium, note: "Pool trade fee" },
  ];
  const alloc = tr ? [
    { label: "Hyperliquid margin", value: Math.max(0, tr.equityUsd - (tr.floatSol + tr.buybackBufferSol + tr.liquidityBufferSol + tr.pendingToVenueSol) * solUsd) },
    { label: "Float for instant buybacks", value: tr.floatSol * solUsd },
    { label: "Buyback buffer", value: tr.buybackBufferSol * solUsd },
    { label: "Liquidity buffer", value: tr.liquidityBufferSol * solUsd },
    { label: "In transit", value: tr.pendingToVenueSol * solUsd },
  ].filter((x) => x.value > 0) : [];
  const feesBy = fees ? [
    { label: "Treasury", value: fees.treasury }, { label: "Pool liquidity", value: fees.liquidity }, { label: "Platform", value: fees.platform },
  ].filter((x) => x.value > 0) : [];
  const solFmt = (v: number) => `${v >= 100 ? Math.round(v).toLocaleString() : v.toFixed(2)} SOL`;
  const ring = 1 - countdown / cycle;

  return (
    <div className="page bbd" ref={ref}>
      <header className="bbd-h">
        <div>
          <div className="kicker-chip"><span className={`dot${live ? " dot-live" : ""}`} />{live ? "Live engine" : "Launching soon"}</div>
          <h1>Buybacks</h1>
          <p>Every trade pays {p.total}%. {p.treasury}% of the trade funds {FUND_NAME.split(" ")[0]}'s treasury, which buys $ELON back every {m.drip.minSec}–{m.drip.maxSec} seconds and burns it. This page shows where that money is, straight from the engine.</p>
          <div className="bbd-chips"><span className="pill">Fee settings live from the engine</span>{!live && <span className="pill pill-warn">Numbers start at launch</span>}</div>
        </div>
        <div className="bbd-next" aria-live="polite">
          <svg viewBox="0 0 120 120" aria-hidden="true">
            <circle cx="60" cy="60" r="52" fill="none" stroke="#1f1f1f" strokeWidth="8" />
            {live && <circle cx="60" cy="60" r="52" fill="none" stroke="#d28e05" strokeWidth="8" strokeLinecap="round" pathLength={1} strokeDasharray="1" strokeDashoffset={1 - ring} transform="rotate(-90 60 60)" style={{ transition: "stroke-dashoffset 1s linear" }} />}
          </svg>
          <div>{live ? <><b className="num">{countdown}s</b><span>next buyback</span></> : <><b className="num" style={{ fontSize: 22 }}>Soon</b><span>first buyback</span></>}</div>
        </div>
      </header>

      <div className="bbd-kpis">
        {([
          ["Fees to treasury", (fees?.treasury ?? 0) * solUsd, compactUsd, fees ? `${solFmt(fees.treasury)} all time` : "Starts at launch"],
          ["Treasury backing", tr?.equityUsd ?? 0, compactUsd, live ? "Equity right now" : "Starts at $0"],
          ["Bought back", sol30 * solUsd, compactUsd, `${solFmt(sol30)} · 30 days`],
          ["Supply burned", burnedPct, (v: number) => `${v.toFixed(3)}%`, fund.burned != null ? `${compact(fund.burned)} tokens` : "Nothing yet"],
          ["Liquidity added", (fund.liquidityAdded?.sol ?? 0) * solUsd, compactUsd, fund.liquidityAdded ? `${fund.liquidityAdded.adds} additions, all locked` : "On top of the launch seed"],
          ["Buybacks 24h", fund.buybacks24h?.count ?? 0, (v: number) => Math.round(v).toLocaleString(), fund.buybacks24h ? solFmt(fund.buybacks24h.sol) : "—"],
        ] as const).map(([l, v, f, s], i) => (
          <div key={l} className="bbd-kpi reveal" style={{ transitionDelay: `${i * 0.05}s` }}>
            <span>{l}</span><b><Count value={v} fmt={f} /></b><small>{s}</small>
          </div>
        ))}
      </div>

      <div className="bbd-grid">
        <Panel title="Cumulative buybacks" sub="USD of $ELON bought back and burned, last 30 days" className="span2">
          {any30 ? <AreaViz data={cumulative} fmt={compactUsd} label="Cumulative buybacks over 30 days" height={360} />
            : <Empty icon="fire" text={live ? "No buybacks yet. The first drip fires as soon as fees reach the buffer." : "This fills in from the first buyback after launch."} />}
        </Panel>
        <Panel title="Where every fee goes" sub={`Of the ${p.total}% charged on each buy and sell`}>
          <Donut data={feeSplit} fmt={(v) => `${v.toFixed(2)}%`} center={{ value: `${p.total}%`, label: "per trade" }} />
        </Panel>

        <Panel title="Daily buybacks" sub="SOL spent on buy-and-burn each day">
          {any30 ? <Bars data={daily} fmt={(v) => v.toFixed(2)} label="SOL bought back per day, last 14 days" height={300} />
            : <Empty icon="chart" text="Daily totals appear after the first day of buybacks." />}
        </Panel>
        <Panel title="Treasury allocation" sub="Where the backing sits right now">
          {alloc.length ? <Donut data={alloc} fmt={compactUsd} center={{ value: compactUsd(tr!.equityUsd), label: "total backing" }} />
            : <Empty icon="vault" text={live ? "The treasury is empty until the first fees are collected." : "The treasury starts at $0 and fills from fees."} />}
        </Panel>
        <Panel title="Fees collected" sub="All-time, by destination">
          {feesBy.length ? <Donut data={feesBy} fmt={solFmt} center={{ value: solFmt(fees!.total), label: "all time" }} />
            : <Empty icon="coin" text="Fees are collected from the pool every 60 seconds once trading starts." />}
        </Panel>

        <Panel title="Price vs backing" sub="Backing per token = treasury ÷ tokens left. Below it, buybacks speed up." className="span2">
          <div className="tbl-wrap">
            <table className="tbl bbd-tbl">
              <thead><tr><th scope="col">Token</th><th scope="col" className="r">Price</th><th scope="col" className="r">Backing</th><th scope="col">Premium to backing</th><th scope="col" className="r">Burned</th><th scope="col" className="r">24h bought</th></tr></thead>
              <tbody>
                <tr onClick={() => navigate(href.terminal(FUND_ID))} style={{ cursor: "pointer" }}>
                  <th scope="row"><a className="rowlink" href={href.terminal(FUND_ID)}><Avatar id={FUND_ID} name={FUND_NAME} size={28} /><span><b>$ELON</b><span className="muted sm" style={{ display: "block" }}>{FUND_NAME}</span></span></a></th>
                  <td className="r num">{px != null ? price(px) : "—"}</td>
                  <td className="r num">{live && backing ? price(backing) : "—"}</td>
                  <td style={{ minWidth: 200 }}>
                    {prem != null ? (
                      <div className="prem"><div className="prem-bar"><i className={prem < 0 ? "under" : ""} style={{ width: `${Math.min(100, Math.abs(prem) * 2)}%` }} /></div><b className={`num ${prem < 0 ? "down" : "up"}`}>{prem >= 0 ? "+" : ""}{Math.round(prem)}%</b>{prem < 0 && <span className="chip chip-warn">{mult.toFixed(1)}× buybacks</span>}</div>
                    ) : <span className="muted sm">{live ? "Waiting for the first price" : "Starts at launch"}</span>}
                  </td>
                  <td className="r num">{burnedPct ? `${burnedPct.toFixed(3)}%` : "0%"}</td>
                  <td className="r num">{fund.buybacks24h ? `${fund.buybacks24h.sol.toFixed(2)} SOL` : "0 SOL"}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </Panel>

        <Panel title="Live buy-and-burn" sub="Every buyback, as it lands on-chain" right={live ? <span className="pill pill-up"><span className="dot dot-live" />Live</span> : undefined}>
          {bb.data.length ? (
            <ul className="bbd-feed">
              {bb.data.slice(0, 12).map((b) => (
                <li key={b.id} className={b.kind === "trade" ? "win" : "drip"}>
                  <Avatar id={FUND_ID} name={FUND_NAME} size={30} />
                  <div><b>{b.kind === "trade" ? "Win buyback" : "Drip buyback"} · $ELON</b><span className="muted sm">{b.tokensOut && fund.decimals != null ? `${compact(Number(b.tokensOut) / 10 ** fund.decimals)} burned · ` : ""}{ago(b.at, now)}{b.signature && <> · <a href={solscan("tx", b.signature)} target="_blank" rel="noreferrer">tx ↗</a></>}</span></div>
                  <span className="num amt">{b.sol.toFixed(3)} SOL</span>
                </li>
              ))}
            </ul>
          ) : <Empty icon="pulse" text={live ? "Waiting for the first buyback…" : "Every buyback will appear here with its transaction."} />}
        </Panel>
      </div>

      <section className="bbd-how reveal">
        {[
          ["coin", "Every trade", `${p.total}% fee, paid in SOL. ${p.treasury}% of the trade goes to the treasury.`],
          ["pulse", "The AI trades", `75% of the treasury share trades Elon's news on Hyperliquid. ${m.profitLockBps / 100}% of every winning trade is locked.`],
          ["fire", "Buy and burn", `A drip every ${m.drip.minSec}–${m.drip.maxSec}s plus a burst after each win. Up to ${m.floor.maxMultiplier}× faster below backing.`],
          ["shield", "Liquidity locked", `${m.split.liquidityBps / 100}% of our fee is added to the pool and locked forever.`],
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

function Empty({ icon, text }: { icon: string; text: string }) {
  return <div className="dempty"><span className="step-i"><Icon name={icon} size={16} /></span><p>{text}</p></div>;
}
