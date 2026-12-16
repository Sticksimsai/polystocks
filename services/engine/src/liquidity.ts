import { repo, zapSwapAmount, type Subject } from "@polystocks/core";
import { burnHeld } from "./buybacks.js";
import { solUsd, type EngineContext } from "./context.js";

/**
 * Pool deepener. The liquidity share of every fee (and part of profits
 * above the backing floor) is added to the pool and the LP locked forever:
 *   1. swap just under half the SOL into the token ("zap"),
 *   2. deposit SOL + those tokens at the pool ratio,
 *   3. lock the LP received,
 *   4. burn any token dust left over.
 */
export async function deepenPools(ctx: EngineContext): Promise<void> {
  if (ctx.env.KILL_SWITCH) return;
  for (const s of await repo.listSubjects(ctx.db, ["graduated"])) {
    if (!s.cpmmPoolId || !s.mint) continue;
    try {
      const { liquidityBufferLamports } = await repo.getBalances(ctx.db, s.id);
      if (liquidityBufferLamports < ctx.env.LIQUIDITY_MIN_LAMPORTS) continue;
      await ctx.walletLock.run(() => deepen(ctx, s, liquidityBufferLamports));
    } catch (err) {
      ctx.log.error({ subject: s.id, err }, "deepen failed");
    }
  }
}

async function deepen(ctx: EngineContext, s: Subject, lamports: bigint): Promise<void> {
  if (!(await repo.debitLiquidity(ctx.db, s.id, lamports))) return;
  const slip = ctx.env.BUY_SLIPPAGE_BPS;
  let swapped: bigint | null = null;
  let tokens: bigint | null = null;
  try {
    const st = await ctx.pool.state(s.cpmmPoolId!);
    swapped = zapSwapAmount(lamports, st.solReserve, st.totalFeeBps);
    const quote = await ctx.pool.quoteBuy(s.cpmmPoolId!, swapped, slip);
    if (quote.priceImpactBps > ctx.env.BUY_MAX_PRICE_IMPACT_BPS * 2) {
      await repo.creditLiquidity(ctx.db, s.id, lamports);
      await repo.recordLiquidityAdd(ctx.db, {
        subjectId: s.id, kind: "fees", lamportsIn: lamports, swappedLamports: swapped, tokensIn: null, lpLocked: null,
        lockNft: null, signature: null, status: "skipped", note: `swap impact ${quote.priceImpactBps}bps too high`,
      });
      return;
    }
    const buy = await ctx.pool.buy(s.cpmmPoolId!, swapped, slip);
    tokens = buy.tokensOut;
    // Deposit a little under the remainder so the token side is never short after slippage.
    const rest = ((lamports - swapped) * 985n) / 1000n;
    const add = await ctx.pool.addAndLock(s.cpmmPoolId!, rest, slip);
    await repo.recordLiquidityAdd(ctx.db, {
      subjectId: s.id, kind: "fees", lamportsIn: lamports, swappedLamports: swapped, tokensIn: tokens,
      lpLocked: add.lpLocked, lockNft: add.nftMint, signature: add.signature, status: "confirmed",
    });
    // Whatever SOL is left stays in the wallet; credit it back for the next round.
    const leftover = lamports - swapped - rest;
    if (leftover > 0n) await repo.creditLiquidity(ctx.db, s.id, leftover);
    if (ctx.env.BUYBACK_BURN) await burnHeld(ctx, s);
    ctx.log.info({ subject: s.id, lamports: lamports.toString(), lp: add.lpLocked.toString() }, "pool deepened and LP locked");
  } catch (err) {
    // If the swap went through but the deposit didn't, the tokens are burned
    // (a buyback by another name) and only the unspent SOL is refunded.
    const refund = swapped != null && tokens != null ? lamports - swapped : lamports;
    await repo.creditLiquidity(ctx.db, s.id, refund);
    if (tokens != null && ctx.env.BUYBACK_BURN) await burnHeld(ctx, s);
    await repo.recordLiquidityAdd(ctx.db, {
      subjectId: s.id, kind: "fees", lamportsIn: lamports, swappedLamports: swapped, tokensIn: tokens, lpLocked: null,
      lockNft: null, signature: null, status: "failed", note: (err as Error).message.slice(0, 500),
    });
    throw err;
  }
}

/** Price indexer: snapshot every fund pool for charts and the backing floor. */
export async function snapshotPools(ctx: EngineContext): Promise<void> {
  const subjects = (await repo.listSubjects(ctx.db, ["graduated"])).filter((s) => s.cpmmPoolId);
  if (!subjects.length) return;
  const sol = await solUsd(ctx);
  for (const s of subjects) {
    try {
      const st = await ctx.pool.state(s.cpmmPoolId!);
      const burned = await repo.burnedTotal(ctx.db, s.id);
      const tre = await repo.loadTreasuryState(ctx.db, s.id);
      await repo.insertSnapshot(ctx.db, s.id, {
        solReserve: st.solReserve, tokenReserve: st.tokenReserve, priceSol: st.priceSol, solUsd: sol,
        burnedRaw: burned, treasuryUsd: tre.equityUsd,
      });
    } catch (err) {
      ctx.log.warn({ subject: s.id, err }, "snapshot failed");
    }
  }
}
