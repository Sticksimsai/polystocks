import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Headline, PMarket, Post, Video, Who } from "./api";
import { Favicon, Tag, Thumb } from "./News";
import { Move, OddsChart, OddsRing, PMLogo } from "./Polymarket";
import { MarketImg } from "./Signals";
import { SERIES } from "./Viz";
import { Avatar, Icon, Logo, ago, compactUsd, href, odds } from "./ui";

/* ------------------------------------------------------------------ *
 * One pop-up for everything on the wire: news stories, Polymarket
 * calls and X posts open here in Popstocks' own UI instead of sending
 * people off-site. The original source stays credited at the bottom.
 * ------------------------------------------------------------------ */

type N = Headline & { person?: Who };
type M = PMarket & { person?: Who };
type P = Post & { person?: Who };
export type Story =
  | { kind: "news"; item: N; who?: Who; more?: N[] }
  | { kind: "market"; item: M; who?: Who; more?: M[] }
  | { kind: "post"; item: P; who?: Who; more?: P[] }
  | { kind: "video"; item: Video & { person?: Who }; who?: Who; more?: Video[] };

let current: Story | null = null;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

export function openStory(s: Story) {
  current = s;
  emit();
}
export function closeStory() {
  current = null;
  emit();
}
function useStory() {
  return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => current);
}

/** Make any element open a story on click / Enter, without leaving the page. */
export function storyProps(s: () => Story) {
  return {
    role: "button" as const,
    tabIndex: 0,
    onClick: (e: React.MouseEvent) => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); openStory(s()); },
    onKeyDown: (e: React.KeyboardEvent) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openStory(s()); } },
  };
}

const READ: Record<string, { t: string; b: string }> = {
  call: { t: "Bullish read", b: "The AI desk scores this story as positive attention. Stories like this push the treasury towards long positions and bigger buybacks." },
  put: { t: "Bearish read", b: "The AI desk scores this story as negative attention. Stories like this push the treasury towards hedges or short positions." },
  watch: { t: "Neutral read", b: "The AI desk is tracking this story but it doesn't move the treasury on its own. It's weighed with the rest of the flow." },
};

export function StoryModal() {
  const s = useStory();
  const box = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!s) return;
    const prev = document.activeElement as HTMLElement | null;
    const on = (e: KeyboardEvent) => { if (e.key === "Escape") closeStory(); };
    addEventListener("keydown", on);
    const sw = innerWidth - document.documentElement.clientWidth;
    document.documentElement.style.overflow = "hidden";
    document.documentElement.style.paddingRight = sw ? `${sw}px` : "";
    box.current?.focus();
    return () => {
      removeEventListener("keydown", on);
      document.documentElement.style.overflow = "";
      document.documentElement.style.paddingRight = "";
      prev?.focus?.();
    };
  }, [!!s]);
  useEffect(() => { body.current?.scrollTo({ top: 0 }); }, [s]);

  if (!s) return null;
  const who = s.who ?? s.item.person ?? (s.kind === "video" && s.item.related ? { id: "elon", name: "Elon Musk", ticker: "ELON" } : undefined);
  const label = s.kind === "news" ? "Popstocks Wire" : s.kind === "market" ? "Prediction call" : s.kind === "video" ? "News video" : "Social pulse";
  const ic = s.kind === "news" ? "news" : s.kind === "market" ? "chart" : s.kind === "video" ? "pulse" : "xlogo";

  return (
    <div className="sm-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) closeStory(); }}>
      <div className="smodal" role="dialog" aria-modal="true" aria-label={label} tabIndex={-1} ref={box}>
        <header className="sm-top">
          <span className="sm-brand"><Logo size={20} /><b>Popstocks</b><span className="sm-kind"><Icon name={ic} size={12} />{label}</span></span>
          <button type="button" className="sm-x" onClick={closeStory} aria-label="Close"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg></button>
        </header>
        <div className="sm-body" ref={body}>
          {s.kind === "news" && <NewsView s={s} who={who} />}
          {s.kind === "market" && <MarketView s={s} who={who} />}
          {s.kind === "post" && <PostView s={s} who={who} />}
          {s.kind === "video" && <VideoView s={s} who={who} />}
        </div>
      </div>
    </div>
  );
}

function TokenStrip({ who, note }: { who?: Who; note: string }) {
  if (!who) return null;
  return (
    <div className="sm-token">
      <Avatar id={who.id} name={who.name} size={40} />
      <div className="sm-token-t"><b>${who.ticker}</b><span>{who.name} · {note}</span></div>
      <a className="btn btn-white sm-trade" href={href.terminal(who.id)} onClick={() => closeStory()}>Trade ${who.ticker}<Icon name="right" size={15} /></a>
    </div>
  );
}

function Source({ label, url, name }: { label: string; url: string; name: string }) {
  return (
    <footer className="sm-src">
      <span>{label} <b>{name}</b></span>
      <a href={url} target="_blank" rel="noreferrer">Open original <Icon name="ext" size={12} /></a>
    </footer>
  );
}

function NewsView({ s, who }: { s: Extract<Story, { kind: "news" }>; who?: Who }) {
  const n = s.item;
  const now = Date.now();
  const r = READ[n.call ?? "watch"]!;
  const more = (s.more ?? []).filter((m) => m.url !== n.url && (!who || !m.person || m.person.id === who.id)).slice(0, 4);
  return (
    <>
      <div className="sm-media">
        <Thumb src={n.image} who={who} className="nimg" title={n.title} source={n.source} />
        <div className="nlead-tags">{n.breaking && <span className="brk-chip"><span className="dot" />BREAKING</span>}<Tag c={n.call} /></div>
      </div>
      <div className="sm-pad">
        <div className="nmeta"><Favicon domain={n.domain} source={n.source} />{n.source}<span>·</span>{ago(n.publishedAt, now)}<span>·</span>{new Date(n.publishedAt).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</div>
        <h2 className="sm-h">{n.title}</h2>
        {n.summary ? <p className="sm-lede">{n.summary}</p> : <p className="sm-lede muted">No summary from the publisher. Open the original for the full story.</p>}

        <div className={`sm-read ${n.call ?? "watch"}`}>
          <div className="sm-read-h"><span className="sm-read-k">AI desk</span><Tag c={n.call} /></div>
          <b>{r.t}</b>
          <p>{r.b}</p>
        </div>

        <TokenStrip who={who} note="tracked by this story" />

        {more.length > 0 && (
          <div className="sm-more">
            <h4>More on ${who?.ticker ?? "this"}</h4>
            <ul>
              {more.map((m, i) => (
                <li key={i} {...storyProps(() => ({ ...s, item: m }))}>
                  <Thumb src={m.image} who={who} className="sm-more-img" title={m.title} source={m.source} />
                  <div><div className="nmeta"><Favicon domain={m.domain} source={m.source} size={13} />{m.source}<span>·</span>{ago(m.publishedAt, now)}</div><div className="hl clamp2">{m.title}</div></div>
                  <Tag c={m.call} short />
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      <Source label="Reported by" name={n.source} url={n.url} />
    </>
  );
}

function MarketView({ s, who }: { s: Extract<Story, { kind: "market" }>; who?: Who }) {
  const m = s.item;
  const binary = m.outcomes.length === 2 && /^(yes|no)$/i.test(m.outcomes[0]!.name);
  const yes = m.outcomes[0]?.prob ?? 0;
  const lead = [...m.outcomes].sort((a, b) => b.prob - a.prob)[0];
  const ends = m.endDate ? new Date(m.endDate) : null;
  const days = ends ? Math.ceil((ends.getTime() - Date.now()) / 86_400_000) : null;
  const more = (s.more ?? []).filter((x) => x.question !== m.question && (!who || !x.person || x.person.id === who.id)).slice(0, 4);
  return (
    <>
      <div className="sm-pad">
        <div className="sm-mhead">
          <MarketImg src={m.image} size={56} />
          <div>
            <PMLogo size={15} />
            <h2 className="sm-h">{m.question}</h2>
          </div>
        </div>

        <OddsChart m={m} />

        {binary ? (
          <div className="sm-yn">
            <OddsRing p={yes} size={108} stroke={8} big />
            <div className="sm-yn-b">
              <div className="sm-ob y" style={{ ["--w" as string]: `${yes * 100}%` }}><span>Yes</span><b className="num">{odds(yes)}¢</b></div>
              <div className="sm-ob n" style={{ ["--w" as string]: `${(1 - yes) * 100}%` }}><span>No</span><b className="num">{odds(1 - yes)}¢</b></div>
            </div>
          </div>
        ) : (
          <div className="sm-outs">
            {m.outcomes.slice(0, 8).map((o, i) => (
              <div key={o.name} className={`sm-ob${o === lead ? " lead" : ""}`} style={{ ["--w" as string]: `${Math.max(1.5, o.prob * 100)}%`, ["--c" as string]: i < 3 ? SERIES[i] : "#5a5a5e" }}>
                <OddsRing p={o.prob} size={30} stroke={3.5} label="" />
                <span className="clamp1">{o.name}</span><Move d={o.change7d} /><b className="num">{odds(o.prob)}%</b>
              </div>
            ))}
          </div>
        )}

        <div className="sm-stats">
          <div><span>Volume</span><b className="num">{compactUsd(m.volumeUsd)}</b></div>
          <div><span>24h volume</span><b className="num">{compactUsd(m.volume24hUsd)}</b></div>
          <div><span>Resolves</span><b className="num">{ends ? ends.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "Open"}</b>{days != null && days >= 0 && <small>{days === 0 ? "today" : `in ${days}d`}</small>}</div>
        </div>

        <div className="sm-read watch">
          <div className="sm-read-h"><span className="sm-read-k">AI desk</span><span className="cp watch">ODDS</span></div>
          <b>{binary ? `Market says ${odds(yes)}% yes` : `Favourite: ${lead?.name} at ${odds(lead?.prob ?? 0)}%`}</b>
          <p>The AI desk reads prediction-market odds alongside the news. Sharp moves in calls like this one feed into how the treasury positions around {who?.name ?? "this name"}.</p>
        </div>

        <TokenStrip who={who} note="linked to this call" />

        {more.length > 0 && (
          <div className="sm-more">
            <h4>More calls on ${who?.ticker ?? "this"}</h4>
            <ul>
              {more.map((x, i) => {
                const p = x.outcomes[0];
                return (
                  <li key={i} {...storyProps(() => ({ ...s, item: x }))}>
                    <MarketImg src={x.image} size={44} />
                    <div><div className="hl clamp2">{x.question}</div><div className="nmeta">{p?.name} · {compactUsd(x.volumeUsd)} vol</div></div>
                    {p && <OddsRing p={p.prob} size={40} stroke={3.5} label="" />}
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>
      <Source label="Odds from" name="Polymarket" url={m.url} />
    </>
  );
}

function PostView({ s, who }: { s: Extract<Story, { kind: "post" }>; who?: Who }) {
  const p = s.item;
  return (
    <>
      <div className="sm-pad">
        <div className="sm-post-h">
          {p.avatar ? <img src={p.avatar} alt="" width={44} height={44} style={{ borderRadius: "50%" }} /> : who ? <Avatar id={who.id} name={who.name} size={44} /> : null}
          <div><b>{p.author}</b><span className="muted">@{p.handle} · {ago(p.createdAt)}</span></div>
        </div>
        <p className="sm-post">{p.text}</p>
        <div className="sm-stats">
          <div><span>Likes</span><b className="num">{p.likes.toLocaleString()}</b></div>
          <div><span>Reposts</span><b className="num">{p.reposts.toLocaleString()}</b></div>
          <div><span>Posted</span><b className="num">{new Date(p.createdAt).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</b></div>
        </div>
        <TokenStrip who={who} note="mentioned in this post" />
      </div>
      <Source label="Posted on" name="X" url={p.url} />
    </>
  );
}

function PlayerFrame({ v }: { v: Extract<Story, { kind: "video" }>["item"] }) {
  const ref = useRef<HTMLIFrameElement>(null);
  const [blocked, setBlocked] = useState(false);
  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.source !== ref.current?.contentWindow) return;
      try {
        const d = typeof e.data === "string" ? JSON.parse(e.data) : e.data;
        if (d?.event === "onError") setBlocked(true);
      } catch { /* not ours */ }
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, []);
  const hello = () => {
    const w = ref.current?.contentWindow;
    if (!w) return;
    w.postMessage(JSON.stringify({ event: "listening", id: v.id }), "*");
    w.postMessage(JSON.stringify({ event: "command", func: "addEventListener", args: ["onError"] }), "*");
  };
  if (blocked) {
    return (
      <a className="sm-video sm-video-off" href={v.url} target="_blank" rel="noreferrer">
        <img src={v.thumb} alt="" referrerPolicy="no-referrer" />
        <span className="sm-video-msg"><b>{v.channel} only allows this clip on YouTube</b><span className="btn btn-white">Watch on YouTube <Icon name="ext" size={13} /></span></span>
      </a>
    );
  }
  const origin = encodeURIComponent(window.location.origin);
  return (
    <div className="sm-video">
      <iframe ref={ref} title={v.title} onLoad={hello}
        src={`https://www.youtube-nocookie.com/embed/${v.id}?autoplay=1&rel=0&modestbranding=1&playsinline=1&enablejsapi=1&origin=${origin}`}
        allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen />
    </div>
  );
}

function VideoView({ s, who }: { s: Extract<Story, { kind: "video" }>; who?: Who }) {
  const v = s.item;
  const now = Date.now();
  const more = (s.more ?? []).filter((x) => x.id !== v.id).slice(0, 4);
  return (
    <>
      <PlayerFrame key={v.id} v={v} />
      <div className="sm-pad">
        <div className="nmeta"><span className="tv-ch">{v.channel.charAt(0)}</span>{v.channel}<span>·</span>{ago(v.publishedAt, now)}{v.views != null && <><span>·</span>{v.views.toLocaleString()} views</>}</div>
        <h2 className="sm-h">{v.title}</h2>
        {who && <TokenStrip who={who} note="in the news" />}
        {more.length > 0 && (
          <div className="sm-more">
            <h4>More videos</h4>
            <ul>
              {more.map((m) => (
                <li key={m.id} {...storyProps(() => ({ ...s, item: m }))}>
                  <img className="sm-more-img" src={m.thumb.replace("hqdefault", "mqdefault")} alt="" referrerPolicy="no-referrer" />
                  <div><div className="hl clamp2">{m.title}</div><div className="nmeta">{m.channel} · {ago(m.publishedAt, now)}</div></div>
                  <span className="tv-mini"><svg width="12" height="12" viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5z" fill="currentColor" /></svg></span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      <Source label="Video from" name={`${v.channel} on YouTube`} url={v.url} />
    </>
  );
}
