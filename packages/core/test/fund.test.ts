import { describe, expect, it } from "vitest";
import {
  backingPerToken, cpmmImpactBps, cpmmOut, floorMultiplier, routeProfit, splitFundFees, zapSwapAmount,
} from "../src/fund.js";

const split = { treasury: 6000, liquidity: 2000, platform: 2000 };

describe("splitFundFees", () => {
  it("splits 60/20/20 and gives dust to the treasury", () => {
    const s = splitFundFees(1_000_000_001n, split);
    expect(s.liquidity).toBe(200_000_000n);
    expect(s.platform).toBe(200_000_000n);
    expect(s.treasury).toBe(600_000_001n);
    expect(s.treasury + s.liquidity + s.platform).toBe(1_000_000_001n);
  });
  it("rejects splits that don't add to 100%", () => {
    expect(() => splitFundFees(1n, { treasury: 6000, liquidity: 2000, platform: 1000 })).toThrow();
  });
});

describe("backingPerToken", () => {
  it("divides treasury by tokens that still exist", () => {
    // $10k treasury, 1B supply (6 dp), 100M burned -> 900M live
    expect(backingPerToken(10_000, 1_000_000_000_000_000n, 100_000_000_000_000n, 6)).toBeCloseTo(10_000 / 900_000_000, 15);
  });
  it("is 0 with no treasury", () => {
    expect(backingPerToken(0, 1n, 0n, 0)).toBe(0);
  });
});

describe("floorMultiplier", () => {
  const cfg = { maxMultiplier: 3, fullDiscountBps: 2000 };
  it("is 1 at or above backing", () => {
    expect(floorMultiplier(1.1, 1, cfg)).toBe(1);
    expect(floorMultiplier(1, 1, cfg)).toBe(1);
  });
  it("ramps to the max at the full discount", () => {
    expect(floorMultiplier(0.9, 1, cfg)).toBeCloseTo(2, 6);
    expect(floorMultiplier(0.8, 1, cfg)).toBeCloseTo(3, 6);
    expect(floorMultiplier(0.5, 1, cfg)).toBeCloseTo(3, 6);
  });
  it("ignores missing data", () => {
    expect(floorMultiplier(0, 1, cfg)).toBe(1);
    expect(floorMultiplier(1, 0, cfg)).toBe(1);
  });
});

describe("routeProfit", () => {
  it("sends everything to buybacks below backing", () => {
    expect(routeProfit(1000n, 0.9, 1, 5000)).toEqual({ buyback: 1000n, liquidity: 0n });
  });
  it("splits above backing", () => {
    expect(routeProfit(1000n, 1.2, 1, 5000)).toEqual({ buyback: 500n, liquidity: 500n });
  });
  it("splits when there is no backing yet", () => {
    expect(routeProfit(1000n, 1, 0, 5000)).toEqual({ buyback: 500n, liquidity: 500n });
  });
});

describe("zap", () => {
  it("leaves a remainder that matches the post-swap pool ratio", () => {
    const R = 5_000_000_000n; // 5 SOL
    const T = 1_000_000_000_000_000n; // 1B tokens
    const A = 1_000_000_000n; // add 1 SOL
    const fee = 200; // 2%
    const s = zapSwapAmount(A, R, fee);
    const tokensOut = cpmmOut(s, R, T, fee);
    const solAfter = R + s; // fee stays in the pool on Raydium (ignore protocol cut)
    const tokAfter = T - tokensOut;
    const rest = A - s;
    const needTokens = (rest * tokAfter) / solAfter;
    // within 0.1%
    const diff = Number(needTokens > tokensOut ? needTokens - tokensOut : tokensOut - needTokens);
    expect(diff / Number(tokensOut)).toBeLessThan(0.001);
    expect(s).toBeGreaterThan((A * 45n) / 100n);
    expect(s).toBeLessThan((A * 55n) / 100n);
  });
});

describe("cpmmImpactBps", () => {
  it("matches the thin-pool example: $100 into $500 moves ~17%", () => {
    expect(cpmmImpactBps(100n, 500n)).toBe(1667);
  });
});
