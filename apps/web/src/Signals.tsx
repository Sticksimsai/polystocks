import { useState } from "react";
import type { Who } from "./api";
import { Move, OddsRing, OddsSpark, PMLogo, charted, isBinary } from "./Polymarket";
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
  const binary = isBinary(m);
  const yes = m.outcomes[0]?.prob ?? 0;
  const lines = charted(m);
  const ends = m.endDate ? new Date(m.endDate) : null;
  return (
    <a className="pm" href={m.url} target="_blank" rel="noreferrer" onClick={(e) => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); openStory({ kind: "market", item: m, who: person, more }); }}>
      <div className="pm-h">
        <MarketImg src={m.image} />
        <span className="pm-q clamp3">{m.question}</span>
        {binary && <OddsRing p={yes} size={58} />}
      </div>
      <div className="pm-chart">
        <OddsSpark m={m} h={52} />
        {binary && <Move d={m.outcomes[0]?.change7d} />}
      </div>
      {binary ? (
        <div className="pm-yn">
          <span className="y">Yes <b className="num">{odds(yes)}¢</b></span>
          <span className="n">No <b className="num">{odds(1 - yes)}¢</b></span>
        </div>
      ) : (
        <div className="pm-outs">
          {lines.map((o) => (
            <div key={o.name} className="pm-o" style={{ ["--w" as string]: `${Math.max(2, o.prob * 100)}%`, ["--c" as string]: o.color }}>
              <i className="pm-dot" />
              <span className="clamp1">{o.name}</span>
              <Move d={o.change7d} />
              <b className="num">{odds(o.prob)}%</b>
            </div>
          ))}
        </div>
      )}
      <div className="pm-f">
        <PMLogo />
        {who && <span className="pm-who">{who}</span>}
        <span className="num">{compactUsd(m.volumeUsd)} vol</span>
        {ends && <span>ends {ends.toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(ends.getFullYear() !== new Date().getFullYear() ? { year: "numeric" } : {}) })}</span>}
      </div>
    </a>
  );
}

/** Market artwork, with a Polymarket-badge fallback when there's none or it fails. */
export function MarketImg({ src, size = 44 }: { src?: string | null; size?: number }) {
  const [bad, setBad] = useState(false);
  if (!src || bad) return <span className="pm-img pm-img-fb" style={{ width: size, height: size }}><PMLogo size={Math.round(size * 0.5)} label={false} /></span>;
  return <img className="pm-img" style={{ width: size, height: size }} src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBad(true)} />;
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

