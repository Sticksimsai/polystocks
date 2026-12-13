import { useEffect, useState } from "react";
import { fetchLeaderboard, type LeaderRow } from "../api";
import { Avatar, DemoNote, href, signedUsd, usd } from "../ui";

export default function Leaderboard() {
  const [days, setDays] = useState(30);
  const [rows, setRows] = useState<LeaderRow[]>([]);
  const [demo, setDemo] = useState(true);

  useEffect(() => {
    fetchLeaderboard(days).then((r) => { setRows(r.data); setDemo(r.demo); });
  }, [days]);

  const max = Math.max(1, ...rows.map((r) => Math.abs(r.realisedPnlUsd)));

  return (
    <div className="wrap" style={{ paddingTop: 48, paddingBottom: 80 }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 16, alignItems: "flex-end", justifyContent: "space-between", marginBottom: 24 }}>
        <div>
          <span className="eyebrow">Leaderboard</span>
          <h1 className="display" style={{ fontSize: "clamp(36px,5vw,64px)", lineHeight: 1, margin: "14px 0 10px" }}>Whose treasury <span className="serif">trades best?</span></h1>
          <p className="muted" style={{ margin: 0 }}>Profit and loss from each person's treasury. Every profit buys their token back.</p>
        </div>
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          <DemoNote demo={demo} />
          <div className="seg" role="tablist" aria-label="Period">
            {[7, 30, 90].map((d) => <button key={d} role="tab" aria-selected={days === d} onClick={() => setDays(d)}>{d}D</button>)}
          </div>
        </div>
      </div>
      <section className="glass">
        <div className="tbl-wrap">
          <table className="tbl" style={{ minWidth: 720 }}>
            <thead><tr>
              <th scope="col" style={{ width: "6%" }}>#</th><th scope="col" style={{ width: "30%" }}>Person</th>
              <th scope="col" style={{ width: "34%" }}>Profit / loss</th><th scope="col" className="r">Treasury</th><th scope="col" className="r">Trades</th>
            </tr></thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.id}>
                  <td className="mono muted">{i + 1}</td>
                  <th scope="row" style={{ fontWeight: 400 }}>
                    <a className="rowlink" href={href.terminal(r.id)}><Avatar id={r.id} name={r.name} /><span><span style={{ display: "block", fontWeight: 600 }}>{r.name}</span><span className="mono muted" style={{ fontSize: 12 }}>${r.ticker}</span></span></a>
                  </th>
                  <td>
                    <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                      <div style={{ flex: 1, height: 8, borderRadius: 999, background: "rgba(255,255,255,.06)", overflow: "hidden" }}>
                        <div style={{ width: `${(Math.abs(r.realisedPnlUsd) / max) * 100}%`, height: "100%", borderRadius: 999, background: r.realisedPnlUsd >= 0 ? "linear-gradient(90deg,#5e9a35,#c6f07a)" : "var(--down)" }} />
                      </div>
                      <span className={`mono ${r.realisedPnlUsd >= 0 ? "up" : "down"}`} style={{ minWidth: 80, textAlign: "right" }}>{signedUsd(r.realisedPnlUsd)}</span>
                    </div>
                  </td>
                  <td className="r mono">{usd(r.equityUsd)}</td>
                  <td className="r mono">{r.trades}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
