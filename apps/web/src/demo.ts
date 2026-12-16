// Deterministic demo data. Used only until real tokens are live, and always
// labelled "demo" in the UI. Market data (price, candles, swaps) also comes
// from here until a price indexer exists.

import type { Buyback, FeedEvent, LeaderRow, SubjectDetail, SubjectRow, Trade } from "./api";

export interface Person {
  id: string;
  name: string;
  ticker: string;
  hue: number;
  price: number;
  change: number;
  equity: number;
  pnl30: number;
  bought: number;
  markets: string[];
  halted?: boolean;
  category: Category;
  bio: string;
}

export type Category = "Tech" | "Politics" | "Music" | "Creators";
export const CATEGORIES: Category[] = ["Tech", "Politics", "Music", "Creators"];
export const SUPPLY = 1_000_000_000;

export const PEOPLE: Person[] = [
  { id: "elon", name: "Elon Musk", ticker: "ELON", hue: 210, price: 0.0412, change: 18.4, equity: 182440, pnl30: 21380, bought: 142.6, markets: ["TSLA", "DOGE"], category: "Tech", bio: "CEO of Tesla and SpaceX, owner of X. Headlines move TSLA, DOGE and the wider risk mood." },
  { id: "trump", name: "Donald Trump", ticker: "TRUMP", hue: 24, price: 0.0287, change: -6.2, equity: 121900, pnl30: 9120, bought: 88.1, markets: ["DJT", "BTC"], category: "Politics", bio: "45th and 47th US President. Policy, tariffs and legal news drive DJT, BTC and broad markets." },
  { id: "jensen", name: "Jensen Huang", ticker: "JENSEN", hue: 150, price: 0.0153, change: 9.8, equity: 64310, pnl30: 4870, bought: 41.3, markets: ["NVDA"], category: "Tech", bio: "Co-founder and CEO of Nvidia. Earnings, export rules and AI demand move NVDA." },
  { id: "altman", name: "Sam Altman", ticker: "ALTMAN", hue: 275, price: 0.0098, change: 3.1, equity: 38200, pnl30: -1240, bought: 19.8, markets: ["MSFT", "WLD"], category: "Tech", bio: "CEO of OpenAI and co-founder of World. Model launches and deals move MSFT and WLD." },
  { id: "swift", name: "Taylor Swift", ticker: "SWIFT", hue: 330, price: 0.0071, change: -2.4, equity: 27650, pnl30: 2310, bought: 12.4, markets: ["SPOT"], category: "Music", bio: "Singer-songwriter. Tours, releases and streaming deals move SPOT and the culture cycle." },
  { id: "mrbeast", name: "MrBeast", ticker: "MRBEAST", hue: 70, price: 0.0044, change: -12.9, equity: 16900, pnl30: -3050, bought: 6.2, markets: ["FEAST"], halted: true, category: "Creators", bio: "The biggest creator on YouTube. Brand launches, Feastables and Beast Games news." },
];

export function person(id: string): Person | undefined {
  return PEOPLE.find((p) => p.id === id);
}

export function initials(name: string): string {
  return name.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
}

export function avatarStyle(id: string): { background: string } {
  const hue = person(id)?.hue ?? hashHue(id);
  return { background: `hsl(${hue} 28% 30%)` };
}

function hashHue(s: string): number {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360;
  return h;
}

export function rng(seed: string): () => number {
  let a = 0;
  for (const c of seed) a = (a * 33 + c.charCodeAt(0)) >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const minsAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();

export function demoSubjects(): SubjectRow[] {
  return PEOPLE.map((p) => ({
    id: p.id, name: p.name, ticker: p.ticker, mint: null, status: "live", pool: null,
    equityUsd: p.equity, dayChangePct: p.change, halted: !!p.halted, boughtBack24hSol: p.bought,
  }));
}

export function demoSubjectDetail(id: string): SubjectDetail | null {
  const p = person(id);
  if (!p) return null;
  return {
    id: p.id, name: p.name, ticker: p.ticker, mint: null, status: "live", hlSubaccount: null,
    treasury: {
      equityUsd: p.equity, startOfDayEquityUsd: p.equity / 1.021,
      haltedUntil: p.halted ? new Date(Date.now() + 6 * 3600_000).toISOString() : null,
      buybackBufferSol: +(p.bought * 0.41).toFixed(1), floatSol: +(p.bought * 0.68).toFixed(1), pendingToVenueSol: +(p.bought * 0.12).toFixed(1),
    },
    positions: p.halted ? [] : [{ venue: "hyperliquid", market: p.markets[0]!, side: "long", notionalUsd: Math.round(p.equity * 0.05), entryPrice: null, size: null }],
    feesLifetimeSol: { total: p.bought * 9, aiTreasury: p.bought * 7.2, platform: p.bought * 1.8 },
  };
}

const REASONS = {
  long: [
    "Momentum after a cluster of high-volume headlines; starter size.",
    "Prediction-market odds moved in favour; sized at 5% of treasury.",
    "Mentions spiking across major outlets; adding on strength.",
  ],
  short: [
    "Odds moved against the thesis; hedging headline risk.",
    "Negative coverage accelerating; small short with tight stop.",
  ],
  close: [
    "Target hit; thesis played out.",
    "Thesis invalidated by follow-up coverage; closing.",
    "No follow-through after 24h; closing stale position.",
  ],
};

export function demoTrades(id: string): Trade[] {
  const p = person(id);
  if (!p) return [];
  const r = rng(id + "trades");
  const out: Trade[] = [];
  for (let i = 0; i < 12; i++) {
    const side = i % 3 === 0 ? "close" : r() > 0.35 ? "long" : "short";
    const market = p.markets[Math.floor(r() * p.markets.length)]!;
    const pnl = side === "close" ? Math.round((r() - 0.3) * 3000) : null;
    const list = REASONS[side as keyof typeof REASONS];
    out.push({
      id: 1000 - i, venue: "hyperliquid", market, side,
      notionalUsd: Math.round(p.equity * (0.02 + r() * 0.06)), leverage: 1 + Math.floor(r() * 4),
      fillPrice: null, realisedPnlUsd: pnl, mode: "live",
      reason: list[Math.floor(r() * list.length)]!, sources: [], at: minsAgo(i * 47 + 3),
    });
  }
  return out;
}

export function demoBuybacks(id: string): Buyback[] {
  const r = rng(id + "bb");
  return Array.from({ length: 20 }, (_, i) => ({
    id: 5000 - i, kind: (i % 7 === 2 ? "trade" : "drip") as Buyback["kind"],
    sol: +(i % 7 === 2 ? 3 + r() * 3 : 0.4 + r() * 1.8).toFixed(2),
    tokensOut: null, priceImpactBps: Math.round(r() * 90), signature: null,
    at: new Date(Date.now() - (i * 45 + r() * 25) * 1000).toISOString(),
  }));
}

export function demoFeed(): FeedEvent[] {
  const r = rng("feed");
  const out: FeedEvent[] = [];
  for (let i = 0; i < 24; i++) {
    const p = PEOPLE[Math.floor(r() * PEOPLE.length)]!;
    const roll = r();
    const at = new Date(Date.now() - i * 38_000).toISOString();
    if (p.halted && i === 9) {
      out.push({ type: "halt", subject_id: p.id, ticker: p.ticker, created_at: at, data: { reason: "Daily loss limit (15%) reached. Closes still allowed." } });
    } else if (roll < 0.62) {
      out.push({ type: "buyback", subject_id: p.id, ticker: p.ticker, created_at: at, data: { kind: roll < 0.1 ? "trade" : "drip", sol: +(0.4 + r() * 2).toFixed(2) } });
    } else {
      const side = roll < 0.8 ? "long" : roll < 0.9 ? "short" : "close";
      const list = REASONS[side];
      out.push({
        type: "trade", subject_id: p.id, ticker: p.ticker, created_at: at,
        data: { market: p.markets[0], side, notionalUsd: Math.round(p.equity * 0.04), pnlUsd: side === "close" ? Math.round(400 + r() * 1500) : null, reason: list[Math.floor(r() * list.length)] },
      });
    }
  }
  return out;
}

export function demoLeaderboard(): LeaderRow[] {
  return [...PEOPLE]
    .sort((a, b) => b.pnl30 - a.pnl30)
    .map((p) => ({ id: p.id, name: p.name, ticker: p.ticker, equityUsd: p.equity, realisedPnlUsd: p.pnl30, trades: 20 + Math.floor(rng(p.id)() * 60) }));
}

// ---------- market data (always preview until the indexer ships) ----------

export interface Candle { time: number; open: number; high: number; low: number; close: number; volume: number }

export function candles(id: string, count = 240, stepSec = 3600): Candle[] {
  const p = person(id);
  const r = rng(id + "candles");
  const end = Math.floor(Date.now() / 1000 / stepSec) * stepSec;
  const target = p?.price ?? 0.01;
  // Random walk ending near the current price.
  const raw: number[] = [1];
  for (let i = 1; i < count; i++) {
    const drift = i > count * 0.3 && i < count * 0.33 ? 0.06 : 0.0015;
    raw.push(Math.max(0.05, raw[i - 1]! * (1 + drift + (r() - 0.5) * 0.06)));
  }
  const scale = target / raw[count - 1]!;
  return raw.map((v, i) => {
    const close = v * scale;
    const open = (raw[i - 1] ?? v) * scale;
    const hi = Math.max(open, close) * (1 + r() * 0.025);
    const lo = Math.min(open, close) * (1 - r() * 0.025);
    return { time: end - (count - 1 - i) * stepSec, open, high: hi, low: lo, close, volume: 2000 + r() * 30000 };
  });
}

export interface Swap { id: string; at: number; side: "buy" | "sell"; price: number; usd: number; tokens: number; sol: number; maker: string; ai: boolean }

const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
export function fakeAddr(r: () => number): string {
  let s = "";
  for (let i = 0; i < 8; i++) s += B58[Math.floor(r() * B58.length)];
  return s;
}

export function swap(id: string, r: () => number, at = Date.now(), ai = false): Swap {
  const p = person(id);
  const price = (p?.price ?? 0.01) * (1 + (r() - 0.5) * 0.01);
  const side: "buy" | "sell" = ai || r() > 0.45 ? "buy" : "sell";
  const usd = ai ? 150 + r() * 300 : 20 + r() * 2400;
  return { id: `${at}-${Math.floor(r() * 1e9)}`, at, side, price, usd, tokens: usd / price, sol: usd / 200, maker: fakeAddr(r), ai };
}

export function swaps(id: string, n = 30): Swap[] {
  const r = rng(id + "swaps");
  return Array.from({ length: n }, (_, i) => swap(id, r, Date.now() - i * 17_000, i % 6 === 1));
}

/** Preview market stats until the indexer ships. Deterministic per person. */
export interface Stats { mcap: number; vol24: number; liquidity: number; holders: number; burned: number; curve: number; txns: number; buys: number }
export function stats(id: string): Stats {
  const p = person(id);
  const r = rng(id + "stats");
  const price = p?.price ?? 0.01;
  const mcap = price * SUPPLY;
  const burned = (p?.bought ?? 5) * 200 / price * 0.9;
  const txns = 800 + Math.floor(r() * 6000);
  return {
    mcap, vol24: mcap * (0.18 + r() * 0.5), liquidity: mcap * (0.08 + r() * 0.06), holders: 1200 + Math.floor(r() * 18000),
    burned, curve: Math.min(1, 0.55 + r() * 0.6), txns, buys: Math.floor(txns * (0.48 + r() * 0.12)),
  };
}

export interface Holder { addr: string; pct: number; label?: string }
export function holders(id: string): Holder[] {
  const r = rng(id + "holders");
  const s = stats(id);
  const out: Holder[] = [
    { addr: "Pool", pct: 0.21 + r() * 0.05, label: "Raydium pool (locked)" },
    { addr: "Burned", pct: s.burned / SUPPLY, label: "Bought back & burned" },
  ];
  let left = 0.14;
  for (let i = 0; i < 10; i++) { const v = left * (0.18 + r() * 0.2); left -= v; out.push({ addr: fakeAddr(r) + "…" + fakeAddr(r).slice(0, 4), pct: v }); }
  return out;
}

/** Preview backing per token (treasury ÷ tokens left). Replaced by GET /v1/fund/:id once a fund is live. */
export function demoBacking(id: string, price: number): number {
  const r = rng(id + "backing");
  return price * (0.72 + r() * 0.38);
}
