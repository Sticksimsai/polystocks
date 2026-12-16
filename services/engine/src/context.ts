import type { FundPool, Hyperliquid, LaunchLab } from "@polystocks/chain";
import type { Db, Env, Logger } from "@polystocks/core";
import type { Connection, Keypair } from "@solana/web3.js";

/** Everything the engine's loops share. */
export interface EngineContext {
  env: Env;
  log: Logger;
  db: Db;
  conn: Connection;
  /** Platform authority: claim wallet, buyback wallet. */
  owner: Keypair;
  launchlab: LaunchLab;
  /** Raydium CPMM fund pools: fees, liquidity, buybacks. */
  pool: FundPool;
  hl: Hyperliquid;
  /** Serialises anything that holds tokens in the engine wallet (buy+burn, zap+deposit). */
  walletLock: Mutex;
}

/** Tiny async mutex: run one critical section at a time. */
export class Mutex {
  private tail: Promise<unknown> = Promise.resolve();
  run<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.tail.then(fn, fn);
    this.tail = next.catch(() => undefined);
    return next;
  }
}

/** SOL/USD from Hyperliquid's SOL perp mid. */
export async function solUsd(ctx: EngineContext): Promise<number> {
  return ctx.hl.mid("SOL");
}

export function lamportsToUsd(lamports: bigint, solPrice: number): number {
  return (Number(lamports) / 1e9) * solPrice;
}

export function usdToLamports(usd: number, solPrice: number): bigint {
  if (!(solPrice > 0)) throw new Error("bad SOL price");
  return BigInt(Math.floor((usd / solPrice) * 1e9));
}

/** Price and backing per token in USD, from the latest pool snapshot. */
export async function fundView(ctx: EngineContext, subjectId: string): Promise<{ priceUsd: number; backingUsd: number } | null> {
  const { repo, backingPerToken } = await import("@polystocks/core");
  const s = await repo.getSubject(ctx.db, subjectId);
  const snap = await repo.latestSnapshot(ctx.db, subjectId);
  if (!s?.supplyRaw || !snap) return null;
  const tre = await repo.loadTreasuryState(ctx.db, subjectId);
  return {
    priceUsd: snap.priceSol * snap.solUsd,
    backingUsd: backingPerToken(tre.equityUsd, s.supplyRaw, snap.burnedRaw, s.decimals),
  };
}
