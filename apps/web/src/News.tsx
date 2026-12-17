import { useState } from "react";
import type { Headline, Who } from "./api";
import { Avatar, ago } from "./ui";
import { openStory } from "./Story";

type Listed = Headline & { person?: Who };
const opener = (n: Listed, who?: Who, more?: Listed[]) => (e: React.MouseEvent) => {
  if (e.metaKey || e.ctrlKey || e.shiftKey) return;
  e.preventDefault();
  openStory({ kind: "news", item: n, who, more });
};

/** Call / put / watch tag. */
export function Tag({ c, short }: { c?: string; short?: boolean }) {
  const k = c ?? "watch";
  const label = k === "call" ? (short ? "CALL" : "CALL ▲") : k === "put" ? (short ? "PUT" : "PUT ▼") : "WATCH";
  return <span className={`cp ${k}`}>{label}</span>;
}

/** Publisher favicon, falling back to the first letter of the source. */
export function Favicon({ domain, source, size = 16 }: { domain?: string | null; source: string; size?: number }) {
  const [bad, setBad] = useState(false);
  if (!domain || bad) return <span className="fav fav-l" style={{ width: size, height: size, fontSize: size * 0.6 }} aria-hidden="true">{source.charAt(0)}</span>;
  return <img className="fav" src={`https://www.google.com/s2/favicons?domain=${domain}&sz=64`} width={size} height={size} alt="" loading="lazy" onError={() => setBad(true)} />;
}

/** Article image with a branded fallback when there's no image or it fails. */
/** Bing's top image result for a headline (same as the API's fallback). */
export function headlineImage(title: string): string {
  const q = title.replace(/[|–—:'"‘’“”]/g, " ").replace(/\s+/g, " ").trim().slice(0, 120);
  return `https://tse1.mm.bing.net/th?q=${encodeURIComponent(q)}&w=640&h=360&c=7&rs=1&p=0`;
}

export function Thumb({ src: given, who, className, title, source }: { src?: string | null; who?: Who; className: string; title: string; source?: string }) {
  // Publisher image first, then the headline's image-search result, then the branded tile.
  const [tries, setTries] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const chain = [given, headlineImage(title)].filter((u, i, a): u is string => !!u && a.indexOf(u) === i);
  const src = chain[tries];
  if (!src) {
    return (
      <div className={`${className} thumb-fb`} aria-hidden="true" data-k={(who?.id ?? title).length % 4}>
        <span className="fb-q">“</span>
        <span className="fb-src">{source ?? ""}</span>
        {who && <span className="fb-who"><Avatar id={who.id} name={who.name} size={22} />${who.ticker}</span>}
      </div>
    );
  }
  return (
    <div className={`${className}${loaded ? " is-loaded" : ""}`}>
      <img key={src} src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onLoad={() => setLoaded(true)} onError={() => { setLoaded(false); setTries((t) => t + 1); }} />
    </div>
  );
}

/** Big lead story: image, tags over the image, headline and standfirst below. */
export function NewsLead({ n, who, now, more }: { n: Listed; who?: Who; now: number; more?: Listed[] }) {
  return (
    <a className="nlead" href={n.url} target="_blank" rel="noreferrer" onClick={opener(n, who, more)}>
      <div className="nlead-media">
        <Thumb src={n.image} who={who} className="nimg" title={n.title} source={n.source} />
        <div className="nlead-tags">
          {n.breaking && <span className="brk-chip"><span className="dot" />BREAKING</span>}
          <Tag c={n.call} />
        </div>
      </div>
      <div className="nlead-body">
        <div className="nmeta"><Favicon domain={n.domain} source={n.source} />{n.source}<span>·</span>{ago(n.publishedAt, now)}{who && <><span>·</span>${who.ticker}</>}</div>
        <h4 className="hl">{n.title}</h4>
        {n.summary && <p className="nsum clamp2">{n.summary}</p>}
      </div>
    </a>
  );
}

/** Compact story: text on the left, square thumbnail on the right. */
export function NewsRow({ n, who, now, more }: { n: Listed; who?: Who; now: number; more?: Listed[] }) {
  return (
    <a className="nrow2" href={n.url} target="_blank" rel="noreferrer" onClick={opener(n, who, more)}>
      <div className="nrow2-b">
        <div className="nmeta"><Favicon domain={n.domain} source={n.source} size={14} />{n.source}<span>·</span>{ago(n.publishedAt, now)}{n.breaking && <span className="new">NEW</span>}</div>
        <div className="hl clamp3">{n.title}</div>
        <div className="nrow2-f"><Tag c={n.call} short />{who && <span className="tk"><Avatar id={who.id} name={who.name} size={14} />${who.ticker}</span>}</div>
      </div>
      <Thumb src={n.image} who={who} className="nthumb" title={n.title} source={n.source} />
    </a>
  );
}
