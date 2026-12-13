import { repo } from "@polystocks/core";
import { lamportsToUsd, solUsd, type EngineContext } from "./context.js";

/**
 * Mark every treasury to market. Equity = venue account value + SOL held for
 * the subject on Solana (float, buffer, waiting-to-bridge). The risk engine's
 * drawdown breaker reads this.
 */
export async function markEquity(ctx: EngineContext): Promise<void> {
  const subjects = await repo.listSubjects(ctx.db, ["live", "graduated", "paused"]);
  if (!subjects.length) return;
  const sol = await solUsd(ctx);
  const live = ctx.env.TRADING_MODE === "live";

  for (const s of subjects) {
    try {
      const b = await repo.getBalances(ctx.db, s.id);
      const onSolanaUsd = lamportsToUsd(b.floatLamports + b.buybackBufferLamports + b.pendingToVenueLamports, sol);

      let venueUsd: number;
      if (live) {
        venueUsd = s.hlSubaccount ? await ctx.hl.equityUsd(s.hlSubaccount) : 0;
        await reconcile(ctx, s.id, s.hlSubaccount);
      } else {
        venueUsd = await paperEquity(ctx, s.id);
      }
      // Profit locks already fronted are owed back from the venue: don't count twice.
      const equity = Math.max(0, venueUsd - b.owedFromVenueUsd) + onSolanaUsd;
      await repo.setEquity(ctx.db, s.id, Math.round(equity * 100) / 100);
    } catch (err) {
      ctx.log.error({ subject: s.id, err }, "equity mark failed");
    }
  }
}

/** Paper equity: starting capital + realised paper PnL + unrealised on open paper positions. */
async function paperEquity(ctx: EngineContext, subjectId: string): Promise<number> {
  const r = await ctx.db.query(
    "SELECT COALESCE(SUM(realised_pnl_usd),0) AS pnl FROM trades WHERE subject_id = $1 AND mode = 'paper'",
    [subjectId],
  );
  let equity = ctx.env.PAPER_START_USD + Number(r.rows[0]?.pnl ?? 0);
  for (const p of await repo.listPositions(ctx.db, subjectId)) {
    if (!p.entryPrice || !p.size) continue;
    const px = await ctx.hl.mid(p.market);
    const dir = p.side === "short" ? -1 : 1;
    equity += (px - p.entryPrice) * p.size * dir;
  }
  return equity;
}

/**
 * Venue is the source of truth for open positions: drop DB positions the
 * venue no longer has (e.g. liquidated) and log anything unexpected.
 */
async function reconcile(ctx: EngineContext, subjectId: string, sub: string | null): Promise<void> {
  if (!sub) return;
  const venue = await ctx.hl.positions(sub);
  const open = new Set(venue.filter((p) => p.size !== 0).map((p) => p.coin));
  for (const p of await repo.listPositions(ctx.db, subjectId)) {
    if (p.venue === "hyperliquid" && !open.has(p.market)) {
      await repo.deletePosition(ctx.db, subjectId, "hyperliquid", p.market);
      await repo.audit(ctx.db, "engine", "position_gone", subjectId, { market: p.market });
      ctx.log.warn({ subject: subjectId, market: p.market }, "position closed on venue (liquidated or manual)");
    }
  }
}
