/**
 * Fee and profit maths. All amounts are integers in base units (lamports,
 * USDC micro-units) held as bigint so nothing is lost to floating point.
 */

export const BPS = 10_000n;

export interface FeeSplit {
  /** Share that goes to the subject's AI treasury. */
  ai: bigint;
  /** Share kept by the platform. */
  platform: bigint;
}

/**
 * Split a fee amount between the AI treasury and the platform.
 * Rounding dust always goes to the AI treasury so holders never lose it.
 */
export function splitFees(amount: bigint, aiBps: number): FeeSplit {
  assertBps(aiBps, "aiBps");
  if (amount < 0n) throw new RangeError("amount must be >= 0");
  const platform = (amount * (BPS - BigInt(aiBps))) / BPS;
  return { ai: amount - platform, platform };
}

/**
 * Amount of a realised profit that is locked straight into buybacks.
 * Losses lock nothing.
 */
export function profitLock(realisedPnl: bigint, lockBps: number): bigint {
  assertBps(lockBps, "lockBps");
  if (realisedPnl <= 0n) return 0n;
  return (realisedPnl * BigInt(lockBps)) / BPS;
}

/** Take `bps` of an amount, rounding down. */
export function bpsOf(amount: bigint, bps: number): bigint {
  assertBps(bps, "bps");
  return (amount * BigInt(bps)) / BPS;
}

export function assertBps(value: number, name: string): void {
  if (!Number.isInteger(value) || value < 0 || value > 10_000) {
    throw new RangeError(`${name} must be an integer between 0 and 10000, got ${value}`);
  }
}

/** USD (float, from venues) to USDC micro-units. */
export function usdToMicros(usd: number): bigint {
  if (!Number.isFinite(usd)) throw new RangeError("usd must be finite");
  return BigInt(Math.round(usd * 1_000_000));
}

export function microsToUsd(micros: bigint): number {
  return Number(micros) / 1_000_000;
}
