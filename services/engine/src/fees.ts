import { PublicKey, SystemProgram, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import {
  NATIVE_MINT,
  createCloseAccountInstruction,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import { bpsOf, fundSplit, repo, splitFees, splitFundFees, type Subject } from "@polystocks/core";
import type { EngineContext } from "./context.js";

/**
 * Claim every subject's fees, unwrap to native SOL, pay the platform its
 * share, and credit the AI share to that subject's treasury.
 */
export async function claimAllFees(ctx: EngineContext): Promise<void> {
  if (ctx.env.KILL_SWITCH) return;
  const platformId = ctx.env.LAUNCHLAB_PLATFORM_ID;
  const subjects = await repo.listSubjects(ctx.db, ["live", "graduated"]);
  for (const s of subjects) {
    try {
      if (s.status === "graduated" && s.cpmmPoolId) await claimFundFees(ctx, s);
      else if (platformId) await claimForSubject(ctx, s, new PublicKey(platformId));
    } catch (err) {
      ctx.log.error({ subject: s.id, err }, "fee claim failed");
    }
  }
}

/**
 * Fund pools: collect the 1.75% creator fee (always SOL) and split it
 * treasury / liquidity / platform (default 60 / 20 / 20).
 */
async function claimFundFees(ctx: EngineContext, s: Subject): Promise<void> {
  const claimed = await ctx.pool.collectCreatorFee(s.cpmmPoolId!);
  if (!claimed) return;
  await unwrapWsol(ctx);
  const split = splitFundFees(claimed.lamports, fundSplit(ctx.env));
  const toFloat = bpsOf(split.treasury, ctx.env.SOLANA_FLOAT_BPS);
  const fresh = await repo.recordFeeEvent(ctx.db, {
    subjectId: s.id, source: "cpmm_creator", amountLamports: claimed.lamports,
    aiLamports: split.treasury, platformLamports: split.platform, toFloatLamports: toFloat,
    liquidityLamports: split.liquidity, signature: claimed.signature,
  });
  if (!fresh) return;
  await payPlatform(ctx, s, split.platform);
  ctx.log.info(
    { subject: s.id, lamports: claimed.lamports.toString(), treasury: split.treasury.toString(), liquidity: split.liquidity.toString(), platform: split.platform.toString() },
    "fund fees settled",
  );
}

/** Locked LP earns the pool's LP fee share: harvest it and add it all back as liquidity. */
export async function harvestLpFees(ctx: EngineContext): Promise<void> {
  if (ctx.env.KILL_SWITCH) return;
  for (const s of await repo.listSubjects(ctx.db, ["graduated"])) {
    if (!s.cpmmPoolId) continue;
    try {
      const h = await ctx.walletLock.run(() => ctx.pool.harvestLockedLp(s.cpmmPoolId!));
      if (h.lamports <= 0n || !h.signatures[0]) continue;
      await repo.recordFeeEvent(ctx.db, {
        subjectId: s.id, source: "cpmm_lp", amountLamports: h.lamports, aiLamports: 0n, platformLamports: 0n,
        toFloatLamports: 0n, liquidityLamports: h.lamports, signature: h.signatures[0],
      });
      ctx.log.info({ subject: s.id, lamports: h.lamports.toString() }, "LP fees harvested into liquidity");
    } catch (err) {
      ctx.log.error({ subject: s.id, err }, "LP harvest failed");
    }
  }
}

async function payPlatform(ctx: EngineContext, s: Subject, lamports: bigint): Promise<void> {
  const revenue = ctx.env.PLATFORM_REVENUE_WALLET;
  if (!revenue || lamports <= 0n || revenue === ctx.owner.publicKey.toBase58()) return;
  const tx = new Transaction().add(
    SystemProgram.transfer({ fromPubkey: ctx.owner.publicKey, toPubkey: new PublicKey(revenue), lamports }),
  );
  const sig = await sendAndConfirmTransaction(ctx.conn, tx, [ctx.owner]);
  await repo.audit(ctx.db, "engine", "platform_revenue_paid", s.id, { lamports, sig });
}

async function claimForSubject(ctx: EngineContext, s: Subject, platformId: PublicKey): Promise<void> {
  if (s.status === "live" && s.launchPoolId) {
    const poolId = new PublicKey(s.launchPoolId);
    const state = await ctx.launchlab.poolState(poolId);
    // Claim whatever accrued on the curve, including right before migration.
    const claimed = await ctx.launchlab.claimPlatformFee(platformId, poolId, ctx.owner.publicKey);
    if (claimed) await settle(ctx, s, "launchlab_platform", claimed.lamports, claimed.signature);

    if (state.status !== 0) {
      const cpmm = s.mint ? await ctx.launchlab.findCpmmPool(s.mint) : null;
      if (cpmm) {
        await repo.markGraduated(ctx.db, s.id, cpmm);
        await repo.audit(ctx.db, "engine", "graduated", s.id, { cpmm });
        ctx.log.info({ subject: s.id, cpmm }, "subject graduated to CPMM");
      }
    }
    return;
  }

  if (s.status === "graduated" && s.cpmmPoolId) {
    const claimed = await ctx.launchlab.collectCpmmCreatorFee(s.cpmmPoolId);
    if (claimed) await settle(ctx, s, "cpmm_creator", claimed.lamports, claimed.signature);
  }
}

async function settle(
  ctx: EngineContext,
  s: Subject,
  source: "launchlab_platform" | "cpmm_creator",
  lamports: bigint,
  signature: string,
): Promise<void> {
  await unwrapWsol(ctx);
  const split = splitFees(lamports, ctx.env.AI_TREASURY_BPS);
  const toFloat = bpsOf(split.ai, ctx.env.SOLANA_FLOAT_BPS);

  const fresh = await repo.recordFeeEvent(ctx.db, {
    subjectId: s.id, source, amountLamports: lamports,
    aiLamports: split.ai, platformLamports: split.platform, toFloatLamports: toFloat, signature,
  });
  if (!fresh) return;

  // Pay the platform its share. The AI share stays in the engine wallet,
  // tracked per subject in the DB, until spent on buybacks or bridged.
  const revenue = ctx.env.PLATFORM_REVENUE_WALLET;
  if (revenue && split.platform > 0n && revenue !== ctx.owner.publicKey.toBase58()) {
    const tx = new Transaction().add(
      SystemProgram.transfer({
        fromPubkey: ctx.owner.publicKey,
        toPubkey: new PublicKey(revenue),
        lamports: split.platform,
      }),
    );
    const sig = await sendAndConfirmTransaction(ctx.conn, tx, [ctx.owner]);
    await repo.audit(ctx.db, "engine", "platform_revenue_paid", s.id, { lamports: split.platform, sig });
  }
  ctx.log.info(
    { subject: s.id, source, lamports: lamports.toString(), ai: split.ai.toString(), platform: split.platform.toString() },
    "fees settled",
  );
}

/** Close the engine's WSOL account (if any) so claimed fees become native SOL. */
async function unwrapWsol(ctx: EngineContext): Promise<void> {
  const ata = getAssociatedTokenAddressSync(NATIVE_MINT, ctx.owner.publicKey);
  const info = await ctx.conn.getAccountInfo(ata);
  if (!info) return;
  const tx = new Transaction().add(
    createCloseAccountInstruction(ata, ctx.owner.publicKey, ctx.owner.publicKey),
  );
  await sendAndConfirmTransaction(ctx.conn, tx, [ctx.owner]);
}
