import FundFeature from "../FundFeature";
import { useWire } from "../hooks";
import { PMCard } from "../Signals";
import { Kpis } from "./Home";

export default function MarketsPage() {
  const wire = useWire();
  const pms = wire.data?.markets ?? [];
  return (
    <div className="page" style={{ paddingTop: 28 }}>
      <div className="page-h">
        <h1>Markets</h1>
        <p className="muted">One fund to start: $ELON. More names are added only once the first is running well.</p>
      </div>
      <Kpis wire={wire.data} />
      <FundFeature wire={wire.data} title={false} />
      <section className="section">
        <div className="section-title"><div><h2>Polymarket on Elon</h2><p>Live prediction-market odds the treasury reads as a signal, refreshed every minute.</p></div></div>
        {pms.length ? <div className="pm-grid wide">{pms.map((m, i) => <PMCard key={i} m={m} who={`$${m.person.ticker}`} person={m.person} more={pms} />)}</div> : <div className="pcard empty">{wire.failed ? "Odds are reconnecting." : "Loading odds…"}</div>}
      </section>
    </div>
  );
}
