import { FundPool, Hyperliquid, LaunchLab, connection, keypairFromSecret } from "@polystocks/chain";
import {
  createLogger,
  createPool,
  loadEnv,
  migrate,
  repo,
  requireEnv,
  runLoop,
  shutdownSignal,
} from "@polystocks/core";
import { DripScheduler } from "./buybacks.js";
import { Mutex, type EngineContext } from "./context.js";
import { markEquity } from "./equity.js";
import { executeNext } from "./executor.js";
import { claimAllFees, harvestLpFees } from "./fees.js";
import { deepenPools, snapshotPools } from "./liquidity.js";

const log = createLogger("engine");

async function main(): Promise<void> {
  const env = loadEnv();
  requireEnv(env, "PLATFORM_SECRET_KEY");
  if (env.TRADING_MODE === "live") requireEnv(env, "HL_AGENT_PRIVATE_KEY");

  const db = createPool(env.DATABASE_URL);
  await migrate(db, (m) => log.info(m));

  const conn = connection(env.SOLANA_RPC_URL);
  const owner = keypairFromSecret(env.PLATFORM_SECRET_KEY!);
  const launchlab = await LaunchLab.create({
    connection: conn,
    owner,
    cluster: env.SOLANA_CLUSTER,
    jito: env.USE_JITO ? { blockEngineUrl: env.JITO_BLOCK_ENGINE_URL, tipLamports: env.JITO_TIP_LAMPORTS } : undefined,
  });
  const pool = await FundPool.create({
    connection: conn,
    owner,
    cluster: env.SOLANA_CLUSTER,
    jito: env.USE_JITO ? { blockEngineUrl: env.JITO_BLOCK_ENGINE_URL, tipLamports: env.JITO_TIP_LAMPORTS } : undefined,
  });
  const hl = new Hyperliquid({ agentPrivateKey: env.HL_AGENT_PRIVATE_KEY, testnet: env.HL_TESTNET });
  const ctx: EngineContext = { env, log, db, conn, owner, launchlab, pool, hl, walletLock: new Mutex() };

  log.info(
    {
      wallet: owner.publicKey.toBase58(),
      cluster: env.SOLANA_CLUSTER,
      mode: env.TRADING_MODE,
      killSwitch: env.KILL_SWITCH,
      split: `${env.FEE_TREASURY_BPS}/${env.FEE_LIQUIDITY_BPS}/${env.FEE_PLATFORM_BPS}`,
    },
    "engine starting",
  );
  if (env.KILL_SWITCH) log.warn("KILL_SWITCH is on: nothing will be signed");

  const signal = shutdownSignal(log);
  const drip = new DripScheduler(ctx);
  let lastRequeue = 0;

  await Promise.all([
    runLoop("fees", log, () => claimAllFees(ctx), () => env.FEE_CLAIM_INTERVAL_SEC * 1000, signal),
    runLoop("equity", log, () => markEquity(ctx), () => 30_000, signal),
    runLoop("drip", log, () => drip.tick(), () => 2_000, signal),
    runLoop("snapshots", log, () => snapshotPools(ctx), () => env.SNAPSHOT_INTERVAL_SEC * 1000, signal),
    runLoop("liquidity", log, () => deepenPools(ctx), () => env.LIQUIDITY_INTERVAL_SEC * 1000, signal),
    runLoop("lp-harvest", log, () => harvestLpFees(ctx), () => env.LP_HARVEST_INTERVAL_SEC * 1000, signal),
    runLoop(
      "executor",
      log,
      async () => {
        if (Date.now() - lastRequeue > 60_000) {
          lastRequeue = Date.now();
          const n = await repo.requeueStaleIntents(db);
          if (n) log.warn({ n }, "requeued stale intents");
        }
        // Drain the queue quickly; idle-wait only when it's empty.
        while (!signal.aborted && (await executeNext(ctx))) { /* keep going */ }
      },
      () => 1_500,
      signal,
    ),
  ]);
  await db.end();
}

main().catch((err) => {
  log.fatal({ err }, "engine crashed");
  process.exit(1);
});
