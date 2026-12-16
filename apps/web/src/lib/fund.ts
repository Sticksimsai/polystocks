/**
 * The one fund the site runs on ($ELON), read live from the API.
 * No demo numbers: before launch the API says "prelaunch" and pages show
 * what's planned; after launch every figure comes from the engine.
 */
import { useEffect, useState, useSyncExternalStore } from "react";
import { API_URL, FUND_DEFAULT, type Buyback, type Fund, type Trade } from "../api";

export const FUND_ID = "elon";
export const FUND_TICKER = "ELON";
export const FUND_NAME = "Elon Musk";
const MINT_OVERRIDE = (import.meta.env.VITE_FUND_MINT as string | undefined) || null;

export interface LiveFund extends Fund {
  mint?: string; poolId?: string; launchedAt?: string; seedUsd?: number; decimals?: number;
  supply?: number; burned?: number;
  price?: { usd: number; sol: number } | null;
  marketCapUsd?: number | null;
  pool?: { solReserve: number; tokenReserve: number; liquidityUsd: number; at: string } | null;
  backing?: { perTokenUsd: number; treasuryUsd: number; belowFloor: boolean };
  treasury?: {
    equityUsd: number; haltedUntil: string | null; buybackBufferSol: number; floatSol: number;
    liquidityBufferSol: number; pendingToVenueSol: number;
    positions: { venue: string; market: string; side: string; notionalUsd: number }[];
  };
  feesLifetimeSol?: { total: number; treasury: number; liquidity: number; platform: number };
  liquidityAdded?: { sol: number; adds: number };
  buybacks24h?: { sol: number; count: number };
}

export interface ChartPoint { t: number; price: number; backing: number; liquidityUsd: number }
export interface Day { day: string; buybackSol: number; buybacks: number; burned: number; feesSol: { treasury: number; liquidity: number; platform: number }; liquidityAddedSol: number }
export interface LiquidityAdd { kind: "seed" | "fees" | "profit"; sol: number; lpLocked: string | null; lockNft: string | null; signature: string | null; status: string; note: string | null; at: string }

const prelaunch = (): LiveFund => ({ id: FUND_ID, name: FUND_NAME, ticker: FUND_TICKER, status: "prelaunch", mechanics: FUND_DEFAULT, solUsd: null, plannedSeedUsd: 500 });

async function get<T>(path: string): Promise<T | null> {
  if (!API_URL) return null;
  try {
    const r = await fetch(`${API_URL}${path}`, { headers: { accept: "application/json" } });
    return r.ok ? ((await r.json()) as T) : null;
  } catch {
    return null;
  }
}

/* ---------- shared fund poller: one request every 15s, however many components read it ---------- */

interface State { fund: LiveFund; loaded: boolean; online: boolean }
let state: State = { fund: prelaunch(), loaded: false, online: false };
const subs = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | null = null;
async function poll() {
  const f = await get<LiveFund>(`/v1/fund/${FUND_ID}`);
  state = f ? { fund: f, loaded: true, online: true } : { ...state, loaded: true, online: false };
  subs.forEach((s) => s());
}
export function useFund(): State & { live: boolean; mint: string | null } {
  const s = useSyncExternalStore((cb) => {
    subs.add(cb);
    if (!timer) { void poll(); timer = setInterval(poll, 15_000); }
    return () => { subs.delete(cb); if (!subs.size && timer) { clearInterval(timer); timer = null; } };
  }, () => state);
  const mint = MINT_OVERRIDE ?? s.fund.mint ?? null;
  return { ...s, live: s.fund.status === "live" && !!mint, mint };
}

/* ---------- other endpoints ---------- */

function usePolled<T>(path: string | null, every: number, empty: T): { data: T; loaded: boolean } {
  const [s, set] = useState<{ data: T; loaded: boolean }>({ data: empty, loaded: false });
  useEffect(() => {
    if (!path) { set({ data: empty, loaded: true }); return; }
    let alive = true;
    const load = () => get<T>(path).then((d) => { if (alive) set({ data: d ?? empty, loaded: true }); });
    load();
    const t = setInterval(load, every);
    return () => { alive = false; clearInterval(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, every]);
  return s;
}

export const useFundChart = (range: string, live: boolean) => usePolled<ChartPoint[]>(live ? `/v1/fund/${FUND_ID}/chart?range=${range}` : null, 30_000, []);
export const useHistory = (days: number, live: boolean) => usePolled<Day[]>(live ? `/v1/fund/${FUND_ID}/history?days=${days}` : null, 60_000, []);
export const useLiquidity = (live: boolean) => usePolled<LiquidityAdd[]>(live ? `/v1/fund/${FUND_ID}/liquidity` : null, 60_000, []);

export const useBuybacks = (live: boolean) => usePolled<Buyback[]>(live ? `/v1/subjects/${FUND_ID}/buybacks?limit=100` : null, 15_000, []);
export const useTrades = (live: boolean) => usePolled<Trade[]>(live ? `/v1/subjects/${FUND_ID}/trades?limit=100` : null, 30_000, []);

/* ---------- helpers ---------- */

/** Split of a trade's fee, in % of the trade. */
export function feeParts(m: Fund["mechanics"]) {
  const ours = m.feeOursBps / 100;
  return {
    total: m.feeTotalBps / 100,
    raydium: m.feeRaydiumBps / 100,
    treasury: +((ours * m.split.treasuryBps) / 10_000).toFixed(3),
    pool: +((ours * m.split.liquidityBps) / 10_000).toFixed(3),
    platform: +((ours * m.split.platformBps) / 10_000).toFixed(3),
  };
}

/** Marginal price move of a buy against a constant-product pool, in %. */
export function impactPct(usdIn: number, sideUsd: number): number {
  if (!(usdIn > 0) || !(sideUsd > 0)) return 0;
  return (Math.pow((sideUsd + usdIn) / sideUsd, 2) - 1) * 100;
}

/** Bucket pool snapshots into candles for the chart. */
export function toCandles(pts: ChartPoint[], step: number) {
  const out: { time: number; open: number; high: number; low: number; close: number; volume: number }[] = [];
  for (const p of pts) {
    const t = Math.floor(p.t / step) * step;
    const last = out[out.length - 1];
    if (last && last.time === t) { last.high = Math.max(last.high, p.price); last.low = Math.min(last.low, p.price); last.close = p.price; }
    else out.push({ time: t, open: last?.close ?? p.price, high: p.price, low: p.price, close: p.price, volume: 0 });
  }
  return out;
}

export const solscan = (kind: "tx" | "token" | "account", id: string) => `https://solscan.io/${kind}/${id}`;
