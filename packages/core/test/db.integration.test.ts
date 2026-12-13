import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPool, type Db } from "../src/db/pool.js";
import { migrate } from "../src/db/migrate.js";
import * as repo from "../src/db/repo.js";
import { evaluate } from "../src/risk.js";
import { bpsOf, splitFees } from "../src/fees.js";

// Runs only when a database is provided (CI starts one; locally set TEST_DATABASE_URL).
const url = process.env.TEST_DATABASE_URL;
const d = url ? describe : describe.skip;

d("database flows", () => {
  let db: Db;

  beforeAll(async () => {
    db = createPool(url!, 4);
    await db.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
    await migrate(db, () => undefined);
    await repo.upsertSubject(db, {
      id: "elon", displayName: "Elon Musk", ticker: "elon",
      watchlist: { keywords: ["Elon Musk"], perps: ["DOGE"] },
    });
  });
  afterAll(async () => db?.end());

  it("migrations are idempotent", async () => {
    expect(await migrate(db, () => undefined)).toEqual([]);
  });

  it("uppercases tickers and creates a treasury", async () => {
    const s = await repo.getSubject(db, "elon");
    expect(s?.ticker).toBe("ELON");
    expect((await repo.getBalances(db, "elon")).floatLamports).toBe(0n);
  });

  it("routes the AI share of a fee into float + pending, once per signature", async () => {
    const amount = 1_000_000_000n;
    const split = splitFees(amount, 8000);
    const toFloat = bpsOf(split.ai, 2500);
    const ev = {
      subjectId: "elon", source: "launchlab_platform" as const, amountLamports: amount,
      aiLamports: split.ai, platformLamports: split.platform, toFloatLamports: toFloat, signature: "sig-1",
    };
    expect(await repo.recordFeeEvent(db, ev)).toBe(true);
    expect(await repo.recordFeeEvent(db, ev)).toBe(false); // replay ignored
    const b = await repo.getBalances(db, "elon");
    expect(b.floatLamports).toBe(200_000_000n);
    expect(b.pendingToVenueLamports).toBe(600_000_000n);
  });

  it("fronts a profit lock from the float, capped at what the float holds", async () => {
    const moved = await repo.frontProfitLock(db, "elon", 500_000_000n, 100);
    expect(moved).toBe(200_000_000n);
    const b = await repo.getBalances(db, "elon");
    expect(b.floatLamports).toBe(0n);
    expect(b.buybackBufferLamports).toBe(200_000_000n);
    expect(b.owedFromVenueUsd).toBeCloseTo(40, 6);
  });

  it("never lets two spenders overdraw the buffer", async () => {
    const results = await Promise.all(
      Array.from({ length: 5 }, () => repo.debitBuffer(db, "elon", 60_000_000n)),
    );
    expect(results.filter(Boolean)).toHaveLength(3);
    expect((await repo.getBalances(db, "elon")).buybackBufferLamports).toBe(20_000_000n);
  });

  it("hands each queued intent to exactly one executor", async () => {
    const base = {
      subjectId: "elon", venue: "hyperliquid" as const, market: "DOGE", side: "long" as const,
      notionalUsd: 50, leverage: 2, confidence: 0.8, reason: "test", sources: [],
    };
    await repo.insertIntent(db, base);
    await repo.insertIntent(db, { ...base, notionalUsd: 60 });
    const claims = await Promise.all([repo.claimNextIntent(db), repo.claimNextIntent(db), repo.claimNextIntent(db)]);
    const got = claims.filter(Boolean);
    expect(got).toHaveLength(2);
    expect(new Set(got.map((c) => c!.id)).size).toBe(2);
  });

  it("feeds the risk engine from stored state and halts on drawdown", async () => {
    await repo.setEquity(db, "elon", 1000);
    await repo.setEquity(db, "elon", 800); // same day: start-of-day stays 1000
    const state = await repo.loadTreasuryState(db, "elon");
    expect(state.startOfDayEquityUsd).toBe(1000);
    const decision = evaluate(
      { subjectId: "elon", venue: "hyperliquid", market: "DOGE", side: "long", notionalUsd: 50, leverage: 2, confidence: 0.9, reason: "x", sources: [] },
      state,
      { maxPositionBps: 1000, maxLeverage: 5, dailyDrawdownBps: 1500, maxOpenPositions: 6, maxGrossExposureBps: 30000, minOrderUsd: 10, minConfidence: 0.5, enabledVenues: ["hyperliquid"], blockedMarkets: [] },
    );
    expect(decision.ok).toBe(false);
    if (!decision.ok && decision.haltUntil) await repo.haltTreasury(db, "elon", decision.haltUntil, decision.reason);
    expect((await repo.loadTreasuryState(db, "elon")).haltedUntil).not.toBeNull();
  });
});
