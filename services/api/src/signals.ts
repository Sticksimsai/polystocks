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
export const PROFILES: Profile[] = [
  { id: "elon", name: "Elon Musk", ticker: "ELON", keywords: ["Elon Musk"], xHandle: "elonmusk", polymarketQuery: "Elon Musk", perps: ["TSLA", "DOGE"] },
  { id: "trump", name: "Donald Trump", ticker: "TRUMP", keywords: ["Donald Trump"], xHandle: "realDonaldTrump", polymarketQuery: "Trump", perps: ["BTC"] },
  { id: "jensen", name: "Jensen Huang", ticker: "JENSEN", keywords: ["Jensen Huang", "Nvidia"], xHandle: "nvidia", polymarketQuery: "Nvidia", perps: ["NVDA"] },
  { id: "altman", name: "Sam Altman", ticker: "ALTMAN", keywords: ["Sam Altman", "OpenAI"], xHandle: "sama", polymarketQuery: "OpenAI", perps: [] },
  { id: "swift", name: "Taylor Swift", ticker: "SWIFT", keywords: ["Taylor Swift"], xHandle: "taylorswift13", polymarketQuery: "Taylor Swift", perps: [] },
  { id: "mrbeast", name: "MrBeast", ticker: "MRBEAST", keywords: ["MrBeast"], xHandle: "MrBeast", polymarketQuery: "MrBeast", perps: [] },
];

export type Call = "call" | "put" | "watch";
export interface Headline { title: string; source: string; url: string; publishedAt: string; call: Call; score: number; breaking: boolean }
export interface Market { question: string; outcomes: { name: string; prob: number }[]; volumeUsd: number; volume24hUsd: number; url: string; endDate: string | null }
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

export function news(keywords: string[], limit = 12): Promise<Headline[]> {
  const q = keywords.map((k) => `"${k}"`).join(" OR ");
  return cached(`news:${q}`, 3 * 60_000, async () => {
    const url = `https://news.google.com/rss/search?q=${encodeURIComponent(q)}+when:2d&hl=en-GB&gl=GB&ceid=GB:en`;
    const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`news ${res.status}`);
    const items = parseRss(await res.text(), 40);
    const seen = new Set<string>();
    return items
      .filter((h) => { const k = h.title.toLowerCase().slice(0, 70); if (seen.has(k)) return false; seen.add(k); return true; })
      .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))
      .slice(0, limit);
  }).then((list) => list.map((h) => ({ ...h, breaking: Date.now() - Date.parse(h.publishedAt) < 90 * 60_000 })));
}

// ---------------- Polymarket (public search, read-only) ----------------

interface GammaEvent {
  title: string; slug: string; volume?: number; volume24hr?: number; endDate?: string; closed?: boolean; active?: boolean;
  markets?: { question: string; groupItemTitle?: string; outcomes: string; outcomePrices: string; closed?: boolean; active?: boolean; volume?: string }[];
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
      let outcomes: { name: string; prob: number }[];
      if (live.length === 1) {
        const names = parseArr(live[0]!.outcomes), prices = parseArr(live[0]!.outcomePrices);
        outcomes = names.map((n, i) => ({ name: n, prob: Number(prices[i] ?? 0) }));
      } else {
        // Multi-outcome event: show each option's "Yes" price.
        outcomes = live.map((m) => ({ name: m.groupItemTitle || m.question, prob: Number(parseArr(m.outcomePrices)[0] ?? 0) }))
          .sort((a, b) => b.prob - a.prob).slice(0, 4);
      }
      out.push({
        question: e.title, outcomes, volumeUsd: Number(e.volume ?? 0), volume24hUsd: Number(e.volume24hr ?? 0),
        url: `https://polymarket.com/event/${e.slug}`, endDate: e.endDate ?? null,
      });
    }
    return out.sort((a, b) => b.volume24hUsd - a.volume24hUsd || b.volumeUsd - a.volumeUsd).slice(0, limit);
  });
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
