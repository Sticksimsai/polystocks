import { PublicKey, SystemProgram, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import { Hyperliquid, HyperliquidTreasury, connection, keypairFromSecret } from "@polystocks/chain";
import { createLogger, createPool, loadEnv, migrate, repo, requireEnv, withTx, type Db, type Env } from "@polystocks/core";

/**
 * Runs as a Render cron job (every 10 minutes) and exits.
 *
 *  to_venue:  AI share of fees (SOL on Solana) -> Unit bridge -> HL master
 *             -> sold to USDC -> split to each subject's sub-account.
 *  to_solana: profit locks the engine fronted from the Solana float
 *             -> pulled from the sub-account -> bought as SOL on HL spot
 *             -> sent through Unit back to the engine wallet -> float refilled.
 *
 * Bridge addresses are pinned in env after manual verification (see
 * docs/RUNBOOK.md); this job never trusts an address fetched at runtime.
 */
const log = createLogger("rebalancer");

async function main(): Promise<void> {
  const env = loadEnv();
  if (!env.REBALANCER_ENABLED) {
    log.info("REBALANCER_ENABLED=false; nothing to do");
    return;
  }
  if (env.KILL_SWITCH) {
    log.warn("kill switch on; skipping");
    return;
  }
  requireEnv(env, "PLATFORM_SECRET_KEY", "HL_MASTER_PRIVATE_KEY", "UNIT_SOL_DEPOSIT_ADDRESS", "UNIT_SOL_WITHDRAW_ADDRESS", "HL_SOL_SPOT_TOKEN");
  const db = createPool(env.DATABASE_URL, 2);
  try {
    await migrate(db, (m) => log.info(m));
    const hlt = new HyperliquidTreasury({ masterPrivateKey: env.HL_MASTER_PRIVATE_KEY!, testnet: env.HL_TESTNET });
    const hl = new Hyperliquid({ testnet: env.HL_TESTNET });
    await bridgeToVenue(env, db);
    await distributeArrivals(env, db, hlt, hl);
    await pullProfitsBack(env, db, hlt, hl);
  } finally {
    await db.end();
  }
}

/** Step 1: send pending SOL to the Unit deposit address in one transfer. */
async function bridgeToVenue(env: Env, db: Db): Promise<void> {
  const rows = (await db.query(
    "SELECT subject_id, pending_to_venue_lamports FROM treasuries WHERE pending_to_venue_lamports > 0",
  )).rows as { subject_id: string; pending_to_venue_lamports: string }[];
  const total = rows.reduce((s, r) => s + BigInt(r.pending_to_venue_lamports), 0n);
  if (total < env.REBALANCE_MIN_LAMPORTS) return;

  const owner = keypairFromSecret(env.PLATFORM_SECRET_KEY!);
  const conn = connection(env.SOLANA_RPC_URL);
  const tx = new Transaction().add(SystemProgram.transfer({
    fromPubkey: owner.publicKey,
    toPubkey: new PublicKey(env.UNIT_SOL_DEPOSIT_ADDRESS!),
    lamports: total,
  }));
  const sig = await sendAndConfirmTransaction(conn, tx, [owner]);

  await withTx(db, async (c) => {
    for (const r of rows) {
      const amt = BigInt(r.pending_to_venue_lamports);
      await repo.adjustTransferBalances(c, r.subject_id, { pendingToVenueLamports: -amt });
      await repo.recordTransfer(c, { subjectId: r.subject_id, direction: "to_venue", asset: "SOL", amount: amt, status: "sent", ref: sig });
    }
  });
  log.info({ lamports: total.toString(), sig }, "bridged SOL to Hyperliquid");
}

/** Step 2: once bridged SOL lands on HL, sell it and fund each sub-account pro rata. */
async function distributeArrivals(env: Env, db: Db, hlt: HyperliquidTreasury, hl: Hyperliquid): Promise<void> {
  const sent = (await db.query(
    "SELECT id, subject_id, amount FROM transfers WHERE direction = 'to_venue' AND status = 'sent' ORDER BY id",
  )).rows as { id: string; subject_id: string; amount: string }[];
  if (!sent.length) return;

  const expectedSol = sent.reduce((s, r) => s + Number(r.amount), 0) / 1e9;
  const available = await hlt.spotBalance(env.HL_SOL_SPOT_COIN);
  // Unit deducts a small bridge fee; accept arrival at >= 97% of what was sent.
  if (available < expectedSol * 0.97) {
    log.info({ expectedSol, available }, "waiting for bridged SOL to arrive");
    return;
  }

  const { filled, avgPx } = await hlt.spotIoc(env.HL_SOL_SPOT_PAIR, false, available);
  const usdc = filled * avgPx * 0.999;
  await hlt.classTransfer(usdc, true);

  for (const r of sent) {
    const share = (Number(r.amount) / 1e9 / expectedSol) * usdc;
    const s = await repo.getSubject(db, r.subject_id);
    if (s?.hlSubaccount && share >= 1) await hlt.moveToSub(s.hlSubaccount, share, true);
    await db.query("UPDATE transfers SET status = 'confirmed', updated_at = now() WHERE id = $1", [r.id]);
    await repo.audit(db, "rebalancer", "funded_subaccount", r.subject_id, { usd: share });
  }
  log.info({ usdc, subjects: sent.length }, "funded sub-accounts");
}

/** Step 3: pull fronted profit locks back from each sub-account to Solana. */
async function pullProfitsBack(env: Env, db: Db, hlt: HyperliquidTreasury, hl: Hyperliquid): Promise<void> {
  const rows = (await db.query(
    `SELECT t.subject_id, t.owed_from_venue_usd, s.hl_subaccount FROM treasuries t
     JOIN subjects s ON s.id = t.subject_id
     WHERE t.owed_from_venue_usd >= $1 AND s.hl_subaccount IS NOT NULL`,
    [env.REBALANCE_MIN_USD],
  )).rows as { subject_id: string; owed_from_venue_usd: string; hl_subaccount: string }[];

  for (const r of rows) {
    const usd = Number(r.owed_from_venue_usd);
    try {
      await hlt.moveToSub(r.hl_subaccount, usd, false);
      await hlt.classTransfer(usd, false);
      const solPx = await hl.mid("SOL");
      const { filled } = await hlt.spotIoc(env.HL_SOL_SPOT_PAIR, true, (usd / solPx) * 0.995);
      await hlt.spotSend(env.UNIT_SOL_WITHDRAW_ADDRESS!, env.HL_SOL_SPOT_TOKEN!, filled);
      const lamports = BigInt(Math.floor(filled * 1e9 * 0.99)); // net of bridge fee estimate
      await withTx(db, async (c) => {
        await repo.adjustTransferBalances(c, r.subject_id, { owedFromVenueUsd: -usd, floatLamports: lamports });
        await repo.recordTransfer(c, { subjectId: r.subject_id, direction: "to_solana", asset: "SOL", amount: lamports, status: "sent" });
      });
      log.info({ subject: r.subject_id, usd, sol: filled }, "pulled profit back to Solana float");
    } catch (err) {
      log.error({ subject: r.subject_id, err }, "pull back failed");
      await repo.audit(db, "rebalancer", "pull_back_failed", r.subject_id, { usd, error: (err as Error).message });
    }
  }
}

main().catch((err) => {
  log.fatal({ err }, "rebalancer failed");
  process.exit(1);
});
