/**
 * Read-only signal sources the AI agent reasons over. None of these need
 * keys; add paid feeds (X API, newswires) behind the same shapes later.
 */

export interface Headline {
  title: string;
  source: string;
  url: string;
  publishedAt: string;
}

export interface PredictionMarket {
  question: string;
  slug: string;
  /** Outcome name -> implied probability (0..1). */
  odds: Record<string, number>;
  volumeUsd: number;
}

const UA = { "user-agent": "polystocks-attention-bot/0.1" };

/** Latest headlines for a search phrase from Google News RSS. */
export async function fetchHeadlines(query: string, limit = 15): Promise<Headline[]> {
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}+when:1d&hl=en-US&gl=US&ceid=US:en`;
  const res = await fetch(url, { headers: UA });
  if (!res.ok) throw new Error(`news fetch failed: ${res.status}`);
  const xml = await res.text();
  const items = xml.split("<item>").slice(1, limit + 1);
  return items.map((it) => ({
    title: decode(tag(it, "title")),
    source: decode(tag(it, "source")),
    url: tag(it, "link"),
    publishedAt: tag(it, "pubDate"),
  }));
}

/** Current odds for a Polymarket event (read-only; used as a signal). */
export async function fetchPolymarketEvent(slug: string): Promise<PredictionMarket[]> {
  const res = await fetch(`https://gamma-api.polymarket.com/events?slug=${encodeURIComponent(slug)}`, { headers: UA });
  if (!res.ok) throw new Error(`polymarket fetch failed: ${res.status}`);
  const events = (await res.json()) as {
    markets?: { question: string; slug: string; outcomes: string; outcomePrices: string; volume?: string }[];
  }[];
  return (events[0]?.markets ?? []).map((m) => {
    const outcomes = safeJson<string[]>(m.outcomes, []);
    const prices = safeJson<string[]>(m.outcomePrices, []);
    return {
      question: m.question,
      slug: m.slug,
      odds: Object.fromEntries(outcomes.map((o, i) => [o, Number(prices[i] ?? 0)])),
      volumeUsd: Number(m.volume ?? 0),
    };
  });
}

function tag(s: string, name: string): string {
  const m = s.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`));
  return (m?.[1] ?? "").replace(/^<!\[CDATA\[|\]\]>$/g, "").trim();
}

function decode(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function safeJson<T>(s: string, fallback: T): T {
  try {
    return JSON.parse(s) as T;
  } catch {
    return fallback;
  }
}
