import type { Hyperliquid, LaunchLab } from "@polystocks/chain";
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
  hl: Hyperliquid;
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
