import { API_URL } from "../api";

export const FUND_ID = "elon";
export const FUND_MINT = (import.meta.env.VITE_FUND_MINT as string | undefined) || null;
export const FUND_POOL = (import.meta.env.VITE_FUND_POOL as string | undefined) || null;

export interface Mechanics {
  feeTotalBps: number; feeRaydiumBps: number; feeOursBps: number;
  split: { treasuryBps: number; liquidityBps: number; platformBps: number };
  profitLockBps: number; profitLiquidityBps: number;
  floor: { maxMultiplier: number; fullDiscountBps: number };
  drip: { minSec: number; maxSec: number };
  lpLocked: boolean;
}

export const DEFAULT_MECH: Mechanics = {
  feeTotalBps: 200, feeRaydiumBps: 25, feeOursBps: 175,
  split: { treasuryBps: 6000, liquidityBps: 2000, platformBps: 2000 },
  profitLockBps: 4000, profitLiquidityBps: 5000,
  floor: { maxMultiplier: 3, fullDiscountBps: 2000 },
  drip: { minSec: 20, maxSec: 70 },
  lpLocked: true,
};

export interface Fund {
  id: string; name: string; ticker: string; status: "prelaunch" | "live";
  mechanics: Mechanics; solUsd: number | null; plannedSeedUsd?: number;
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

/** What $ELON looks like before launch: the planned seed, labelled as a preview. */
export function prelaunchFund(): Fund {
  return {
    id: FUND_ID, name: "Elon Musk", ticker: "ELON", status: "prelaunch", mechanics: DEFAULT_MECH, solUsd: null, plannedSeedUsd: 500,
  };
}

export async function fetchFund(id = FUND_ID): Promise<{ data: Fund; ok: boolean }> {
  if (!API_URL) return { data: prelaunchFund(), ok: false };
  try {
    const r = await fetch(`${API_URL}/v1/fund/${id}`);
    if (!r.ok) throw new Error(String(r.status));
    return { data: await r.json(), ok: true };
  } catch {
    return { data: prelaunchFund(), ok: false };
  }
}

export async function fetchFundChart(id: string, range: string): Promise<ChartPoint[]> {
  if (!API_URL) return [];
  try {
    const r = await fetch(`${API_URL}/v1/fund/${id}/chart?range=${range}`);
    return r.ok ? await r.json() : [];
  } catch {
    return [];
  }
}

/** Split of a trade's 2% fee, in % of the trade, for display. */
export function feeParts(m: Mechanics) {
  const ours = m.feeOursBps / 100;
  return {
    total: m.feeTotalBps / 100,
    raydium: m.feeRaydiumBps / 100,
    treasury: +(ours * m.split.treasuryBps / 10_000).toFixed(3),
    pool: +(ours * m.split.liquidityBps / 10_000).toFixed(3),
    platform: +(ours * m.split.platformBps / 10_000).toFixed(3),
  };
}

/** Price impact of a SOL buy against a CPMM pool's SOL reserve, in %. */
export function impactPct(solIn: number, solReserve: number): number {
  if (!(solIn > 0) || !(solReserve > 0)) return 0;
  return (solIn / (solReserve + solIn)) * 100;
}
