import {
  evaluate,
  profitLock,
  routeProfit,
  repo,
  riskConfig,
  usdToMicros,
  type Subject,
  type TradeIntent,
} from "@polystocks/core";
import { tradeBuyback } from "./buybacks.js";
import { fundView, solUsd, usdToLamports, type EngineContext } from "./context.js";

/**
 * Pull AI intents off the queue one at a time, run them through the risk
 * engine, execute what passes, and turn realised profit into buybacks.
 * The AI never touches this code path or the keys it uses.
 */
export async function executeNext(ctx: EngineContext): Promise<boolean> {
  const claimed = await repo.claimNextIntent(ctx.db);
  if (!claimed) return false;
  const { id, intent } = claimed;

  if (ctx.env.KILL_SWITCH) {
    await repo.finishIntent(ctx.db, id, "rejected", { reason: "kill switch" });
    return true;
  }

  const subject = await repo.getSubject(ctx.db, intent.subjectId);
  if (!subject || subject.status === "paused" || subject.status === "draft") {
    await repo.finishIntent(ctx.db, id, "rejected", { reason: "subject not tradable" });
    return true;
  }

  const state = await repo.loadTreasuryState(ctx.db, subject.id);
  const cfg = riskConfig(ctx.env);
  // Never let the AI trade anything named after its own token.
  cfg.blockedMarkets = [...cfg.blockedMarkets, subject.ticker];
  const decision = evaluate(intent, state, cfg);
  await repo.audit(ctx.db, "risk", "decision", subject.id, { intentId: id, intent, decision });

  if (!decision.ok) {
    if (decision.haltUntil) {
      await repo.haltTreasury(ctx.db, subject.id, decision.haltUntil, decision.reason);
      ctx.log.warn({ subject: subject.id, reason: decision.reason }, "drawdown breaker tripped");
    }
    await repo.finishIntent(ctx.db, id, "rejected", decision);
    return true;
  }

  try {
    const result = await execute(ctx, subject, decision.intent, id);
    await repo.finishIntent(ctx.db, id, "executed", { ...decision, result });
    if (result.realisedPnlUsd && result.realisedPnlUsd > 0) {
      await lockProfit(ctx, subject, result.realisedPnlUsd);
    }
  } catch (err) {
    ctx.log.error({ subject: subject.id, intent: decision.intent, err }, "execution failed");
    await repo.finishIntent(ctx.db, id, "failed", decision, (err as Error).message.slice(0, 500));
  }
  return true;
}

interface ExecResult {
  fillPrice: number;
  size: number;
  realisedPnlUsd: number | null;
  venueRef: string | null;
}

async function execute(ctx: EngineContext, s: Subject, intent: TradeIntent, intentId: string): Promise<ExecResult> {
  if (intent.venue !== "hyperliquid") {
    throw new Error(`venue ${intent.venue} has no executor yet`);
  }
  const live = ctx.env.TRADING_MODE === "live";
  let res: ExecResult;

  if (intent.side === "close") {
    const pos = (await repo.listPositions(ctx.db, s.id)).find(
      (p) => p.venue === intent.venue && p.market === intent.market,
    );
    if (live) {
      const fill = await ctx.hl.close({ account: requireSub(s), coin: intent.market });
      res = { fillPrice: fill.avgPx, size: fill.size, realisedPnlUsd: fill.realisedPnlUsd, venueRef: String(fill.oid) };
    } else {
      const px = await ctx.hl.mid(intent.market);
      const dir = pos?.side === "short" ? -1 : 1;
      const pnl = pos?.entryPrice && pos.size ? (px - pos.entryPrice) * pos.size * dir : 0;
      res = { fillPrice: px, size: pos?.size ?? 0, realisedPnlUsd: pnl, venueRef: null };
    }
    await repo.deletePosition(ctx.db, s.id, intent.venue, intent.market);
  } else {
    const isLong = intent.side === "long";
    if (live) {
      const fill = await ctx.hl.open({
        account: requireSub(s), coin: intent.market, isLong,
        notionalUsd: intent.notionalUsd, leverage: intent.leverage,
      });
      res = { fillPrice: fill.avgPx, size: fill.size, realisedPnlUsd: null, venueRef: String(fill.oid) };
    } else {
      const px = await ctx.hl.mid(intent.market);
      res = { fillPrice: px, size: intent.notionalUsd / px, realisedPnlUsd: null, venueRef: null };
    }
    const existing = (await repo.listPositions(ctx.db, s.id)).find(
      (p) => p.venue === intent.venue && p.market === intent.market,
    );
    const sameSide = existing && existing.side === intent.side;
    const size = (sameSide ? existing.size ?? 0 : 0) + res.size;
    const notional = (sameSide ? existing.notionalUsd : 0) + intent.notionalUsd;
    const entry = sameSide && existing.entryPrice && existing.size
      ? (existing.entryPrice * existing.size + res.fillPrice * res.size) / size
      : res.fillPrice;
    await repo.upsertPosition(ctx.db, s.id, {
      venue: intent.venue, market: intent.market, side: intent.side,
      notionalUsd: notional, entryPrice: entry, size,
    });
  }

  await repo.recordTrade(ctx.db, {
    intentId, subjectId: s.id, venue: intent.venue, market: intent.market, side: intent.side,
    notionalUsd: intent.notionalUsd, leverage: intent.leverage, fillPrice: res.fillPrice,
    realisedPnlUsd: res.realisedPnlUsd, mode: live ? "live" : "paper", venueRef: res.venueRef,
    reason: intent.reason, sources: intent.sources,
  });
  ctx.log.info({ subject: s.id, market: intent.market, side: intent.side, usd: intent.notionalUsd, mode: live ? "live" : "paper" }, "trade executed");
  return res;
}

/**
 * Lock part of a realised profit into buybacks immediately. The SOL is
 * fronted from the subject's Solana float; the rebalancer later pulls the
 * same USD back from Hyperliquid to refill the float.
 */
async function lockProfit(ctx: EngineContext, s: Subject, pnlUsd: number): Promise<void> {
  const lockedUsd = Number(profitLock(usdToMicros(pnlUsd), ctx.env.PROFIT_LOCK_BPS)) / 1e6;
  if (lockedUsd <= 0) return;
  const lamports = usdToLamports(lockedUsd, await solUsd(ctx));
  // Below the backing floor every lamport buys back; above it, part deepens the pool.
  const view = s.cpmmPoolId ? await fundView(ctx, s.id).catch(() => null) : null;
  const route = routeProfit(lamports, view?.priceUsd ?? 0, view?.backingUsd ?? 0, s.cpmmPoolId ? ctx.env.PROFIT_LIQUIDITY_BPS : 0);
  const usdPer = lockedUsd / Number(lamports);
  const toLiq = route.liquidity > 0n
    ? await repo.frontProfitLock(ctx.db, s.id, route.liquidity, usdPer * Number(route.liquidity), "liquidity")
    : 0n;
  const moved = await repo.frontProfitLock(ctx.db, s.id, route.buyback, usdPer * Number(route.buyback));
  await repo.audit(ctx.db, "engine", "profit_lock", s.id, { pnlUsd, lockedUsd, lamports, moved, toLiquidity: toLiq, view });
  if (moved > 0n) await tradeBuyback(ctx, s, moved);
}

function requireSub(s: Subject): string {
  if (!s.hlSubaccount) throw new Error(`subject ${s.id} has no Hyperliquid sub-account`);
  return s.hlSubaccount;
}
