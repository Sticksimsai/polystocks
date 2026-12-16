import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createLogger, createPool, loadEnv, migrate, repo, type Db } from "@polystocks/core";
import { Mutex, type EngineContext } from "../src/context.js";
import { executeNext } from "../src/executor.js";

/**
 * End-to-end through the engine with fake venue clients:
 * AI intent -> risk engine -> paper fill -> close in profit -> profit lock
 * -> fronted from float -> instant buyback.
 */
const url = process.env.TEST_DATABASE_URL;
const d = url ? describe : describe.skip;

d("executor (paper mode, fake venues)", () => {
  let db: Db;
  let ctx: EngineContext;
  const prices: Record<string, number> = { SOL: 200, DOGE: 0.4 };
  const buys: { lamports: bigint }[] = [];

  beforeAll(async () => {
    db = createPool(url!, 4);
    await db.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
    await migrate(db, () => undefined);
    await repo.upsertSubject(db, { id: "elon", displayName: "Elon Musk", ticker: "ELON", watchlist: { perps: ["DOGE"] } });
    await repo.markLaunched(db, "elon", "11111111111111111111111111111111", "11111111111111111111111111111111");
    await repo.setEquity(db, "elon", 10_000);
    // 5 SOL of float available to front instant buybacks.
    await repo.adjustTransferBalances(db, "elon", { floatLamports: 5_000_000_000n });

    const env = loadEnv({
      DATABASE_URL: url!, TRADING_MODE: "paper", PROFIT_LOCK_BPS: "4000", BUYBACK_BURN: "false",
      BUY_MIN_LAMPORTS: "1000000",
    });
    ctx = {
      env, db, log: createLogger("test", "silent"),
      conn: {} as never, owner: {} as never, pool: {} as never, walletLock: new Mutex(),
      hl: { mid: async (c: string) => prices[c] ?? 1 } as never,
      launchlab: {
        quoteCurveBuy: async (_: unknown, lamports: bigint) => ({ lamportsIn: lamports, tokensOut: lamports * 10n, priceImpactBps: 20 }),
        buyOnCurve: async (_: unknown, lamports: bigint) => { buys.push({ lamports }); return `sig-${buys.length}`; },
      } as never,
    };
  });
  afterAll(async () => db?.end());

  const intent = (o: Record<string, unknown>) => ({
    subjectId: "elon", venue: "hyperliquid", market: "DOGE", side: "long",
    notionalUsd: 800, leverage: 3, confidence: 0.8, reason: "test", sources: [], ...o,
  });

  it("opens a position from an AI intent", async () => {
    await repo.insertIntent(db, intent({}) as never);
    expect(await executeNext(ctx)).toBe(true);
    const [pos] = await repo.listPositions(db, "elon");
    expect(pos).toMatchObject({ market: "DOGE", side: "long", notionalUsd: 800, entryPrice: 0.4, size: 2000 });
  });

  it("clamps an oversized intent and rejects its own token", async () => {
    await repo.insertIntent(db, intent({ notionalUsd: 50_000 }) as never);
    await executeNext(ctx);
    const [pos] = await repo.listPositions(db, "elon");
    expect(pos!.notionalUsd).toBe(800 + 1000); // added at the 10%-of-equity cap

    await repo.insertIntent(db, intent({ market: "ELON" }) as never);
    await executeNext(ctx);
    const last = (await db.query("SELECT status FROM trade_intents ORDER BY created_at DESC LIMIT 1")).rows[0];
    expect(last.status).toBe("rejected");
  });

  it("closes in profit, locks 40% and buys back instantly", async () => {
    prices.DOGE = 0.5; // +25%
    await repo.insertIntent(db, intent({ side: "close", notionalUsd: 0 }) as never);
    await executeNext(ctx);

    expect(await repo.listPositions(db, "elon")).toHaveLength(0);
    const trade = (await db.query("SELECT realised_pnl_usd FROM trades WHERE side = 'close'")).rows[0];
    expect(Number(trade.realised_pnl_usd)).toBeCloseTo(450, 4); // 4500 DOGE * $0.10

    // 40% of $450 = $180 = 0.9 SOL at $200, fronted from the float and bought instantly.
    expect(buys.reduce((s, b) => s + b.lamports, 0n)).toBe(900_000_000n);
    const b = await repo.getBalances(db, "elon");
    expect(b.floatLamports).toBe(4_100_000_000n);
    expect(b.buybackBufferLamports).toBe(0n);
    expect(b.owedFromVenueUsd).toBeCloseTo(180, 4);
    const bb = await db.query("SELECT kind, status FROM buybacks");
    expect(bb.rows).toEqual([{ kind: "trade", status: "confirmed" }]);
  });

  it("refunds the buffer when price impact is too high", async () => {
    ctx.launchlab = {
      ...(ctx.launchlab as object),
      quoteCurveBuy: async (_: unknown, l: bigint) => ({ lamportsIn: l, tokensOut: 1n, priceImpactBps: 900 }),
    } as never;
    await repo.creditBuffer(db, "elon", 100_000_000n);
    const { executeBuy } = await import("../src/buybacks.js");
    const s = (await repo.getSubject(db, "elon"))!;
    await executeBuy(ctx, s, 100_000_000n, "drip");
    expect((await repo.getBalances(db, "elon")).buybackBufferLamports).toBe(100_000_000n);
    const last = (await db.query("SELECT status FROM buybacks ORDER BY id DESC LIMIT 1")).rows[0];
    expect(last.status).toBe("skipped");
  });

  it("does nothing while the kill switch is on", async () => {
    ctx.env = { ...ctx.env, KILL_SWITCH: true };
    await repo.insertIntent(db, intent({}) as never);
    await executeNext(ctx);
    expect(await repo.listPositions(db, "elon")).toHaveLength(0);
  });
});

d("fund ledger (CPMM pool)", () => {
  let db: Db;
  beforeAll(async () => {
    db = createPool(url!, 2);
  });
  afterAll(async () => { await db.end(); });

  it("routes the liquidity share of fees into the liquidity buffer and snapshots work", async () => {
    await repo.upsertSubject(db, { id: "jensen", displayName: "Jensen Huang", ticker: "JENSEN", watchlist: {} });
    await repo.markFundLaunched(db, "jensen", {
      mint: "So11111111111111111111111111111111111111112x", poolId: "pool-j", decimals: 6,
      supplyRaw: 1_000_000_000_000_000n, seedLamports: 2_500_000_000n, seedUsd: 500,
    });
    const ok = await repo.recordFeeEvent(db, {
      subjectId: "jensen", source: "cpmm_creator", amountLamports: 1_000_000_000n, aiLamports: 600_000_000n,
      platformLamports: 200_000_000n, toFloatLamports: 150_000_000n, liquidityLamports: 200_000_000n, signature: "fee-j-1",
    });
    expect(ok).toBe(true);
    const b = await repo.getBalances(db, "jensen");
    expect(b.liquidityBufferLamports).toBe(200_000_000n);
    expect(b.floatLamports).toBe(150_000_000n);
    expect(b.pendingToVenueLamports).toBe(450_000_000n);
    expect(await repo.debitLiquidity(db, "jensen", 300_000_000n)).toBe(false);
    expect(await repo.debitLiquidity(db, "jensen", 200_000_000n)).toBe(true);

    await repo.insertSnapshot(db, "jensen", {
      solReserve: 2_500_000_000n, tokenReserve: 1_000_000_000_000_000n, priceSol: 2.5e-9, solUsd: 200, burnedRaw: 0n, treasuryUsd: 100,
    });
    const snap = await repo.latestSnapshot(db, "jensen");
    expect(snap?.priceSol).toBeCloseTo(2.5e-9, 15);
    const s = await repo.getSubject(db, "jensen");
    expect(s?.status).toBe("graduated");
    expect(s?.supplyRaw).toBe(1_000_000_000_000_000n);
  });
});
