import {
  Connection,
  Keypair,
  PublicKey,
  type Transaction,
  type VersionedTransaction,
} from "@solana/web3.js";
import bs58 from "bs58";

export function connection(rpcUrl: string): Connection {
  return new Connection(rpcUrl, { commitment: "confirmed" });
}

/**
 * Load a signer from a base58 secret key.
 *
 * Production note: this keeps the key in the process environment. Move it to
 * an MPC / KMS signer (e.g. Turnkey) before treasuries hold meaningful size;
 * everything downstream takes a Keypair-compatible signer so the swap is local.
 */
export function keypairFromSecret(secret: string): Keypair {
  const trimmed = secret.trim();
  if (trimmed.startsWith("[")) {
    return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(trimmed) as number[]));
  }
  return Keypair.fromSecretKey(bs58.decode(trimmed));
}

export function pk(value: string): PublicKey {
  return new PublicKey(value);
}

let tipAccounts: { at: number; list: PublicKey[] } | undefined;

/**
 * Jito tip accounts, fetched from the block engine itself (never hard-coded,
 * so a stale list can't send tips to the wrong address). Cached for an hour.
 */
export async function randomTipAccount(blockEngineUrl: string, rng: () => number = Math.random): Promise<PublicKey> {
  if (!tipAccounts || Date.now() - tipAccounts.at > 3_600_000) {
    const res = await fetch(`${blockEngineUrl.replace(/\/$/, "")}/api/v1/bundles`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getTipAccounts", params: [] }),
    });
    const body = (await res.json()) as { result?: string[] };
    if (!res.ok || !body.result?.length) throw new Error("could not fetch jito tip accounts");
    tipAccounts = { at: Date.now(), list: body.result.map((a) => new PublicKey(a)) };
  }
  return tipAccounts.list[Math.floor(rng() * tipAccounts.list.length)]!;
}

/**
 * Send a signed transaction privately through Jito's block engine so it is
 * never visible in the public mempool (no sandwiching). The tx must already
 * include a tip transfer to a Jito tip account.
 */
export async function sendViaJito(
  blockEngineUrl: string,
  tx: Transaction | VersionedTransaction,
): Promise<string> {
  const raw = tx.serialize();
  const res = await fetch(`${blockEngineUrl.replace(/\/$/, "")}/api/v1/transactions?bundleOnly=true`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "sendTransaction",
      params: [Buffer.from(raw).toString("base64"), { encoding: "base64" }],
    }),
  });
  const body = (await res.json()) as { result?: string; error?: { message: string } };
  if (!res.ok || body.error || !body.result) {
    throw new Error(`jito send failed: ${body.error?.message ?? res.status}`);
  }
  return body.result;
}

/** Wait for confirmation, returning false on timeout or on-chain error. */
export async function confirm(conn: Connection, signature: string, timeoutMs = 60_000): Promise<boolean> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const { value } = await conn.getSignatureStatuses([signature]);
    const s = value[0];
    if (s?.err) return false;
    if (s?.confirmationStatus === "confirmed" || s?.confirmationStatus === "finalized") return true;
    await new Promise((r) => setTimeout(r, 1500));
  }
  return false;
}
