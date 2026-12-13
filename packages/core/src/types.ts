/** Venues the AI treasury may trade on. */
export type Venue = "hyperliquid" | "polymarket";

/**
 * Directional actions. Perps use long/short/close.
 * Prediction markets use buy_yes/buy_no/close.
 */
export type TradeSide = "long" | "short" | "buy_yes" | "buy_no" | "close";

/** What the AI proposes. It never executes this itself. */
export interface TradeIntent {
  subjectId: string;
  venue: Venue;
  /** Hyperliquid coin (e.g. "TSLA" on a HIP-3 dex as "xyz:TSLA") or Polymarket token id. */
  market: string;
  side: TradeSide;
  /** Requested notional in USD (margin x leverage for perps, spend for prediction markets). */
  notionalUsd: number;
  /** Leverage for perps; ignored for prediction markets. */
  leverage: number;
  /** 0..1 self-reported confidence. */
  confidence: number;
  /** Plain-language reasoning, published to the public trade feed. */
  reason: string;
  /** Headlines / signals the decision was based on. */
  sources: string[];
}

export interface OpenPosition {
  venue: Venue;
  market: string;
  side: TradeSide;
  notionalUsd: number;
}

/** Snapshot of one subject's AI treasury, used by the risk engine. */
export interface TreasuryState {
  subjectId: string;
  /** Current equity in USD across all venues + buffers. */
  equityUsd: number;
  /** Equity at the start of the current UTC day. */
  startOfDayEquityUsd: number;
  openPositions: OpenPosition[];
  /** Set when the drawdown breaker has tripped. */
  haltedUntil: Date | null;
}

export interface RiskConfig {
  /** Max notional of a single new position, in bps of equity (1000 = 10%). */
  maxPositionBps: number;
  /** Max leverage on perps. */
  maxLeverage: number;
  /** Daily drawdown that halts trading, in bps (1500 = 15%). */
  dailyDrawdownBps: number;
  /** Max simultaneous open positions. */
  maxOpenPositions: number;
  /** Max total gross notional, in bps of equity (e.g. 30000 = 3x). */
  maxGrossExposureBps: number;
  /** Orders smaller than this are dropped. */
  minOrderUsd: number;
  /** Minimum confidence for a new position. */
  minConfidence: number;
  /** Venues currently enabled. */
  enabledVenues: Venue[];
  /** Markets the AI may never trade (e.g. anything tracking its own token). */
  blockedMarkets: string[];
}

export type RiskDecision =
  | { ok: true; intent: TradeIntent; adjustments: string[] }
  | { ok: false; reason: string; haltUntil?: Date };

export type BuybackKind = "trade" | "drip";
