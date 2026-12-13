import { describe, expect, it } from "vitest";
import { evaluate, nextUtcMidnight } from "../src/risk.js";
import type { RiskConfig, TradeIntent, TreasuryState } from "../src/types.js";

const cfg: RiskConfig = {
  maxPositionBps: 1000,
  maxLeverage: 5,
  dailyDrawdownBps: 1500,
  maxOpenPositions: 3,
  maxGrossExposureBps: 30_000,
  minOrderUsd: 10,
  minConfidence: 0.55,
  enabledVenues: ["hyperliquid"],
  blockedMarkets: ["ELON"],
};

const state = (o: Partial<TreasuryState> = {}): TreasuryState => ({
  subjectId: "elon",
  equityUsd: 10_000,
  startOfDayEquityUsd: 10_000,
  openPositions: [],
  haltedUntil: null,
  ...o,
});

const intent = (o: Partial<TradeIntent> = {}): TradeIntent => ({
  subjectId: "elon",
  venue: "hyperliquid",
  market: "xyz:TSLA",
  side: "long",
  notionalUsd: 500,
  leverage: 3,
  confidence: 0.7,
  reason: "test",
  sources: [],
  ...o,
});

const now = new Date("2026-12-13T12:00:00Z");

describe("risk engine", () => {
  it("passes a normal trade unchanged", () => {
    const d = evaluate(intent(), state(), cfg, now);
    expect(d.ok).toBe(true);
    if (d.ok) {
      expect(d.intent.notionalUsd).toBe(500);
      expect(d.adjustments).toEqual([]);
    }
  });

  it("clamps size to 10% of equity", () => {
    const d = evaluate(intent({ notionalUsd: 5_000 }), state(), cfg, now);
    expect(d.ok && d.intent.notionalUsd).toBe(1_000);
  });

  it("clamps leverage", () => {
    const d = evaluate(intent({ leverage: 40 }), state(), cfg, now);
    expect(d.ok && d.intent.leverage).toBe(5);
  });

  it("clamps to remaining gross exposure", () => {
    const open = [{ venue: "hyperliquid" as const, market: "DOGE", side: "long" as const, notionalUsd: 29_800 }];
    const d = evaluate(intent({ notionalUsd: 900 }), state({ openPositions: open }), cfg, now);
    expect(d.ok && d.intent.notionalUsd).toBe(200);
  });

  it("trips the drawdown breaker at 15% and halts until next UTC midnight", () => {
    const d = evaluate(intent(), state({ equityUsd: 8_500 }), cfg, now);
    expect(d.ok).toBe(false);
    if (!d.ok) expect(d.haltUntil?.toISOString()).toBe("2026-12-14T00:00:00.000Z");
  });

  it("still allows closing while halted", () => {
    const open = [{ venue: "hyperliquid" as const, market: "xyz:TSLA", side: "long" as const, notionalUsd: 500 }];
    const halted = state({ openPositions: open, haltedUntil: new Date("2026-12-14T00:00:00Z"), equityUsd: 1 });
    expect(evaluate(intent({ side: "close" }), halted, cfg, now).ok).toBe(true);
  });

  it("rejects new positions while halted", () => {
    const d = evaluate(intent(), state({ haltedUntil: new Date("2026-12-14T00:00:00Z") }), cfg, now);
    expect(d.ok).toBe(false);
  });

  it("blocks the subject's own token, case-insensitively", () => {
    expect(evaluate(intent({ market: "elon" }), state(), cfg, now).ok).toBe(false);
  });

  it("rejects disabled venues and wrong side types", () => {
    expect(evaluate(intent({ venue: "polymarket", side: "buy_yes" }), state(), cfg, now).ok).toBe(false);
    expect(evaluate(intent({ side: "buy_yes" }), state(), cfg, now).ok).toBe(false);
  });

  it("rejects low confidence and dust orders", () => {
    expect(evaluate(intent({ confidence: 0.3 }), state(), cfg, now).ok).toBe(false);
    expect(evaluate(intent({ notionalUsd: 5 }), state(), cfg, now).ok).toBe(false);
  });

  it("caps open positions but allows adding to an existing one", () => {
    const open = ["A", "B", "C"].map((m) => ({ venue: "hyperliquid" as const, market: m, side: "long" as const, notionalUsd: 100 }));
    expect(evaluate(intent(), state({ openPositions: open }), cfg, now).ok).toBe(false);
    expect(evaluate(intent({ market: "B" }), state({ openPositions: open }), cfg, now).ok).toBe(true);
  });

  it("rejects closing a position that doesn't exist", () => {
    expect(evaluate(intent({ side: "close" }), state(), cfg, now).ok).toBe(false);
  });

  it("computes next UTC midnight", () => {
    expect(nextUtcMidnight(new Date("2026-12-31T23:59:00Z")).toISOString()).toBe("2027-01-01T00:00:00.000Z");
  });
});
