import { describe, expect, it } from "vitest";
import { chunkBuyback, dripSize, impactTooHigh, nextDripDelayMs, type DripConfig } from "../src/buyback.js";

const cfg: DripConfig = {
  minIntervalSec: 20,
  maxIntervalSec: 70,
  dripBps: 200,
  sizeJitter: 0.3,
  minBuyLamports: 5_000_000n,
  maxBuyLamports: 2_000_000_000n,
  maxPriceImpactBps: 150,
  slippageBps: 100,
};

describe("drip timing", () => {
  it("stays inside the 20-70s window", () => {
    expect(nextDripDelayMs(cfg, () => 0)).toBe(20_000);
    expect(nextDripDelayMs(cfg, () => 0.999999)).toBeLessThanOrEqual(70_000);
    expect(nextDripDelayMs(cfg, () => 0.5)).toBe(45_000);
  });
});

describe("drip sizing", () => {
  const buffer = 10_000_000_000n; // 10 SOL
  it("takes ~2% of the buffer with jitter", () => {
    expect(dripSize(buffer, cfg, () => 0.5)).toBe(200_000_000n);
    expect(dripSize(buffer, cfg, () => 0)).toBe(140_000_000n);
  });
  it("never exceeds the per-buy ceiling", () => {
    expect(dripSize(1_000_000_000_000n, cfg, () => 1)).toBe(cfg.maxBuyLamports);
  });
  it("skips dust and empty buffers", () => {
    expect(dripSize(100_000_000n, cfg, () => 0.5)).toBe(0n);
    expect(dripSize(0n, cfg)).toBe(0n);
  });
});

describe("trade buyback chunking", () => {
  it("splits big wins into capped chunks", () => {
    expect(chunkBuyback(5_000_000_000n, cfg)).toEqual([2_000_000_000n, 2_000_000_000n, 1_000_000_000n]);
  });
  it("leaves a dust remainder for the drip", () => {
    expect(chunkBuyback(2_001_000_000n, cfg)).toEqual([2_000_000_000n]);
  });
  it("ignores amounts below the minimum", () => {
    expect(chunkBuyback(1n, cfg)).toEqual([]);
  });
});

describe("price impact guard", () => {
  it("blocks high or invalid impact", () => {
    expect(impactTooHigh(149, cfg)).toBe(false);
    expect(impactTooHigh(151, cfg)).toBe(true);
    expect(impactTooHigh(Number.NaN, cfg)).toBe(true);
  });
});
