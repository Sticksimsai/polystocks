// Live signals the site shows next to each person: news, prediction-market
// odds, posts on X and market prices. Fetched server-side (no CORS issues,
// keys stay on the server) and cached briefly so the site can poll freely.

export interface Profile {
  id: string;
  name: string;
  ticker: string;
  keywords: string[];
  xHandle?: string;
  polymarketQuery?: string;
  perps?: string[];
}

/** Built-in profiles so the site shows live signals before tokens launch. */
/** Funds that are live or launching. Elon is the first and, for now, the only one. */
export const PROFILES: Profile[] = [
  { id: "elon", name: "Elon Musk", ticker: "ELON", keywords: ["Elon Musk"], xHandle: "elonmusk", polymarketQuery: "Elon Musk", perps: ["TSLA", "DOGE"] },
];

export type Call = "call" | "put" | "watch";
export interface Headline {
  title: string; source: string; url: string; publishedAt: string; call: Call; score: number; breaking: boolean;
  /** Article thumbnail (Bing News), when there is one. */
  image?: string | null;
  /** One-line standfirst, when there is one. */
  summary?: string | null;
  /** Publisher domain, for the favicon. */
  domain?: string | null;
}
export interface Outcome { name: string; prob: number; token?: string; history?: [number, number][]; change7d?: number | null }
export interface Market { question: string; outcomes: Outcome[]; volumeUsd: number; volume24hUsd: number; url: string; endDate: string | null; image?: string | null }
export interface Post { id: string; text: string; author: string; handle: string; avatar: string | null; url: string; createdAt: string; likes: number; reposts: number }

const UA = { "user-agent": "polystocks-signals/1.0 (+https://github.com/Sticksimsai/polystocks)" };

// ---------------- tiny TTL cache with in-flight de-duplication ----------------

const cache = new Map<string, { at: number; ttl: number; value: Promise<unknown> }>();
export function cached<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < hit.ttl) return hit.value as Promise<T>;
  const value = load().catch((err) => {
    cache.delete(key); // don't cache failures
    throw err;
  });
  cache.set(key, { at: Date.now(), ttl: ttlMs, value });
  return value;
}

async function getJson<T>(url: string, init?: RequestInit, timeoutMs = 8000): Promise<T> {
  const res = await fetch(url, { ...init, headers: { ...UA, ...(init?.headers ?? {}) }, signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`${new URL(url).host} ${res.status}`);
  return (await res.json()) as T;
}

// ---------------- news (Google News RSS) ----------------

// ---------------- headline sentiment → call / put ----------------
// A small finance lexicon. Deliberately simple and transparent: the site
// labels these as a read of the headline, not a trade recommendation.
const BULL = ["surge", "soar", "jump", "climb", "rally", "beat", "beats", "record", "gain", "gains", "rise", "rises", "rising", "up", "win", "wins", "won", "approve", "approved", "approval", "launch", "launches", "deal", "partnership", "boost", "boosts", "strong", "growth", "profit", "upgrade", "upgraded", "breakthrough", "expands", "expansion", "tops", "best", "bullish", "higher", "success", "successful", "acquire", "invest", "investment", "funding", "raises", "milestone", "praise", "backs", "endorse", "endorses", "first"];
const BEAR = ["fall", "falls", "drop", "drops", "plunge", "plunges", "slump", "crash", "sink", "sinks", "tumble", "miss", "misses", "loss", "losses", "lawsuit", "sue", "sued", "probe", "investigation", "fraud", "scandal", "ban", "banned", "fine", "fined", "recall", "delay", "delayed", "cut", "cuts", "layoff", "layoffs", "fire", "fired", "resign", "resigns", "quit", "decline", "declines", "weak", "warning", "warns", "downgrade", "downgraded", "bearish", "lower", "fail", "fails", "failed", "attack", "criticism", "slams", "smuggler", "smuggling", "alleged", "accused", "charges", "crisis", "war", "tariff", "tariffs", "threat", "threatens", "out"];

export function sentiment(title: string): { call: Call; score: number } {
  const words = title.toLowerCase().replace(/[^a-z0-9\s'-]/g, " ").split(/\s+/);
  let score = 0;
  for (const w of words) {
    if (BULL.includes(w)) score += 1;
    if (BEAR.includes(w)) score -= 1;
  }
  return { call: score > 0 ? "call" : score < 0 ? "put" : "watch", score };
}

export function parseRss(xml: string, limit: number): Headline[] {
  const tag = (s: string, name: string) =>
    (s.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`))?.[1] ?? "").replace(/^<!\[CDATA\[|\]\]>$/g, "").trim();
  const decode = (s: string) =>
    s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
  return xml.split("<item>").slice(1, limit + 1).map((it) => {
    const source = decode(tag(it, "source"));
    let title = decode(tag(it, "title"));
    if (source && title.endsWith(` - ${source}`)) title = title.slice(0, -(source.length + 3));
    const pub = tag(it, "pubDate");
    const publishedAt = pub ? new Date(pub).toISOString() : new Date().toISOString();
    const { call, score } = sentiment(title);
    return { title, source, url: tag(it, "link"), publishedAt, call, score, breaking: Date.now() - Date.parse(publishedAt) < 90 * 60_000 };
  });
}

function googleNews(keywords: string[], limit: number): Promise<Headline[]> {
  const q = keywords.map((k) => `"${k}"`).join(" OR ");
  return cached(`gnews:${q}`, 3 * 60_000, async () => {
    const url = `https://news.google.com/rss/search?q=${encodeURIComponent(q)}+when:2d&hl=en-GB&gl=GB&ceid=GB:en`;
    const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`news ${res.status}`);
    const items = parseRss(await res.text(), 40);
    const seen = new Set<string>();
    return items
      .filter((h) => { const k = h.title.toLowerCase().slice(0, 70); if (seen.has(k)) return false; seen.add(k); return true; })
      .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))
      .slice(0, limit);
  });
}

const decodeXml = (s: string) =>
  s.replace(/^<!\[CDATA\[|\]\]>$/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&apos;/g, "'").trim();

/** Bing News RSS: same kind of headlines, plus a thumbnail, a standfirst and the publisher's own link. */
export function parseBingRss(xml: string, limit: number): Headline[] {
  const tag = (s: string, name: string) => decodeXml(s.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`))?.[1] ?? "");
  return xml.split("<item>").slice(1, limit + 1).map((it) => {
    const title = tag(it, "title");
    const link = tag(it, "link");
    let url = link;
    try { url = new URL(link).searchParams.get("url") ?? link; } catch { /* keep the bing link */ }
    let domain: string | null = null;
    try { domain = new URL(url).hostname.replace(/^www\./, ""); } catch { /* none */ }
    const source = tag(it, "News:Source").replace(/ on MSN$/, "");
    const img = tag(it, "News:Image");
    const pub = tag(it, "pubDate");
    const publishedAt = pub ? new Date(pub).toISOString() : new Date().toISOString();
    const { call, score } = sentiment(title);
    return {
      title, source, url, publishedAt, call, score, breaking: false, domain,
      image: img ? `${img.replace(/^http:/, "https:")}&w=640&h=360&c=14` : null,
      summary: tag(it, "description") || null,
    };
  });
}

function bingNews(keywords: string[], limit: number): Promise<Headline[]> {
  const q = keywords.map((k) => `"${k}"`).join(" OR ");
  return cached(`bnews:${q}`, 3 * 60_000, async () => {
    const res = await fetch(`https://www.bing.com/news/search?q=${encodeURIComponent(q)}&format=rss&qft=sortbydate%3d%221%22`, {
      headers: UA, signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error(`bing ${res.status}`);
    return parseBingRss(await res.text(), limit);
  });
}

/** Bing image-search thumbnail for a headline (16:9, cropped to fill). */
export function headlineImage(title: string): string {
  const q = title.replace(/[|–—:'"‘’“”]/g, " ").replace(/\s+/g, " ").trim().slice(0, 120);
  return `https://tse1.mm.bing.net/th?q=${encodeURIComponent(q)}&w=640&h=360&c=7&rs=1&p=0`;
}

const normTitle = (t: string) => t.toLowerCase().replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ").slice(0, 60);

/**
 * Headlines from Google News and Bing News, merged and de-duplicated.
 * Bing brings images and standfirsts; a Google story that matches a Bing
 * one by title borrows its image. Either source can fail on its own.
 */
export async function news(keywords: string[], limit = 12): Promise<Headline[]> {
  const [g, b] = await Promise.allSettled([googleNews(keywords, 40), bingNews(keywords, 30)]);
  const gl = g.status === "fulfilled" ? g.value : [];
  const bl = b.status === "fulfilled" ? b.value : [];
  if (!gl.length && !bl.length) throw new Error(g.status === "rejected" ? String(g.reason) : "no news");
  const byTitle = new Map(bl.map((h) => [normTitle(h.title), h]));
  const out = new Map<string, Headline>();
  for (const h of gl) {
    const k = normTitle(h.title);
    const m = byTitle.get(k);
    out.set(k, m ? { ...h, image: m.image, summary: m.summary, domain: m.domain } : h);
  }
  for (const h of bl) if (!out.has(normTitle(h.title))) out.set(normTitle(h.title), h);
  const now = Date.now();
  const all = [...out.values()]
    .filter((h) => now - Date.parse(h.publishedAt) < 3 * 86_400_000)
    // Drop social posts that come through as "articles" (whole post as the title).
    .filter((h) => h.title.length <= 200 && !/^(facebook|instagram|tiktok|youtube)$/i.test(h.source))
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  return all.slice(0, limit).map((h) => ({
    ...h,
    // Stories without a publisher picture get Bing's top image result for the headline itself.
    image: h.image ?? headlineImage(h.title),
    breaking: now - Date.parse(h.publishedAt) < 90 * 60_000,
  }));
}

// ---------------- Polymarket (public search, read-only) ----------------

interface GammaEvent {
  title: string; slug: string; image?: string; icon?: string; volume?: number; volume24hr?: number; endDate?: string; closed?: boolean; active?: boolean;
  markets?: { question: string; groupItemTitle?: string; outcomes: string; outcomePrices: string; clobTokenIds?: string; closed?: boolean; active?: boolean; volume?: string }[];
}

const parseArr = (s: string | undefined): string[] => { try { return JSON.parse(s ?? "[]") as string[]; } catch { return []; } };

export function polymarket(query: string, limit = 6): Promise<Market[]> {
  return cached(`pm:${query}`, 2 * 60_000, async () => {
    const body = await getJson<{ events?: GammaEvent[] }>(
      `https://gamma-api.polymarket.com/public-search?q=${encodeURIComponent(query)}&limit_per_type=12`,
    );
    const out: Market[] = [];
    for (const e of body.events ?? []) {
      if (e.closed || e.active === false) continue;
      const live = (e.markets ?? []).filter((m) => !m.closed && m.active !== false);
      if (!live.length) continue;
      let outcomes: Outcome[];
      if (live.length === 1) {
        const names = parseArr(live[0]!.outcomes), prices = parseArr(live[0]!.outcomePrices), toks = parseArr(live[0]!.clobTokenIds);
        outcomes = names.map((n, i) => ({ name: n, prob: Number(prices[i] ?? 0), token: toks[i] }));
      } else {
        // Multi-outcome event: show each option's "Yes" price.
        outcomes = live.map((m) => ({ name: m.groupItemTitle || m.question, prob: Number(parseArr(m.outcomePrices)[0] ?? 0), token: parseArr(m.clobTokenIds)[0] }))
          .sort((a, b) => b.prob - a.prob).slice(0, 4);
      }
      out.push({
        question: e.title, outcomes, volumeUsd: Number(e.volume ?? 0), volume24hUsd: Number(e.volume24hr ?? 0),
        url: `https://polymarket.com/event/${e.slug}`, endDate: e.endDate ?? null, image: e.image ?? e.icon ?? null,
      });
    }
    const top = out.sort((a, b) => b.volume24hUsd - a.volume24hUsd || b.volumeUsd - a.volumeUsd).slice(0, limit);
    // Search results can omit token ids; the event record has them.
    await Promise.all(top.map(async (m) => {
      if (m.outcomes.every((o) => o.token)) return;
      const slug = m.url.split("/event/")[1];
      const ev = await cached(`pme:${slug}`, 30 * 60_000, () => getJson<GammaEvent[]>(`https://gamma-api.polymarket.com/events?slug=${encodeURIComponent(slug ?? "")}`))
        .catch((e) => { console.warn("polymarket event", slug, String(e)); return [] as GammaEvent[]; });
      const mk = (ev[0]?.markets ?? []).filter((x) => !x.closed && x.active !== false);
      if (mk.length === 1) {
        const toks = parseArr(mk[0]!.clobTokenIds);
        m.outcomes.forEach((o, i) => { o.token ??= toks[i]; });
      } else {
        for (const o of m.outcomes) o.token ??= parseArr(mk.find((x) => (x.groupItemTitle || x.question) === o.name)?.clobTokenIds)[0];
      }
    }));
    // Seven days of odds for the outcomes we draw: Yes on a binary market, the top three otherwise.
    await Promise.all(top.flatMap((m) => {
      const binary = m.outcomes.length === 2 && /^yes$/i.test(m.outcomes[0]!.name);
      return (binary ? m.outcomes.slice(0, 1) : m.outcomes.slice(0, 3)).map(async (o) => {
        if (!o.token) return;
        const h = await oddsHistory(o.token).catch((e) => { console.warn("polymarket history", String(e)); return null; });
        if (h && h.length > 1) {
          o.history = h;
          o.change7d = Math.round((o.prob - h[0]![1]) * 1000) / 10; // points
        }
      });
    }));
    for (const m of top) for (const o of m.outcomes) delete o.token;
    return top;
  });
}

/** Polymarket Data API v2 price history: [unix seconds, price 0..1], oldest first. */
export function parsePriceHistory(body: { data?: { timestamp: number; price: number }[] }): [number, number][] {
  return (body.data ?? []).filter((x) => Number.isFinite(x.timestamp) && Number.isFinite(x.price)).map((x) => [x.timestamp, Math.round(x.price * 1000) / 1000]);
}
function oddsHistory(token: string): Promise<[number, number][]> {
  // One point every 3h over a week (56 points). The old CLOB /prices-history now answers 410.
  return cached(`pmh:${token}`, 10 * 60_000, async () =>
    parsePriceHistory(await getJson<{ data?: { timestamp: number; price: number }[] }>(
      `https://data-api.polymarket.com/v2/prices-history?token_id=${encodeURIComponent(token)}&interval=1w&bucket_seconds=10800`,
    )));
}

// ---------------- posts on X (needs X_BEARER_TOKEN) ----------------

export function xEnabled(): boolean {
  return !!process.env.X_BEARER_TOKEN;
}

export function posts(handle: string, limit = 10): Promise<Post[]> {
  const token = process.env.X_BEARER_TOKEN;
  if (!token) return Promise.resolve([]);
  // Long TTL: X's API is rate-limited and paid per read.
  return cached(`x:${handle}`, 5 * 60_000, async () => {
    const params = new URLSearchParams({
      query: `from:${handle} -is:retweet -is:reply`,
      max_results: String(Math.max(10, Math.min(100, limit))),
      "tweet.fields": "created_at,public_metrics",
      expansions: "author_id",
      "user.fields": "name,username,profile_image_url",
    });
    const body = await getJson<{
      data?: { id: string; text: string; created_at: string; author_id: string; public_metrics?: { like_count: number; retweet_count: number } }[];
      includes?: { users?: { id: string; name: string; username: string; profile_image_url?: string }[] };
    }>(`https://api.x.com/2/tweets/search/recent?${params}`, { headers: { authorization: `Bearer ${token}` } });
    const users = new Map((body.includes?.users ?? []).map((u) => [u.id, u]));
    return (body.data ?? []).slice(0, limit).map((t) => {
      const u = users.get(t.author_id);
      return {
        id: t.id, text: t.text, author: u?.name ?? handle, handle: u?.username ?? handle,
        avatar: u?.profile_image_url ?? null, url: `https://x.com/${u?.username ?? handle}/status/${t.id}`,
        createdAt: t.created_at, likes: t.public_metrics?.like_count ?? 0, reposts: t.public_metrics?.retweet_count ?? 0,
      };
    });
  });
}

// ---------------- market prices (Hyperliquid, public) ----------------

export function mids(): Promise<Record<string, number>> {
  return cached("hl:mids", 10_000, async () => {
    const raw = await getJson<Record<string, string>>("https://api.hyperliquid.xyz/info", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ type: "allMids" }),
    });
    return Object.fromEntries(Object.entries(raw).filter(([k]) => !k.startsWith("@")).map(([k, v]) => [k, Number(v)]));
  });
}

// ---------------- news videos (YouTube channel feeds, no key needed) ----------------

export interface Video { id: string; title: string; channel: string; publishedAt: string; thumb: string; url: string; views: number | null; related: boolean }

/** Big business-news channels. A feed that fails is skipped, so the list can change without breaking anything. */
const VIDEO_CHANNELS = [
  "UCIALMKvObZNtJ6AmdCLP7Lg", // Bloomberg Television
  "UCvJJ_dzjViJCoLf5uKUTwoA", // CNBC
  "UCrM7B7SL_g1edFOnmj-SDKg", // Bloomberg Technology
  "UCEAZeUIeJs0IjQiqTCdVSIg", // Yahoo Finance
  "UCCXoCcu9Rp7NPbTzIvogpZg", // Fox Business
  "UChqUTb7kYRX8-EiaN3XFrSQ", // Reuters
  "UCoMdktPbSTixAyNGwb-UYkQ", // Sky News
  "UCK7tptUDHh-RYDsdxO1-5QQ", // Wall Street Journal
  "UCCjyq_K1Xwfg8Lndy7lKMpA", // TechCrunch
];

export function parseYouTubeFeed(xml: string): Omit<Video, "related">[] {
  const channel = decodeXml(xml.match(/<author>\s*<name>([^<]+)<\/name>/)?.[1] ?? "");
  const out: Omit<Video, "related">[] = [];
  for (const m of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
    const e = m[1]!;
    const id = e.match(/<yt:videoId>([^<]+)<\/yt:videoId>/)?.[1];
    const title = e.match(/<title>([^<]*)<\/title>/)?.[1];
    const published = e.match(/<published>([^<]+)<\/published>/)?.[1];
    const href = e.match(/<link rel="alternate" href="([^"]+)"/)?.[1] ?? "";
    if (!id || !title || !published || href.includes("/shorts/")) continue; // shorts are vertical; skip
    const views = e.match(/<media:statistics views="(\d+)"/)?.[1];
    out.push({ id, title: decodeXml(title), channel, publishedAt: new Date(published).toISOString(), thumb: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`, url: `https://www.youtube.com/watch?v=${id}`, views: views ? Number(views) : null });
  }
  return out;
}

async function channelVideos(id: string) {
  return cached(`yt:${id}`, 10 * 60_000, async () => {
    const res = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${id}`, { headers: UA, signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`youtube ${res.status}`);
    return parseYouTubeFeed(await res.text());
  });
}

/**
 * Recent news clips. Clips that mention the person (or their companies) come
 * first and are marked related; the rest is filled with the latest market news
 * so the row is never empty.
 */
export async function videos(keywords: string[], limit = 12): Promise<Video[]> {
  const all = (await Promise.allSettled(VIDEO_CHANNELS.map(channelVideos)))
    .flatMap((r) => (r.status === "fulfilled" ? r.value : []));
  const weekAgo = Date.now() - 7 * 86_400_000;
  const fresh = all.filter((v) => new Date(v.publishedAt).getTime() > weekAgo);
  const words = keywords.flatMap((k) => k.split(/\s+/)).filter((w) => w.length > 2).map((w) => w.toLowerCase());
  const rx = new RegExp(`\\b(${[...new Set(words)].map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})\\b`, "i");
  const seen = new Set<string>();
  const norm = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const uniq = fresh.filter((v) => {
    const k = norm(v.title);
    if (seen.has(v.id) || seen.has(k)) return false;
    seen.add(v.id); seen.add(k);
    return true;
  });
  const related = uniq.filter((v) => rx.test(v.title)).sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  // Filler is business/tech only, so the row stays on-topic (no general politics).
  const biz = /\b(stocks?|shares|market|markets|nasdaq|s&p|dow|earnings|ipo|ai|chips?|nvidia|apple|crypto|bitcoin|tech|ev|electric|robot|robotics|space|rocket|satellite|fed|rates|investors?|trading|valuation|billionaires?)\b/i;
  const rest = uniq.filter((v) => !rx.test(v.title) && biz.test(v.title)).sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  return [...related.map((v) => ({ ...v, related: true })), ...rest.map((v) => ({ ...v, related: false }))].slice(0, limit);
}
