import type { RiskConfig, RiskDecision, TradeIntent, TreasuryState } from "./types.js";

/**
 * The risk engine sits between the AI and the keys. Every intent passes
 * through `evaluate`; anything it rejects is never signed.
 *
 * Rules, in order:
 *  1. Closing a position is always allowed (it reduces risk).
 *  2. Halted treasuries open nothing.
 *  3. Daily drawdown breaker trips and halts until next UTC day.
 *  4. Venue must be enabled; market must not be blocked.
 *  5. Confidence floor.
 *  6. Leverage clamped to max.
 *  7. Size clamped to max position size and remaining gross exposure.
 *  8. Open-position count cap.
 *  9. Minimum order size after clamping.
 */
export function evaluate(
  intent: TradeIntent,
  state: TreasuryState,
  cfg: RiskConfig,
  now: Date = new Date(),
): RiskDecision {
  const adjustments: string[] = [];

  if (intent.subjectId !== state.subjectId) {
    return { ok: false, reason: "intent subject does not match treasury" };
  }
  if (!Number.isFinite(intent.notionalUsd) || intent.notionalUsd < 0) {
    return { ok: false, reason: "invalid notional" };
  }

  // 1. Closing reduces risk: always allowed, even when halted.
  if (intent.side === "close") {
    const open = state.openPositions.find(
      (p) => p.venue === intent.venue && p.market === intent.market,
    );
    if (!open) return { ok: false, reason: "no open position to close" };
    return { ok: true, intent, adjustments };
  }

  // 2. Halt.
  if (state.haltedUntil && state.haltedUntil > now) {
    return { ok: false, reason: `trading halted until ${state.haltedUntil.toISOString()}` };
  }

  // 3. Drawdown breaker.
  if (state.startOfDayEquityUsd > 0) {
    const drawdown =
      (state.startOfDayEquityUsd - state.equityUsd) / state.startOfDayEquityUsd;
    if (drawdown * 10_000 >= cfg.dailyDrawdownBps) {
      return {
        ok: false,
        reason: `daily drawdown ${(drawdown * 100).toFixed(2)}% hit breaker`,
        haltUntil: nextUtcMidnight(now),
      };
    }
  }
  if (state.equityUsd <= 0) return { ok: false, reason: "treasury has no equity" };

  // 4. Venue + market.
  if (!cfg.enabledVenues.includes(intent.venue)) {
    return { ok: false, reason: `venue ${intent.venue} is disabled` };
  }
  const market = intent.market.toLowerCase();
  if (cfg.blockedMarkets.some((m) => m.toLowerCase() === market)) {
    return { ok: false, reason: `market ${intent.market} is blocked` };
  }
  const perpSide = intent.side === "long" || intent.side === "short";
  if (intent.venue === "hyperliquid" && !perpSide) {
    return { ok: false, reason: "hyperliquid intents must be long/short/close" };
  }
  if (intent.venue === "polymarket" && perpSide) {
    return { ok: false, reason: "polymarket intents must be buy_yes/buy_no/close" };
  }

  // 5. Confidence.
  if (!(intent.confidence >= cfg.minConfidence)) {
    return { ok: false, reason: `confidence ${intent.confidence} below ${cfg.minConfidence}` };
  }

  let leverage = intent.venue === "hyperliquid" ? Math.max(1, Math.floor(intent.leverage)) : 1;
  // 6. Leverage.
  if (leverage > cfg.maxLeverage) {
    adjustments.push(`leverage ${leverage}x clamped to ${cfg.maxLeverage}x`);
    leverage = cfg.maxLeverage;
  }

  // 7. Size.
  let notional = intent.notionalUsd;
  const maxPosition = (state.equityUsd * cfg.maxPositionBps) / 10_000;
  if (notional > maxPosition) {
    adjustments.push(`size $${notional.toFixed(2)} clamped to max position $${maxPosition.toFixed(2)}`);
    notional = maxPosition;
  }
  const gross = state.openPositions.reduce((s, p) => s + p.notionalUsd, 0);
  const maxGross = (state.equityUsd * cfg.maxGrossExposureBps) / 10_000;
  const room = Math.max(0, maxGross - gross);
  if (notional > room) {
    adjustments.push(`size $${notional.toFixed(2)} clamped to remaining exposure $${room.toFixed(2)}`);
    notional = room;
  }

  // 8. Position count (adding to an existing market doesn't count as new).
  const existing = state.openPositions.some(
    (p) => p.venue === intent.venue && p.market === intent.market,
  );
  if (!existing && state.openPositions.length >= cfg.maxOpenPositions) {
    return { ok: false, reason: `max open positions (${cfg.maxOpenPositions}) reached` };
  }

  // 9. Minimum size.
  if (notional < cfg.minOrderUsd) {
    return { ok: false, reason: `order $${notional.toFixed(2)} below minimum $${cfg.minOrderUsd}` };
  }

  return {
    ok: true,
    intent: { ...intent, notionalUsd: round2(notional), leverage },
    adjustments,
  };
}

export function nextUtcMidnight(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
}

function round2(n: number): number {
  return Math.floor(n * 100) / 100;
}
