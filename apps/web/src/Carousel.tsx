import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Wire } from "./api";
import { Favicon, Tag, Thumb } from "./News";
import { openStory } from "./Story";
import { Avatar, Icon, ago, compactUsd, odds, useNow } from "./ui";

/** Horizontal scroll-snap carousel: arrows, drag/swipe, gentle autoplay that pauses on hover or focus, and a progress rail. */
export function Carousel({ id, kicker, title, sub, children, auto = 5200 }: { id: string; kicker: ReactNode; title: string; sub?: string; children: ReactNode[]; auto?: number }) {
  const track = useRef<HTMLDivElement>(null);
  const [prog, setProg] = useState(0);
  const [atStart, setAtStart] = useState(true);
  const [atEnd, setAtEnd] = useState(false);
  const paused = useRef(false);

  const step = (dir: 1 | -1) => {
    const t = track.current;
    if (!t) return;
    const card = t.firstElementChild as HTMLElement | null;
    const w = card ? card.offsetWidth + 14 : t.clientWidth * 0.8;
    if (dir === 1 && t.scrollLeft + t.clientWidth >= t.scrollWidth - 4) t.scrollTo({ left: 0, behavior: "smooth" });
    else t.scrollBy({ left: dir * w, behavior: "smooth" });
  };

  useEffect(() => {
    const t = track.current;
    if (!t) return;
    const on = () => {
      const max = t.scrollWidth - t.clientWidth;
      setProg(max > 0 ? t.scrollLeft / max : 0);
      setAtStart(t.scrollLeft < 4);
      setAtEnd(t.scrollLeft >= max - 4);
    };
    on();
    t.addEventListener("scroll", on, { passive: true });
    addEventListener("resize", on);
    return () => { t.removeEventListener("scroll", on); removeEventListener("resize", on); };
  }, [children.length]);

  useEffect(() => {
    if (!auto || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const i = setInterval(() => { if (!paused.current && document.visibilityState === "visible") step(1); }, auto);
    return () => clearInterval(i);
  }, [auto]);

  return (
    <section className="crs" aria-labelledby={`${id}-h`}
      onMouseEnter={() => (paused.current = true)} onMouseLeave={() => (paused.current = false)}
      onFocus={() => (paused.current = true)} onBlur={() => (paused.current = false)}>
      <div className="crs-h">
        <div>
          <div className="kicker-chip">{kicker}</div>
          <h2 id={`${id}-h`}>{title}</h2>
          {sub && <p>{sub}</p>}
        </div>
        <div className="crs-nav">
          <button type="button" onClick={() => step(-1)} disabled={atStart} aria-label="Previous"><Icon name="back" size={16} /></button>
          <button type="button" onClick={() => step(1)} aria-label={atEnd ? "Back to start" : "Next"}><Icon name="chev" size={16} /></button>
        </div>
      </div>
      <div className={`crs-view${atStart ? "" : " fade-l"}${atEnd ? "" : " fade-r"}`}>
        <div className="crs-track" ref={track} role="list">
          {children.map((c, i) => <div key={i} className="crs-item" role="listitem" style={{ animationDelay: `${Math.min(i, 8) * 0.05}s` }}>{c}</div>)}
        </div>
      </div>
      <div className="crs-rail" aria-hidden="true"><i style={{ transform: `translateX(${prog * 300}%)` }} /></div>
    </section>
  );
}

/** Trending news and trending prediction markets, ranked from the live wire. */
export function Trending({ wire }: { wire: Wire | null }) {
  const now = useNow(30_000);
  if (!wire) return null;

  // News: breaking first, then strongest signal, then freshest; prefer stories with a picture.
  const hrs = (iso: string) => (now - new Date(iso).getTime()) / 3_600_000;
  const news = [...wire.news]
    .map((n) => ({ n, s: (n.breaking ? 3 : 0) + Math.abs(n.score ?? 0) * 2 + (n.image ? 1.5 : 0) + (n.call && n.call !== "watch" ? 1 : 0) - hrs(n.publishedAt) / 12 }))
    .sort((a, b) => b.s - a.s)
    .slice(0, 12)
    .map((x) => x.n);

  const markets = [...wire.markets].sort((a, b) => b.volume24hUsd - a.volume24hUsd).slice(0, 12);

  return (
    <div className="section trending">
      {news.length > 0 && (
        <Carousel id="tr-news" kicker={<><Icon name="fire" size={12} />Trending now</>} title="Trending news" sub="The stories moving attention right now. Tap one to read it here.">
          {news.map((n, i) => (
            <button key={n.url + i} type="button" className="tn" onClick={() => openStory({ kind: "news", item: n, who: n.person, more: wire.news })}>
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
          ))}
        </Carousel>
      )}

      {markets.length > 0 && (
        <Carousel id="tr-mkts" kicker={<><Icon name="chart" size={12} />Most traded today</>} title="Trending markets" sub="Prediction markets on our names, ranked by 24h volume." auto={6400}>
          {markets.map((m, i) => {
            const yes = m.outcomes[0];
            const binary = m.outcomes.length === 2 && /^(yes|no)$/i.test(m.outcomes[0]!.name);
            return (
              <button key={m.question + i} type="button" className="tm" onClick={() => openStory({ kind: "market", item: m, who: m.person, more: wire.markets })}>
                <div className="tm-h">
                  {m.image ? <img src={m.image} alt="" referrerPolicy="no-referrer" loading="lazy" onError={(e) => { (e.target as HTMLImageElement).style.visibility = "hidden"; }} /> : <span className="tm-ph" />}
                  <span className="tm-q clamp3">{m.question}</span>
                </div>
                {binary ? (
                  <div className="tm-bin">
                    <div className="tm-bar"><i style={{ width: `${(yes?.prob ?? 0) * 100}%` }} /></div>
                    <div className="tm-yn"><span className="up">Yes {odds(yes?.prob ?? 0)}%</span><span className="down">No {odds(1 - (yes?.prob ?? 0))}%</span></div>
                  </div>
                ) : (
                  <div className="tm-outs">
                    {m.outcomes.slice(0, 2).map((o) => <div key={o.name}><span className="clamp1">{o.name}</span><b className="num">{odds(o.prob)}%</b></div>)}
                  </div>
                )}
                <div className="tm-f">
                  <span><Avatar id={m.person.id} name={m.person.name} size={18} />${m.person.ticker}</span>
                  <span className="num">{compactUsd(m.volume24hUsd)} <small>24h</small></span>
                </div>
              </button>
            );
          })}
        </Carousel>
      )}
    </div>
  );
}
