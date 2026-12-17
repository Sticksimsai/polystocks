import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { Video, Wire } from "./api";
import { Favicon, Tag, Thumb } from "./News";
import { MarketImg } from "./Signals";
import { Move, OddsRing, OddsSpark, PMLogo, charted, isBinary } from "./Polymarket";
import { openStory } from "./Story";
import { Avatar, Icon, ago, compact, compactUsd, odds, useNow } from "./ui";

const GAP = 16;

/**
 * Paged carousel that only ever shows whole cards: it fits as many as the
 * width allows (min card width `min`), then slides a full page at a time.
 * Arrows, dots with an autoplay progress fill, swipe/drag, and arrow keys.
 * `render` gets whether the card is on the current page, so videos only
 * play when they can be seen.
 */
export function Carousel<T>({ id, kicker, title, sub, items, render, min = 280, auto = 6000 }: {
  id: string; kicker: ReactNode; title: string; sub?: string; items: T[];
  render: (item: T, i: number, visible: boolean) => ReactNode; min?: number; auto?: number;
}) {
  const view = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  const [page, setPage] = useState(0);
  const [drag, setDrag] = useState(0);
  const [paused, setPaused] = useState(false);
  const [tick, setTick] = useState(0); // restarts the dot's progress fill
  const start = useRef<{ x: number; y: number; t: number } | null>(null);
  const reduce = typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

  useLayoutEffect(() => {
    const el = view.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(e!.contentRect.width));
    ro.observe(el);
    setW(el.getBoundingClientRect().width);
    return () => ro.disconnect();
  }, []);

  const per = Math.max(1, Math.min(items.length || 1, Math.floor((w + GAP) / (min + GAP)) || 1));
  const cardW = w ? (w - GAP * (per - 1)) / per : min;
  const pages = Math.max(1, Math.ceil(items.length / per));
  const cur = Math.min(page, pages - 1);

  const go = useCallback((p: number) => { setPage(((p % pages) + pages) % pages); setTick((t) => t + 1); }, [pages]);

  useEffect(() => {
    if (!auto || reduce || paused || pages < 2) return;
    const t = setTimeout(() => go(cur + 1), auto);
    return () => clearTimeout(t);
  }, [auto, reduce, paused, pages, cur, go, tick]);

  const onDown = (e: React.PointerEvent) => { start.current = { x: e.clientX, y: e.clientY, t: Date.now() }; };
  const onMove = (e: React.PointerEvent) => {
    if (!start.current) return;
    const dx = e.clientX - start.current.x;
    if (Math.abs(dx) > 6 && Math.abs(dx) > Math.abs(e.clientY - start.current.y)) { setDrag(dx); (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId); }
  };
  const onUp = () => {
    if (!start.current) return;
    const fast = Math.abs(drag) > 30 && Date.now() - start.current.t < 250;
    if (Math.abs(drag) > w * 0.18 || fast) go(cur + (drag < 0 ? 1 : -1));
    start.current = null;
    setDrag(0);
  };

  const shift = -cur * (w + GAP) + drag;
  return (
    <section className="crs" aria-roledescription="carousel" aria-labelledby={`${id}-h`}
      onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}
      onKeyDown={(e) => { if (e.key === "ArrowRight") go(cur + 1); if (e.key === "ArrowLeft") go(cur - 1); }}>
      <div className="crs-h">
        <div>
          <div className="kicker-chip">{kicker}</div>
          <h2 id={`${id}-h`}>{title}</h2>
          {sub && <p>{sub}</p>}
        </div>
        {pages > 1 && (
          <div className="crs-nav">
            <span className="crs-count num">{cur + 1} / {pages}</span>
            <button type="button" onClick={() => go(cur - 1)} aria-label="Previous"><Icon name="back" size={16} /></button>
            <button type="button" onClick={() => go(cur + 1)} aria-label="Next"><Icon name="chev" size={16} /></button>
          </div>
        )}
      </div>
      <div className="crs-view" ref={view} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
        <div className={`crs-track${drag ? " dragging" : ""}`} style={{ transform: `translate3d(${shift}px,0,0)`, gap: GAP }} aria-live="polite">
          {items.map((it, i) => {
            const visible = Math.floor(i / per) === cur;
            return (
              <div key={i} className={`crs-item${visible ? " on" : ""}`} style={{ width: cardW, ["--d" as string]: `${(i % per) * 70}ms` }}
                aria-hidden={!visible} role="group" aria-roledescription="slide">
                {render(it, i, visible)}
              </div>
            );
          })}
        </div>
      </div>
      {pages > 1 && (
        <div className="crs-dots" role="tablist" aria-label={`${title} pages`}>
          {Array.from({ length: pages }, (_, p) => (
            <button key={p} type="button" role="tab" aria-selected={p === cur} aria-label={`Page ${p + 1}`} onClick={() => go(p)}>
              {p === cur && !reduce && auto ? <i key={tick} style={{ animationDuration: `${auto}ms`, animationPlayState: paused ? "paused" : "running" }} /> : null}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

/* ---------------- video card: muted looping preview while on screen ---------------- */

function VideoCard({ v, visible, list }: { v: Video; visible: boolean; list: Video[] }) {
  const now = useNow(60_000);
  const frame = useRef<HTMLIFrameElement>(null);
  const [mounted, setMounted] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const reduce = typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Mount the player a beat after the card slides in, drop it when it leaves: only visible clips play.
  useEffect(() => {
    if (!visible || reduce || failed) { setMounted(false); setPlaying(false); return; }
    const t = setTimeout(() => setMounted(true), 650);
    return () => clearTimeout(t);
  }, [visible, reduce, failed]);

  // Listen to the YouTube player: reveal only once it's really playing; fall back to the still on any error.
  useEffect(() => {
    if (!mounted) return;
    const on = (e: MessageEvent) => {
      if (!/youtube(-nocookie)?\.com$/.test(new URL(e.origin).hostname)) return;
      if (e.source !== frame.current?.contentWindow) return;
      let d: { event?: string; info?: unknown } | null = null;
      try { d = typeof e.data === "string" ? JSON.parse(e.data) : e.data; } catch { return; }
      if (!d) return;
      const state = d.event === "onStateChange" ? d.info : d.event === "infoDelivery" ? (d.info as { playerState?: number } | null)?.playerState : undefined;
      if (state === 1) setPlaying(true);
      if (d.event === "onError") { setFailed(true); setPlaying(false); }
    };
    addEventListener("message", on);
    const fail = setTimeout(() => setPlaying((p) => { if (!p) setFailed(true); return p; }), 9000);
    return () => { removeEventListener("message", on); clearTimeout(fail); };
  }, [mounted]);

  const hello = () => {
    const w = frame.current?.contentWindow;
    if (!w) return;
    w.postMessage(JSON.stringify({ event: "listening", id: v.id, channel: "widget" }), "*");
    w.postMessage(JSON.stringify({ event: "command", func: "addEventListener", args: ["onStateChange"], id: v.id, channel: "widget" }), "*");
    w.postMessage(JSON.stringify({ event: "command", func: "addEventListener", args: ["onError"], id: v.id, channel: "widget" }), "*");
  };
  const origin = typeof location !== "undefined" ? encodeURIComponent(location.origin) : "";
  const src = `https://www.youtube-nocookie.com/embed/${v.id}?autoplay=1&mute=1&loop=1&playlist=${v.id}&controls=0&modestbranding=1&playsinline=1&rel=0&disablekb=1&iv_load_policy=3&start=15&enablejsapi=1&origin=${origin}`;
  return (
    <button type="button" className="tv-card" onClick={() => openStory({ kind: "video", item: v, more: list })}>
      <div className="tv-media">
        <img src={v.thumb.replace("hqdefault", "mqdefault")} srcSet={`${v.thumb.replace("hqdefault", "mqdefault")} 320w, ${v.thumb} 480w`} alt="" loading="lazy" referrerPolicy="no-referrer" />
        {mounted && <iframe ref={frame} title={v.title} src={src} allow="autoplay; encrypted-media; picture-in-picture" tabIndex={-1} className={playing ? "ready" : ""} onLoad={hello} />}
        <span className="tv-scrim" />
        <span className={`tv-live${playing ? " on" : ""}`}><span className="dot" />{playing ? "Playing" : "Video"}</span>
        <span className="tv-play" aria-hidden="true"><svg width="22" height="22" viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5z" fill="currentColor" /></svg></span>
        {v.related && <span className="tv-rel">About $ELON</span>}
      </div>
      <div className="tv-b">
        <div className="nmeta"><span className="tv-ch">{v.channel.charAt(0)}</span>{v.channel}<span>·</span>{ago(v.publishedAt, now)}{v.views != null && <><span>·</span>{compact(v.views)} views</>}</div>
        <div className="tv-t clamp2">{v.title}</div>
      </div>
    </button>
  );
}

/** Trending news, news videos and trending prediction markets, ranked from the live wire. */
export function Trending({ wire }: { wire: Wire | null }) {
  const now = useNow(30_000);
  if (!wire) return null;

  const hrs = (iso: string) => (now - new Date(iso).getTime()) / 3_600_000;
  const news = [...wire.news]
    .map((n) => ({ n, s: (n.breaking ? 3 : 0) + Math.abs(n.score ?? 0) * 2 + (n.image ? 1.5 : 0) + (n.call && n.call !== "watch" ? 1 : 0) - hrs(n.publishedAt) / 12 }))
    .sort((a, b) => b.s - a.s).slice(0, 12).map((x) => x.n);
  const markets = [...wire.markets].sort((a, b) => b.volume24hUsd - a.volume24hUsd).slice(0, 12);
  const vids = wire.videos ?? [];

  return (
    <div className="section trending">
      {news.length > 0 && (
        <Carousel id="tr-news" kicker={<><Icon name="fire" size={12} />Trending now</>} title="Trending news" sub="The stories moving attention right now. Tap one to read it here." items={news} min={290}
          render={(n, i) => (
            <button type="button" className="tn" onClick={() => openStory({ kind: "news", item: n, who: n.person, more: wire.news })}>
              <div className="tn-media">
                <Thumb src={n.image} who={n.person} className="nimg" title={n.title} source={n.source} />
                <span className="tn-rank num">{String(i + 1).padStart(2, "0")}</span>
                <div className="tn-tags">{n.breaking && <span className="brk-chip"><span className="dot" />BREAKING</span>}<Tag c={n.call} short /></div>
              </div>
              <div className="tn-b">
                <div className="nmeta"><Favicon domain={n.domain} source={n.source} size={14} />{n.source}<span>·</span>{ago(n.publishedAt, now)}</div>
                <div className="tn-t clamp3">{n.title}</div>
                <div className="tn-f"><Avatar id={n.person.id} name={n.person.name} size={18} />${n.person.ticker}</div>
              </div>
            </button>
          )} />
      )}

      {vids.length > 0 && (
        <Carousel id="tr-video" kicker={<><span className="dot dot-live" />Watch</>} title="News videos" sub="The latest clips from Bloomberg, CNBC and other newsrooms, playing silently. Tap one to watch with sound." items={vids} min={340} auto={9000}
          render={(v, _i, visible) => <VideoCard v={v} visible={visible} list={vids} />} />
      )}

      {markets.length > 0 && (
        <Carousel id="tr-mkts" kicker={<><Icon name="chart" size={12} />Most traded today</>} title="Trending markets" sub="Prediction markets on our names, ranked by 24h volume." items={markets} min={270} auto={7000}
          render={(m) => {
            const yes = m.outcomes[0];
            const binary = isBinary(m);
            return (
              <button type="button" className="tm" onClick={() => openStory({ kind: "market", item: m, who: m.person, more: wire.markets })}>
                <div className="tm-h">
                  <MarketImg src={m.image} size={46} />
                  <span className="tm-q clamp3">{m.question}</span>
                  {binary && <OddsRing p={yes?.prob ?? 0} size={56} />}
                </div>
                <div className="pm-chart tm-chart">
                  <OddsSpark m={m} h={48} />
                  {binary && <Move d={yes?.change7d} />}
                </div>
                {binary ? (
                  <div className="tm-yn"><span className="y">Yes <b className="num">{odds(yes?.prob ?? 0)}¢</b></span><span className="n">No <b className="num">{odds(1 - (yes?.prob ?? 0))}¢</b></span></div>
                ) : (
                  <div className="tm-outs">{charted(m).slice(0, 2).map((o) => (
                    <div key={o.name} style={{ ["--c" as string]: o.color, ["--w" as string]: `${Math.max(2, o.prob * 100)}%` }}><i className="pm-dot" /><span className="clamp1">{o.name}</span><b className="num">{odds(o.prob)}%</b></div>
                  ))}</div>
                )}
                <div className="tm-f">
                  <PMLogo />
                  <span className="num">{compactUsd(m.volume24hUsd)} <small>24h</small></span>
                </div>
              </button>
            );
          }} />
      )}
    </div>
  );
}
