import { bpsOf } from "./fees.js";

/** Random source in [0, 1). Injected so tests are deterministic. */
export type Rng = () => number;

export interface DripConfig {
  /** Minimum seconds between drip buys. */
  minIntervalSec: number;
  /** Maximum seconds between drip buys. */
  maxIntervalSec: number;
  /** Base size of each drip as bps of the subject's buyback buffer. */
  dripBps: number;
  /** Size jitter, as a fraction (0.3 = each drip is 70%..130% of base). */
  sizeJitter: number;
  /** Drips smaller than this (lamports) are skipped and left to accumulate. */
  minBuyLamports: bigint;
  /** Hard ceiling per single buy (lamports). */
  maxBuyLamports: bigint;
  /** Skip a buy when the quoted price impact exceeds this. */
  maxPriceImpactBps: number;
  /** Slippage tolerance passed to the swap. */
  slippageBps: number;
}

/** Randomised delay so bots can't time the next buy. */
export function nextDripDelayMs(cfg: DripConfig, rng: Rng = Math.random): number {
  if (cfg.maxIntervalSec < cfg.minIntervalSec) {
    throw new RangeError("maxIntervalSec must be >= minIntervalSec");
  }
  const span = cfg.maxIntervalSec - cfg.minIntervalSec;
  return Math.round((cfg.minIntervalSec + rng() * span) * 1000);
}

/**
 * Size of the next drip buy, or 0n when the buffer is too small.
 * Never exceeds the buffer or the per-buy ceiling.
 */
export function dripSize(bufferLamports: bigint, cfg: DripConfig, rng: Rng = Math.random): bigint {
  if (bufferLamports <= 0n) return 0n;
  const base = bpsOf(bufferLamports, cfg.dripBps);
  const factor = 1 - cfg.sizeJitter + rng() * 2 * cfg.sizeJitter;
  let size = BigInt(Math.floor(Number(base) * factor));
  if (size > cfg.maxBuyLamports) size = cfg.maxBuyLamports;
  if (size > bufferLamports) size = bufferLamports;
  if (size < cfg.minBuyLamports) return 0n;
  return size;
}

/**
 * Split a trade-triggered buyback into chunks no larger than maxBuyLamports,
 * so one big win doesn't move the price in a single bot-friendly candle.
 */
export function chunkBuyback(amount: bigint, cfg: DripConfig): bigint[] {
  if (amount < cfg.minBuyLamports) return [];
  const chunks: bigint[] = [];
  let left = amount;
  while (left > 0n) {
    const c = left > cfg.maxBuyLamports ? cfg.maxBuyLamports : left;
    if (c < cfg.minBuyLamports) break; // leave dust in the buffer for the drip
    chunks.push(c);
    left -= c;
  }
  return chunks;
}

export function impactTooHigh(priceImpactBps: number, cfg: DripConfig): boolean {
  return !Number.isFinite(priceImpactBps) || priceImpactBps > cfg.maxPriceImpactBps;
}
