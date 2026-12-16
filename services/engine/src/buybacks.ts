import { PublicKey, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import { createBurnInstruction, getAssociatedTokenAddressSync } from "@solana/spl-token";
import {
  chunkBuyback,
  dripConfig,
  dripSize,
  floorConfig,
  floorMultiplier,
  impactTooHigh,
  nextDripDelayMs,
  repo,
  type BuybackKind,
  type Subject,
} from "@polystocks/core";
import { fundView, type EngineContext } from "./context.js";

/**
 * Spend `lamports` from a subject's buyback buffer on its token.
 * The buffer is debited first (atomically) and refunded on skip/failure,
 * so two loops can never spend the same SOL.
 */
export async function executeBuy(ctx: EngineContext, subject: Subject, lamports: bigint, kind: BuybackKind): Promise<void> {
  return ctx.walletLock.run(() => executeBuyLocked(ctx, subject, lamports, kind));
}

async function executeBuyLocked(ctx: EngineContext, subject: Subject, lamports: bigint, kind: BuybackKind): Promise<void> {
  const cfg = dripConfig(ctx.env);
  if (ctx.env.KILL_SWITCH) return;
  if (!subject.mint) return;
  if (!(await repo.debitBuffer(ctx.db, subject.id, lamports))) return;

  const refund = async (status: "skipped" | "failed", note: string, impact: number | null = null) => {
    await repo.creditBuffer(ctx.db, subject.id, lamports);
    await repo.recordBuyback(ctx.db, {
      subjectId: subject.id, kind, lamportsIn: lamports, tokensOut: null,
      priceImpactBps: impact, signature: null, status, note,
    });
  };

  try {
    const graduated = subject.status === "graduated" && subject.cpmmPoolId;
    const quote = graduated
      ? await ctx.pool.quoteBuy(subject.cpmmPoolId!, lamports, cfg.slippageBps)
      : await ctx.launchlab.quoteCurveBuy(new PublicKey(subject.launchPoolId!), lamports);

    if (impactTooHigh(quote.priceImpactBps, cfg)) {
      await refund("skipped", `price impact ${quote.priceImpactBps}bps over limit`, quote.priceImpactBps);
      return;
    }

    const signature = graduated
      ? (await ctx.pool.buy(subject.cpmmPoolId!, lamports, cfg.slippageBps)).signature
      : await ctx.launchlab.buyOnCurve(new PublicKey(subject.mint), lamports, cfg.slippageBps);

    await repo.recordBuyback(ctx.db, {
      subjectId: subject.id, kind, lamportsIn: lamports, tokensOut: quote.tokensOut,
      priceImpactBps: quote.priceImpactBps, signature, status: "confirmed",
    });
    ctx.log.info({ subject: subject.id, kind, lamports: lamports.toString(), signature }, "buyback confirmed");
    if (ctx.env.BUYBACK_BURN) await burnHeld(ctx, subject);
  } catch (err) {
    ctx.log.error({ subject: subject.id, kind, err }, "buyback failed");
    await refund("failed", (err as Error).message.slice(0, 500));
  }
}

/** Fire an instant, chunked buyback after a winning trade. */
export async function tradeBuyback(ctx: EngineContext, subject: Subject, lamports: bigint): Promise<void> {
  for (const chunk of chunkBuyback(lamports, dripConfig(ctx.env))) {
    await executeBuy(ctx, subject, chunk, "trade");
  }
}

/**
 * Drip scheduler: every subject gets its own randomised timer (20-70s by
 * default) and buys a randomised slice of its buffer each time it fires.
 */
export class DripScheduler {
  private nextAt = new Map<string, number>();
  private busy = new Set<string>();

  constructor(private readonly ctx: EngineContext) {}

  async tick(): Promise<void> {
    if (this.ctx.env.KILL_SWITCH) return;
    const cfg = dripConfig(this.ctx.env);
    const subjects = await repo.listSubjects(this.ctx.db, ["live", "graduated"]);
    const now = Date.now();
    await Promise.all(
      subjects.map(async (s) => {
        const due = this.nextAt.get(s.id) ?? now + nextDripDelayMs(cfg);
        if (!this.nextAt.has(s.id)) this.nextAt.set(s.id, due);
        if (due > now || this.busy.has(s.id)) return;
        this.busy.add(s.id);
        try {
          const { buybackBufferLamports } = await repo.getBalances(this.ctx.db, s.id);
          let size = dripSize(buybackBufferLamports, cfg);
          // Backing floor: buy harder the further the price is below backing.
          const view = size > 0n ? await fundView(this.ctx, s.id).catch(() => null) : null;
          if (view) {
            const m = floorMultiplier(view.priceUsd, view.backingUsd, floorConfig(this.ctx.env));
            if (m > 1) {
              size = BigInt(Math.floor(Number(size) * m));
              if (size > cfg.maxBuyLamports) size = cfg.maxBuyLamports;
              if (size > buybackBufferLamports) size = buybackBufferLamports;
            }
          }
          if (size > 0n) await executeBuy(this.ctx, s, size, "drip");
        } finally {
          this.nextAt.set(s.id, Date.now() + nextDripDelayMs(cfg));
          this.busy.delete(s.id);
        }
      }),
    );
  }
}

/** Burn every token of this subject held by the engine wallet (buy-and-burn). */
export async function burnHeld(ctx: EngineContext, subject: Subject): Promise<void> {
  try {
    const mint = new PublicKey(subject.mint!);
    const ata = getAssociatedTokenAddressSync(mint, ctx.owner.publicKey);
    const bal = await ctx.conn.getTokenAccountBalance(ata);
    const amount = BigInt(bal.value.amount);
    if (amount === 0n) return;
    const tx = new Transaction().add(createBurnInstruction(ata, mint, ctx.owner.publicKey, amount));
    const sig = await sendAndConfirmTransaction(ctx.conn, tx, [ctx.owner]);
    await repo.audit(ctx.db, "engine", "burn", subject.id, { amount, sig });
  } catch (err) {
    // Unburnt tokens stay in the engine wallet and are burnt next time.
    ctx.log.warn({ subject: subject.id, err }, "burn failed");
  }
}
