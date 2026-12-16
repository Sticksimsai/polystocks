/**
 * Buy / sell the fund token from the browser. Jupiter first (best routing,
 * works in every wallet); Raydium's trade API as a fallback while a brand
 * new pool is still being indexed by Jupiter.
 */
import { Connection, PublicKey, VersionedTransaction } from "@solana/web3.js";
import { signAndSend } from "./wallet";

export const SOL_MINT = "So11111111111111111111111111111111111111112";
export const RPC_URL = (import.meta.env.VITE_SOLANA_RPC as string | undefined) || "https://api.mainnet-beta.solana.com";
const JUP_KEY = import.meta.env.VITE_JUP_API_KEY as string | undefined;
const JUP = JUP_KEY ? "https://api.jup.ag/swap/v1" : "https://lite-api.jup.ag/swap/v1";
const RAY = "https://transaction-v1.raydium.io";

let conn: Connection | null = null;
export const rpc = () => (conn ??= new Connection(RPC_URL, "confirmed"));

export interface Quote {
  source: "jupiter" | "raydium";
  inAmount: bigint;
  outAmount: bigint;
  minOut: bigint;
  priceImpactPct: number;
  raw: unknown;
}

const jupHeaders = (): Record<string, string> => (JUP_KEY ? { "x-api-key": JUP_KEY } : {});

export async function quote(inputMint: string, outputMint: string, amount: bigint, slippageBps: number): Promise<Quote> {
  try {
    const u = `${JUP}/quote?inputMint=${inputMint}&outputMint=${outputMint}&amount=${amount}&slippageBps=${slippageBps}`;
    const r = await fetch(u, { headers: jupHeaders() });
    if (!r.ok) throw new Error(`jupiter ${r.status}`);
    const q = await r.json();
    if (!q.outAmount) throw new Error(q.error ?? "no route");
    return { source: "jupiter", inAmount: BigInt(q.inAmount), outAmount: BigInt(q.outAmount), minOut: BigInt(q.otherAmountThreshold), priceImpactPct: Number(q.priceImpactPct) * 100, raw: q };
  } catch {
    const u = `${RAY}/compute/swap-base-in?inputMint=${inputMint}&outputMint=${outputMint}&amount=${amount}&slippageBps=${slippageBps}&txVersion=V0`;
    const r = await fetch(u);
    const j = await r.json();
    if (!j.success) throw new Error(j.msg ?? "No route for this trade yet");
    const d = j.data;
    return { source: "raydium", inAmount: BigInt(d.inputAmount), outAmount: BigInt(d.outputAmount), minOut: BigInt(d.otherAmountThreshold), priceImpactPct: Number(d.priceImpactPct), raw: j };
  }
}

/** Build, sign (in the wallet) and send a swap. Returns the signature. */
export async function execute(q: Quote, user: string): Promise<string> {
  let b64: string;
  if (q.source === "jupiter") {
    const r = await fetch(`${JUP}/swap`, {
      method: "POST",
      headers: { "content-type": "application/json", ...jupHeaders() },
      body: JSON.stringify({ quoteResponse: q.raw, userPublicKey: user, wrapAndUnwrapSol: true, dynamicComputeUnitLimit: true, prioritizationFeeLamports: "auto" }),
    });
    const j = await r.json();
    if (!j.swapTransaction) throw new Error(j.error ?? "Couldn't build the swap");
    b64 = j.swapTransaction;
  } else {
    const raw = q.raw as { data: { inputMint: string; outputMint: string } };
    const r = await fetch(`${RAY}/transaction/swap-base-in`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        computeUnitPriceMicroLamports: "100000", swapResponse: q.raw, txVersion: "V0", wallet: user,
        wrapSol: raw.data.inputMint === SOL_MINT, unwrapSol: raw.data.outputMint === SOL_MINT,
      }),
    });
    const j = await r.json();
    if (!j.success || !j.data?.[0]?.transaction) throw new Error(j.msg ?? "Couldn't build the swap");
    b64 = j.data[0].transaction;
  }
  const tx = VersionedTransaction.deserialize(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
  const sig = await signAndSend(tx, async (signed) => rpc().sendRawTransaction(signed.serialize(), { maxRetries: 3 }));
  await rpc().confirmTransaction(sig, "confirmed");
  return sig;
}

export async function balances(owner: string, mint: string | null): Promise<{ sol: number; token: number }> {
  const c = rpc();
  const pk = new PublicKey(owner);
  const sol = (await c.getBalance(pk)) / 1e9;
  let token = 0;
  if (mint) {
    const r = await c.getParsedTokenAccountsByOwner(pk, { mint: new PublicKey(mint) });
    token = r.value.reduce((a, x) => a + Number(x.account.data.parsed.info.tokenAmount.uiAmount ?? 0), 0);
  }
  return { sol, token };
}
