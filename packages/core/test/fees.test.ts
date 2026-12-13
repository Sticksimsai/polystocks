import { describe, expect, it } from "vitest";
import { bpsOf, profitLock, splitFees, usdToMicros } from "../src/fees.js";

describe("splitFees", () => {
  it("splits 80/20", () => {
    expect(splitFees(1_000_000_000n, 8000)).toEqual({ ai: 800_000_000n, platform: 200_000_000n });
  });

  it("gives rounding dust to the AI treasury and never loses a lamport", () => {
    for (const amount of [0n, 1n, 3n, 7n, 999n, 123_456_789n]) {
      const { ai, platform } = splitFees(amount, 8000);
      expect(ai + platform).toBe(amount);
      expect(ai).toBeGreaterThanOrEqual((amount * 8000n) / 10_000n);
    }
  });

  it("rejects bad bps and negative amounts", () => {
    expect(() => splitFees(1n, 10_001)).toThrow();
    expect(() => splitFees(1n, 79.5)).toThrow();
    expect(() => splitFees(-1n, 8000)).toThrow();
  });
});

describe("profitLock", () => {
  it("locks a share of profit", () => {
    expect(profitLock(usdToMicros(100), 4000)).toBe(usdToMicros(40));
  });
  it("locks nothing on a loss or flat trade", () => {
    expect(profitLock(usdToMicros(-50), 4000)).toBe(0n);
    expect(profitLock(0n, 4000)).toBe(0n);
  });
});

describe("bpsOf", () => {
  it("rounds down", () => {
    expect(bpsOf(999n, 2500)).toBe(249n);
  });
});
