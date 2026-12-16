import type { Who } from "./api";
import type { useSignals } from "./hooks";
import { NewsLead, NewsRow } from "./News";
import { openStory } from "./Story";
import { Icon, ago, compactUsd, odds } from "./ui";

/* Live signal lists shared by the token page, home and markets. */

export type S = ReturnType<typeof useSignals>["data"];

export function Loading() {
  return <div style={{ padding: 18, display: "grid", gap: 14 }}>{[90, 75, 85, 60, 80].map((w, i) => <div key={i} className="skel" style={{ height: 14, width: `${w}%` }} />)}</div>;
}

export function CallTag({ c }: { c?: string }) {
  const k = c ?? "watch";
  return <span className={`cp ${k}`}>{k === "call" ? "CALL ▲" : k === "put" ? "PUT ▼" : "WATCH"}</span>;
}

export function NewsList({ s, loading, now }: { s: S; loading: boolean; now: number }) {
  if (!s) return loading ? <Loading /> : <div className="empty">News is reconnecting.</div>;
  if (!s.news.length) return <div className="empty">No headlines in the last two days.</div>;
  const li = Math.max(0, s.news.slice(0, 8).findIndex((n) => !!n.image));
  const lead = s.news[li];
  const rest = s.news.filter((_, i) => i !== li);
  const who = { id: s.person.id, name: s.person.name, ticker: s.person.ticker };
  return (
    <div className="newsgrid">
      <div className="newsgrid-lead"><NewsLead n={lead!} who={who} now={now} more={s.news} /></div>
      <ul className="list newsgrid-list">
        {rest.map((n, i) => <li key={i}><NewsRow n={n} who={who} now={now} more={s.news} /></li>)}
      </ul>
    </div>
  );
}

export function OddsList({ s, loading }: { s: S; loading: boolean }) {
  if (!s) return loading ? <Loading /> : <div className="empty">Odds are reconnecting.</div>;
  if (!s.markets.length) return <div className="empty">No open Polymarket markets about {s.person.name} right now.</div>;
  return (
    <div className="pm-grid">
      {s.markets.map((m, i) => <PMCard key={i} m={m} person={s.person} more={s.markets} />)}
    </div>
  );
}

export function PMCard({ m, who, person, more }: { m: NonNullable<S>["markets"][number]; who?: string; person?: Who; more?: NonNullable<S>["markets"] }) {
  const top = m.outcomes.slice(0, 3);
  const binary = m.outcomes.length === 2 && /^(yes|no)$/i.test(m.outcomes[0]!.name);
  const yes = m.outcomes[0]?.prob ?? 0;
  return (
    <a className="pm" href={m.url} target="_blank" rel="noreferrer" onClick={(e) => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); openStory({ kind: "market", item: m, who: person, more }); }}>
      <div className="pm-h">
        {m.image ? <img className="pm-img" src={m.image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }} /> : null}
        <span className="pm-q clamp2">{m.question}</span>
        {binary && <span className="pm-ring" style={{ ["--p" as string]: yes }}><b className="num">{odds(yes)}%</b><small>chance</small></span>}
      </div>
      {binary ? (
        <div className="pm-yn">
          <span className="y">Yes {odds(yes)}¢</span>
          <span className="n">No {odds(1 - yes)}¢</span>
        </div>
      ) : (
        <div className="pm-outs">
          {top.map((o) => (
            <div key={o.name} className="pm-o" style={{ ["--w" as string]: `${Math.max(2, o.prob * 100)}%` }}><span className="clamp1">{o.name}</span><b className="num">{odds(o.prob)}%</b></div>
          ))}
        </div>
      )}
      <div className="pm-f muted sm">{who && <span>{who} · </span>}<span className="num">{compactUsd(m.volumeUsd)} vol</span>{m.endDate && <span> · ends {new Date(m.endDate).toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(new Date(m.endDate).getFullYear() !== new Date().getFullYear() ? { year: "numeric" } : {}) })}</span>}</div>
    </a>
  );
}

export function PostsList({ s, loading, now }: { s: S; loading: boolean; now: number }) {
  if (!s) return loading ? <Loading /> : <div className="empty">Posts are reconnecting.</div>;
  if (!s.xEnabled) {
    return (
      <div className="empty">
        <Icon name="xlogo" size={26} />
        <div style={{ marginTop: 10 }}>Live posts from {s.person.xHandle ? <a className="up" href={`https://x.com/${s.person.xHandle}`} target="_blank" rel="noreferrer">@{s.person.xHandle}</a> : "X"} appear here once the X feed is connected.</div>
      </div>
    );
  }
  if (!s.posts.length) return <div className="empty">No posts in the last week.</div>;
  return (
    <ul className="list">
      {s.posts.map((t) => (
        <li key={t.id}>
          <a href={t.url} target="_blank" rel="noreferrer" style={{ display: "block" }} onClick={(e) => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); openStory({ kind: "post", item: t, who: s.person, more: s.posts }); }}>
            <div className="muted sm"><strong style={{ color: "var(--text)" }}>{t.author}</strong> @{t.handle} · {ago(t.createdAt, now)}</div>
            <div style={{ marginTop: 6, whiteSpace: "pre-wrap" }}>{t.text}</div>
            <div className="muted num sm" style={{ marginTop: 6 }}>{t.likes.toLocaleString()} likes · {t.reposts.toLocaleString()} reposts</div>
          </a>
        </li>
      ))}
    </ul>
  );
}

