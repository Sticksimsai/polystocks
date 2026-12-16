/**
 * Minimal injected-wallet support (Phantom, Solflare, Backpack) with no
 * adapter libraries. State lives in a tiny store so any component can
 * subscribe with useWallet().
 */
import { useSyncExternalStore } from "react";
import type { VersionedTransaction } from "@solana/web3.js";

interface Provider {
  publicKey?: { toString(): string } | null;
  isConnected?: boolean;
  connect(opts?: { onlyIfTrusted?: boolean }): Promise<{ publicKey: { toString(): string } }>;
  disconnect(): Promise<void>;
  signAndSendTransaction?(tx: VersionedTransaction): Promise<{ signature: string }>;
  signTransaction?(tx: VersionedTransaction): Promise<VersionedTransaction>;
  on?(ev: string, cb: (...a: unknown[]) => void): void;
}

type W = Window & {
  phantom?: { solana?: Provider };
  solflare?: Provider & { isSolflare?: boolean };
  backpack?: Provider;
  solana?: Provider;
};

export interface WalletOption { id: "phantom" | "solflare" | "backpack"; name: string; installed: boolean; url: string }

export function walletOptions(): WalletOption[] {
  const w = window as W;
  return [
    { id: "phantom", name: "Phantom", installed: !!(w.phantom?.solana ?? (w.solana as { isPhantom?: boolean } | undefined)?.isPhantom), url: "https://phantom.app/" },
    { id: "solflare", name: "Solflare", installed: !!w.solflare?.isSolflare, url: "https://solflare.com/" },
    { id: "backpack", name: "Backpack", installed: !!w.backpack, url: "https://backpack.app/" },
  ];
}

function provider(id: WalletOption["id"]): Provider | null {
  const w = window as W;
  if (id === "phantom") return w.phantom?.solana ?? w.solana ?? null;
  if (id === "solflare") return w.solflare ?? null;
  return w.backpack ?? null;
}

interface State { address: string | null; id: WalletOption["id"] | null; connecting: boolean; error: string | null }
let state: State = { address: null, id: null, connecting: false, error: null };
const subs = new Set<() => void>();
const set = (p: Partial<State>) => { state = { ...state, ...p }; subs.forEach((f) => f()); };

export async function connect(id: WalletOption["id"]): Promise<void> {
  const p = provider(id);
  if (!p) { window.open(walletOptions().find((o) => o.id === id)!.url, "_blank", "noopener"); return; }
  set({ connecting: true, error: null });
  try {
    const r = await p.connect();
    set({ address: r.publicKey.toString(), id, connecting: false });
    try { localStorage.setItem("ps-wallet", id); } catch { /* ignore */ }
    p.on?.("disconnect", () => set({ address: null, id: null }));
    p.on?.("accountChanged", (pk) => set({ address: pk ? String(pk) : null }));
  } catch (e) {
    set({ connecting: false, error: (e as Error).message || "Connection cancelled" });
  }
}

export async function disconnect(): Promise<void> {
  if (state.id) await provider(state.id)?.disconnect().catch(() => undefined);
  try { localStorage.removeItem("ps-wallet"); } catch { /* ignore */ }
  set({ address: null, id: null });
}

/** Reconnect silently if the user connected before. */
export async function restore(): Promise<void> {
  let id: WalletOption["id"] | null = null;
  try { id = localStorage.getItem("ps-wallet") as WalletOption["id"] | null; } catch { /* ignore */ }
  if (!id) return;
  const p = provider(id);
  if (!p) return;
  try {
    const r = await p.connect({ onlyIfTrusted: true });
    set({ address: r.publicKey.toString(), id });
  } catch { /* not trusted any more */ }
}

export async function signAndSend(tx: VersionedTransaction, send: (signed: VersionedTransaction) => Promise<string>): Promise<string> {
  if (!state.id) throw new Error("Connect a wallet first");
  const p = provider(state.id);
  if (!p) throw new Error("Wallet not found");
  if (p.signAndSendTransaction) return (await p.signAndSendTransaction(tx)).signature;
  if (p.signTransaction) return send(await p.signTransaction(tx));
  throw new Error("This wallet can't sign transactions");
}

export function useWallet(): State {
  return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => state);
}

export const shortAddr = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
