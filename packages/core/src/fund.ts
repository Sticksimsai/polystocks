/**
 * Fund mechanics: how every fee and every profit is routed, and how the
 * backing floor decides how hard the treasury buys.
 *
 * The token trades on a Raydium CPMM pool with a 2% fee per trade:
 * 0.25% to Raydium, 1.75% "creator fee" to us, always paid in SOL.
 * Our 1.75% is split three ways (default 60 / 20 / 20):
 *   treasury  -> trades the news on Hyperliquid, profits buy back + burn
 *   liquidity -> added to the pool and locked forever, so it gets deeper
 *   platform  -> platform revenue
 */
import { BPS, assertBps } from "./fees.js";

export interface FundSplitBps {
  treasury: number;
  liquidity: number;
  platform: number;
}

export interface FundSplit {
  treasury: bigint;
  liquidity: bigint;
  platform: bigint;
}

export function assertFundSplit(s: FundSplitBps): void {
  assertBps(s.treasury, "treasury");
  assertBps(s.liquidity, "liquidity");
  assertBps(s.platform, "platform");
  if (s.treasury + s.liquidity + s.platform !== 10_000) {
    throw new RangeError(`fee split must add up to 10000 bps, got ${s.treasury + s.liquidity + s.platform}`);
  }
}

/** Split a fee three ways. Rounding dust goes to the treasury. */
export function splitFundFees(amount: bigint, s: FundSplitBps): FundSplit {
  assertFundSplit(s);
  if (amount < 0n) throw new RangeError("amount must be >= 0");
  const liquidity = (amount * BigInt(s.liquidity)) / BPS;
  const platform = (amount * BigInt(s.platform)) / BPS;
  return { treasury: amount - liquidity - platform, liquidity, platform };
}

/**
 * Backing per token, in USD: what the treasury holds for every token that
 * still exists. Burned tokens no longer count, so every burn raises it.
 * Returns 0 when nothing is backed yet.
 */
export function backingPerToken(treasuryUsd: number, supplyRaw: bigint, burnedRaw: bigint, decimals: number): number {
  const live = supplyRaw - burnedRaw;
  if (live <= 0n || !(treasuryUsd > 0)) return 0;
  return treasuryUsd / (Number(live) / 10 ** decimals);
}

export interface FloorConfig {
  /** Buyback size multiplier when the price is far below backing. */
  maxMultiplier: number;
  /** Discount (bps below backing) at which the full multiplier applies. */
  fullDiscountBps: number;
}

/**
 * How much harder to buy back. 1 at or above backing, rising linearly to
 * `maxMultiplier` once the price is `fullDiscountBps` below backing.
 */
export function floorMultiplier(priceUsd: number, backingUsd: number, cfg: FloorConfig): number {
  if (!(backingUsd > 0) || !(priceUsd > 0) || priceUsd >= backingUsd) return 1;
  const discountBps = (1 - priceUsd / backingUsd) * 10_000;
  const t = Math.min(1, discountBps / Math.max(1, cfg.fullDiscountBps));
  return 1 + t * (cfg.maxMultiplier - 1);
}

/**
 * Route a locked profit. Below backing every lamport buys back (defend the
 * floor). At or above backing it's split between buybacks and deepening
 * the pool, so the price gets steadier as the fund grows.
 */
export function routeProfit(
  lamports: bigint,
  priceUsd: number,
  backingUsd: number,
  liquidityBps: number,
): { buyback: bigint; liquidity: bigint } {
  assertBps(liquidityBps, "liquidityBps");
  if (lamports <= 0n) return { buyback: 0n, liquidity: 0n };
  const belowFloor = backingUsd > 0 && priceUsd > 0 && priceUsd < backingUsd;
  if (belowFloor) return { buyback: lamports, liquidity: 0n };
  const liquidity = (lamports * BigInt(liquidityBps)) / BPS;
  return { buyback: lamports - liquidity, liquidity };
}

/**
 * Single-sided "zap": we hold only SOL but a CPMM deposit needs both sides.
 * Returns how much SOL to swap into the token first so the remainder and
 * the tokens bought match the pool ratio after the swap.
 *
 * For reserve R (SOL side), fee f and amount A, the swap s solves
 *   s = ( sqrt(R²(2-f)² + 4(1-f)·R·A) - R(2-f) ) / (2(1-f))
 */
export function zapSwapAmount(lamports: bigint, solReserve: bigint, feeBps: number): bigint {
  if (lamports <= 0n || solReserve <= 0n) return 0n;
  assertBps(feeBps, "feeBps");
  const R = Number(solReserve);
  const A = Number(lamports);
  const f = feeBps / 10_000;
  const s = (Math.sqrt(R * R * (2 - f) ** 2 + 4 * (1 - f) * R * A) - R * (2 - f)) / (2 * (1 - f));
  const out = BigInt(Math.max(0, Math.floor(s)));
  return out > lamports ? lamports : out;
}

/** Constant-product output after an input-side fee. */
export function cpmmOut(amountIn: bigint, reserveIn: bigint, reserveOut: bigint, feeBps: number): bigint {
  if (amountIn <= 0n || reserveIn <= 0n || reserveOut <= 0n) return 0n;
  const inAfterFee = (amountIn * (BPS - BigInt(feeBps))) / BPS;
  return (reserveOut * inAfterFee) / (reserveIn + inAfterFee);
}

/** Price impact of a buy in bps, against the pool's spot price (fee excluded). */
export function cpmmImpactBps(amountIn: bigint, reserveIn: bigint): number {
  if (amountIn <= 0n || reserveIn <= 0n) return 0;
  // After a constant-product swap, the effective price is worse than spot by A/(R+A).
  return Math.round((Number(amountIn) / (Number(reserveIn) + Number(amountIn))) * 10_000);
}
