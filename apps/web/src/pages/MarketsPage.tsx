import { useEffect, useState } from "react";
import { fetchSubjects, type SubjectRow } from "../api";
import { useWire } from "../hooks";
import Markets from "../Markets";
import { PMCard } from "./Terminal";
import { Kpis } from "./Home";

export default function MarketsPage() {
  const [rows, setRows] = useState<SubjectRow[]>([]);
  const [demo, setDemo] = useState(true);
  const wire = useWire();
  useEffect(() => {
    let alive = true;
    const load = () => fetchSubjects().then((s) => { if (alive) { setRows(s.data); setDemo(s.demo); } });
    load();
    const t = setInterval(load, 20_000);
    return () => { alive = false; clearInterval(t); };
  }, []);
  const pms = wire.data?.markets.slice(0, 9) ?? [];
  return (
    <div className="page" style={{ paddingTop: 28 }}>
      <div className="page-h">
        <h1>Markets</h1>
        <p className="muted">Every official attention token, with live news and Polymarket odds for each name.</p>
      </div>
      <Kpis rows={rows} wire={wire.data} />
      <Markets rows={rows} wire={wire.data} demo={demo} title={false} />
      <section className="section">
        <div className="section-title"><div><h2>Polymarket on these names</h2><p>Live prediction-market odds the treasuries read as a signal. Real data, refreshed every minute.</p></div></div>
        {pms.length ? <div className="pm-grid wide">{pms.map((m, i) => <PMCard key={i} m={m} who={`$${m.person.ticker}`} />)}</div> : <div className="pcard empty">{wire.failed ? "Odds are reconnecting." : "Loading odds…"}</div>}
      </section>
    </div>
  );
}
