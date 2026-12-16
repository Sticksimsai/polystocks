import { z } from "zod";
import type { DripConfig } from "./buyback.js";
import type { FloorConfig, FundSplitBps } from "./fund.js";
import type { RiskConfig, Venue } from "./types.js";

const bool = z
  .enum(["true", "false", "1", "0"])
  .transform((v) => v === "true" || v === "1");
const int = (def: number) => z.coerce.number().int().default(def);
const bps = (def: number) => z.coerce.number().int().min(0).max(10_000).default(def);
const csv = (def: string) =>
  z
    .string()
    .default(def)
    .transform((s) => s.split(",").map((x) => x.trim()).filter(Boolean));

/**
 * Every setting the platform reads from the environment, validated once at
 * start-up. A service that is missing something it needs refuses to boot.
 */
const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  LOG_LEVEL: z.enum(["trace", "debug", "info", "warn", "error"]).default("info"),
  DATABASE_URL: z.string().url(),

  /** live = real orders; paper = simulated fills against live prices. */
  TRADING_MODE: z.enum(["live", "paper"]).default("paper"),
  /** Global kill switch: when true nothing is signed, anywhere. */
  KILL_SWITCH: bool.default("false"),

  // ---- Solana / Raydium LaunchLab ----
  SOLANA_CLUSTER: z.enum(["mainnet", "devnet"]).default("devnet"),
  SOLANA_RPC_URL: z.string().url().default("https://api.devnet.solana.com"),
  /** Base58 secret of the platform authority (fee claims, buybacks). */
  PLATFORM_SECRET_KEY: z.string().optional(),
  /** LaunchLab platform config account owned by this platform. */
  LAUNCHLAB_PLATFORM_ID: z.string().optional(),
  /** Wallet that receives the platform's 20%. */
  PLATFORM_REVENUE_WALLET: z.string().optional(),
  JITO_BLOCK_ENGINE_URL: z.string().url().default("https://mainnet.block-engine.jito.wtf"),
  JITO_TIP_LAMPORTS: z.coerce.bigint().default(10_000n),
  USE_JITO: bool.default("true"),

  // ---- Fund pool (Raydium CPMM) ----
  /** CPMM AmmConfig index. 24 = 0.25% trade fee + 1.75% creator fee (2% total per trade). */
  CPMM_CONFIG_INDEX: int(24),
  /** Our 1.75% creator fee, split three ways. Must add up to 10000. */
  FEE_TREASURY_BPS: bps(6000),
  FEE_LIQUIDITY_BPS: bps(2000),
  FEE_PLATFORM_BPS: bps(2000),
  /** Above the backing floor, this share of each locked profit deepens the pool instead of buying back. */
  PROFIT_LIQUIDITY_BPS: bps(5000),
  /** Buyback multiplier when price is far below backing, and the discount where it maxes out. */
  FLOOR_MAX_MULTIPLIER: z.coerce.number().min(1).max(10).default(3),
  FLOOR_FULL_DISCOUNT_BPS: bps(2000),
  /** Add liquidity once the liquidity buffer holds at least this much. */
  LIQUIDITY_MIN_LAMPORTS: z.coerce.bigint().default(50_000_000n),
  LIQUIDITY_INTERVAL_SEC: int(300),
  /** Pool price snapshots for charts and the backing floor. */
  SNAPSHOT_INTERVAL_SEC: int(30),
  /** Harvest LP fees from the locked liquidity. */
  LP_HARVEST_INTERVAL_SEC: int(3600),

  // ---- Fee split (legacy LaunchLab path) ----
  /** Share of every fee that goes to the subject's AI treasury (8000 = 80%). */
  AI_TREASURY_BPS: bps(8000),
  /** Part of the AI share kept on Solana as float to front instant buybacks (2500 = 25%). */
  SOLANA_FLOAT_BPS: bps(2500),
  /** Share of each realised AI profit locked straight into buybacks. */
  PROFIT_LOCK_BPS: bps(4000),
  /** How often fees are claimed and split. */
  FEE_CLAIM_INTERVAL_SEC: int(60),

  // ---- Buybacks ----
  DRIP_MIN_INTERVAL_SEC: int(20),
  DRIP_MAX_INTERVAL_SEC: int(70),
  DRIP_BPS: bps(200),
  DRIP_SIZE_JITTER: z.coerce.number().min(0).max(0.9).default(0.3),
  BUY_MIN_LAMPORTS: z.coerce.bigint().default(5_000_000n),
  BUY_MAX_LAMPORTS: z.coerce.bigint().default(2_000_000_000n),
  BUY_MAX_PRICE_IMPACT_BPS: int(150),
  BUY_SLIPPAGE_BPS: int(100),
  /** Burn bought-back tokens (true) or hold them in the engine wallet (false). */
  BUYBACK_BURN: bool.default("true"),

  // ---- AI treasury risk ----
  RISK_MAX_POSITION_BPS: bps(1000),
  RISK_MAX_LEVERAGE: int(5),
  RISK_DAILY_DRAWDOWN_BPS: bps(1500),
  RISK_MAX_OPEN_POSITIONS: int(6),
  RISK_MAX_GROSS_EXPOSURE_BPS: z.coerce.number().int().min(0).default(30_000),
  RISK_MIN_ORDER_USD: z.coerce.number().default(10),
  RISK_MIN_CONFIDENCE: z.coerce.number().min(0).max(1).default(0.55),
  ENABLED_VENUES: csv("hyperliquid"),
  BLOCKED_MARKETS: csv(""),

  // ---- Venues ----
  /** Hyperliquid API wallet (agent key) — can trade, cannot withdraw. */
  HL_AGENT_PRIVATE_KEY: z.string().optional(),
  /** Master Hyperliquid account the agent key trades for. */
  HL_ACCOUNT_ADDRESS: z.string().optional(),
  HL_TESTNET: bool.default("false"),
  /** Master Hyperliquid key: sub-accounts + transfers. Rebalancer/scripts only — never the engine or agent. */
  HL_MASTER_PRIVATE_KEY: z.string().optional(),

  // ---- Rebalancer (Solana <-> Hyperliquid via Unit bridge) ----
  REBALANCER_ENABLED: bool.default("false"),
  /** Solana address from Unit that credits SOL to the HL master account. Verify before pinning. */
  UNIT_SOL_DEPOSIT_ADDRESS: z.string().optional(),
  /** HL address from Unit that releases SOL to the platform Solana wallet. Verify before pinning. */
  UNIT_SOL_WITHDRAW_ADDRESS: z.string().optional(),
  /** HL spot pair and token for Unit SOL, e.g. "USOL/USDC" and "USOL:0x…". */
  HL_SOL_SPOT_PAIR: z.string().default("USOL/USDC"),
  HL_SOL_SPOT_COIN: z.string().default("USOL"),
  HL_SOL_SPOT_TOKEN: z.string().optional(),
  REBALANCE_MIN_LAMPORTS: z.coerce.bigint().default(500_000_000n),
  REBALANCE_MIN_USD: z.coerce.number().default(25),
  /** Starting equity for each subject in paper mode. */
  PAPER_START_USD: z.coerce.number().default(1000),
  POLYMARKET_PRIVATE_KEY: z.string().optional(),
  POLYMARKET_FUNDER_ADDRESS: z.string().optional(),

  // ---- AI agent ----
  ANTHROPIC_API_KEY: z.string().optional(),
  AGENT_MODEL: z.string().default("claude-sonnet-5-5"),
  AGENT_INTERVAL_SEC: int(90),

  // ---- API ----
  PORT: int(10000),
  CORS_ORIGINS: csv("*"),
  ADMIN_TOKEN: z.string().min(24).optional(),
});

export type Env = z.infer<typeof schema>;

let cached: Env | undefined;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  if (cached && source === process.env) return cached;
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  ${i.path.join(".")}: ${i.message}`).join("\n");
    throw new Error(`Invalid environment:\n${issues}`);
  }
  const d = parsed.data;
  if (d.FEE_TREASURY_BPS + d.FEE_LIQUIDITY_BPS + d.FEE_PLATFORM_BPS !== 10_000) {
    throw new Error("Invalid environment:\n  FEE_TREASURY_BPS + FEE_LIQUIDITY_BPS + FEE_PLATFORM_BPS must equal 10000");
  }
  if (source === process.env) cached = parsed.data;
  return parsed.data;
}

/** Throw if any of `keys` is unset — used by services that need secrets. */
export function requireEnv<K extends keyof Env>(env: Env, ...keys: K[]): { [P in K]-?: NonNullable<Env[P]> } {
  const missing = keys.filter((k) => env[k] === undefined || env[k] === "");
  if (missing.length) throw new Error(`Missing required env: ${missing.join(", ")}`);
  return env as unknown as { [P in K]-?: NonNullable<Env[P]> };
}

export function riskConfig(env: Env): RiskConfig {
  return {
    maxPositionBps: env.RISK_MAX_POSITION_BPS,
    maxLeverage: env.RISK_MAX_LEVERAGE,
    dailyDrawdownBps: env.RISK_DAILY_DRAWDOWN_BPS,
    maxOpenPositions: env.RISK_MAX_OPEN_POSITIONS,
    maxGrossExposureBps: env.RISK_MAX_GROSS_EXPOSURE_BPS,
    minOrderUsd: env.RISK_MIN_ORDER_USD,
    minConfidence: env.RISK_MIN_CONFIDENCE,
    enabledVenues: env.ENABLED_VENUES.filter((v): v is Venue => v === "hyperliquid" || v === "polymarket"),
    blockedMarkets: env.BLOCKED_MARKETS,
  };
}

export function fundSplit(env: Env): FundSplitBps {
  return { treasury: env.FEE_TREASURY_BPS, liquidity: env.FEE_LIQUIDITY_BPS, platform: env.FEE_PLATFORM_BPS };
}

export function floorConfig(env: Env): FloorConfig {
  return { maxMultiplier: env.FLOOR_MAX_MULTIPLIER, fullDiscountBps: env.FLOOR_FULL_DISCOUNT_BPS };
}

export function dripConfig(env: Env): DripConfig {
  return {
    minIntervalSec: env.DRIP_MIN_INTERVAL_SEC,
    maxIntervalSec: env.DRIP_MAX_INTERVAL_SEC,
    dripBps: env.DRIP_BPS,
    sizeJitter: env.DRIP_SIZE_JITTER,
    minBuyLamports: env.BUY_MIN_LAMPORTS,
    maxBuyLamports: env.BUY_MAX_LAMPORTS,
    maxPriceImpactBps: env.BUY_MAX_PRICE_IMPACT_BPS,
    slippageBps: env.BUY_SLIPPAGE_BPS,
  };
}
