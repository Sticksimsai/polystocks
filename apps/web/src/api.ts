// Client for the Popstocks API, with a demo fallback so the site is
// presentable before the first token launches. Anything shown from the
// fallback is labelled as demo data in the UI.

import { demoBuybacks, demoFeed, demoLeaderboard, demoSubjectDetail, demoSubjects, demoTrades } from "./demo";

const rawApi = (import.meta.env.VITE_API_URL ?? import.meta.env.VITE_API_HOST ?? "") as string;
export const API_URL = rawApi ? (/^https?:\/\//.test(rawApi) ? rawApi : `https://${rawApi}`).replace(/\/$/, "") : "";

export interface SubjectRow {
  id: string;
  name: string;
  ticker: string;
  mint: string | null;
  status: string;
  pool: string | null;
  equityUsd: number;
  dayChangePct: number;
  halted: boolean;
  boughtBack24hSol: number;
}

export interface Position {
  venue: string;
  market: string;
  side: string;
  notionalUsd: number;
  entryPrice?: number | null;
  size?: number | null;
}

export interface SubjectDetail {
  id: string;
  name: string;
  ticker: string;
  mint: string | null;
  status: string;
  hlSubaccount: string | null;
  treasury: {
    equityUsd: number;
    startOfDayEquityUsd: number;
    haltedUntil: string | null;
    buybackBufferSol: number;
    floatSol: number;
    pendingToVenueSol: number;
  };
  positions: Position[];
  feesLifetimeSol: { total: number; aiTreasury: number; platform: number };
}

export interface Trade {
  id: number;
  venue: string;
  market: string;
  side: string;
  notionalUsd: number;
  leverage: number;
  fillPrice: number | null;
  realisedPnlUsd: number | null;
  mode: string;
  reason: string;
  sources: string[];
  at: string;
}

export interface Buyback {
  id: number;
  kind: "trade" | "drip";
  sol: number;
  tokensOut: string | null;
  priceImpactBps: number | null;
  signature: string | null;
  at: string;
}

export interface FeedEvent {
  type: "trade" | "buyback" | "halt";
  subject_id: string;
  ticker: string;
  created_at: string;
  data: Record<string, unknown>;
}

export interface LeaderRow {
  id: string;
  name: string;
  ticker: string;
  equityUsd: number;
  realisedPnlUsd: number;
  trades: number;
}

export interface Result<T> {
  data: T;
  demo: boolean;
}

async function get<T>(path: string): Promise<T | null> {
  if (!API_URL) return null;
  try {
    const res = await fetch(`${API_URL}${path}`, { headers: { accept: "application/json" } });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

/** The site runs on demo data until at least one token is live. */
let liveCache: boolean | null = null;
async function isLive(): Promise<boolean> {
  if (liveCache !== null) return liveCache;
  const subjects = await get<SubjectRow[]>("/v1/subjects");
  liveCache = !!subjects && subjects.length > 0;
  return liveCache;
}

export async function fetchSubjects(): Promise<Result<SubjectRow[]>> {
  const rows = await get<SubjectRow[]>("/v1/subjects");
  if (rows && rows.length) return { data: rows, demo: false };
  return { data: demoSubjects(), demo: true };
}

export async function fetchSubject(id: string): Promise<Result<SubjectDetail | null>> {
  if (await isLive()) return { data: await get<SubjectDetail>(`/v1/subjects/${encodeURIComponent(id)}`), demo: false };
  return { data: demoSubjectDetail(id), demo: true };
}

export async function fetchTrades(id: string): Promise<Result<Trade[]>> {
  if (await isLive()) return { data: (await get<Trade[]>(`/v1/subjects/${encodeURIComponent(id)}/trades?limit=50`)) ?? [], demo: false };
  return { data: demoTrades(id), demo: true };
}

export async function fetchBuybacks(id: string): Promise<Result<Buyback[]>> {
  if (await isLive()) return { data: (await get<Buyback[]>(`/v1/subjects/${encodeURIComponent(id)}/buybacks?limit=50`)) ?? [], demo: false };
  return { data: demoBuybacks(id), demo: true };
}

export async function fetchFeed(): Promise<Result<FeedEvent[]>> {
  if (await isLive()) return { data: (await get<FeedEvent[]>("/v1/feed?limit=40")) ?? [], demo: false };
  return { data: demoFeed(), demo: true };
}

export async function fetchLeaderboard(days = 30): Promise<Result<LeaderRow[]>> {
  if (await isLive()) return { data: (await get<LeaderRow[]>(`/v1/leaderboard?days=${days}`)) ?? [], demo: false };
  return { data: demoLeaderboard(), demo: true };
}

export async function fetchHealth(): Promise<{ ok: boolean; mode?: string } | null> {
  return get("/health");
}

// ---------------- live signals (always real; never demo) ----------------

export type CallTag = "call" | "put" | "watch";
export interface Headline {
  title: string; source: string; url: string; publishedAt: string; call?: CallTag; score?: number; breaking?: boolean;
  image?: string | null; summary?: string | null; domain?: string | null;
}
export interface PMarket { question: string; outcomes: { name: string; prob: number }[]; volumeUsd: number; volume24hUsd: number; url: string; endDate: string | null; image?: string | null }
export interface Post { id: string; text: string; author: string; handle: string; avatar: string | null; url: string; createdAt: string; likes: number; reposts: number }
export interface Who { id: string; name: string; ticker: string }

export interface Signals {
  person: Who & { xHandle: string | null };
  news: Headline[];
  markets: PMarket[];
  posts: Post[];
  xEnabled: boolean;
  prices: Record<string, number>;
  at: string;
}

export interface Wire {
  news: (Headline & { person: Who })[];
  markets: (PMarket & { person: Who })[];
  posts: (Post & { person: Who })[];
  xEnabled: boolean;
  at: string;
}

export const fetchSignals = (id: string) => get<Signals>(`/v1/signals/${encodeURIComponent(id)}`);
export const fetchWire = () => get<Wire>("/v1/wire");

/** Fund mechanics and, once launched, live pool/backing numbers (GET /v1/fund/:id). */
export interface Fund {
  id: string; name: string; ticker: string; solUsd: number | null;
  status: "prelaunch" | "live";
  plannedSeedUsd?: number;
  mechanics: {
    feeTotalBps: number; feeRaydiumBps: number; feeOursBps: number;
    split: { treasuryBps: number; liquidityBps: number; platformBps: number };
    profitLockBps: number; profitLiquidityBps: number;
    floor: { maxMultiplier: number; fullDiscountBps: number };
    drip: { minSec: number; maxSec: number };
    lpLocked: boolean;
  };
  [k: string]: unknown;
}
export const FUND_DEFAULT: Fund["mechanics"] = {
  feeTotalBps: 200, feeRaydiumBps: 25, feeOursBps: 175,
  split: { treasuryBps: 6000, liquidityBps: 2000, platformBps: 2000 },
  profitLockBps: 4000, profitLiquidityBps: 5000,
  floor: { maxMultiplier: 3, fullDiscountBps: 2000 },
  drip: { minSec: 20, maxSec: 70 }, lpLocked: true,
};
export async function fetchFund(id = "elon"): Promise<Fund | null> {
  return get<Fund>(`/v1/fund/${encodeURIComponent(id)}`);
}
