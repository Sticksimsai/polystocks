import type pg from "pg";
import type { Db } from "./pool.js";
import { withTx } from "./pool.js";
import type { BuybackKind, OpenPosition, TradeIntent, TreasuryState, Venue } from "../types.js";

type Q = Db | pg.PoolClient;

export interface Subject {
  id: string;
  displayName: string;
  ticker: string;
  mint: string | null;
  launchPoolId: string | null;
  cpmmPoolId: string | null;
  hlSubaccount: string | null;
  status: "draft" | "live" | "graduated" | "paused";
  watchlist: Watchlist;
}

/** What the AI watches for a subject. */
export interface Watchlist {
  /** Search phrases for news, e.g. ["Elon Musk", "Tesla", "SpaceX"]. */
  keywords?: string[];
  /** Hyperliquid markets the AI may trade for this subject, e.g. ["TSLA", "xyz:TSLA", "DOGE"]. */
  perps?: string[];
  /** Polymarket event slugs to follow. */
  polymarketSlugs?: string[];
}

function toSubject(r: Record<string, unknown>): Subject {
  return {
    id: r.id as string,
    displayName: r.display_name as string,
    ticker: r.ticker as string,
    mint: (r.mint as string) ?? null,
    launchPoolId: (r.launch_pool_id as string) ?? null,
    cpmmPoolId: (r.cpmm_pool_id as string) ?? null,
    hlSubaccount: (r.hl_subaccount as string) ?? null,
    status: r.status as Subject["status"],
    watchlist: (r.watchlist as Watchlist) ?? {},
  };
}

// ---------------- subjects ----------------

export async function listSubjects(q: Q, statuses?: Subject["status"][]): Promise<Subject[]> {
  const res = statuses
    ? await q.query("SELECT * FROM subjects WHERE status = ANY($1) ORDER BY created_at", [statuses])
    : await q.query("SELECT * FROM subjects ORDER BY created_at");
  return res.rows.map(toSubject);
}

export async function getSubject(q: Q, id: string): Promise<Subject | null> {
  const res = await q.query("SELECT * FROM subjects WHERE id = $1", [id]);
  return res.rows[0] ? toSubject(res.rows[0]) : null;
}

export async function upsertSubject(
  q: Q,
  s: Pick<Subject, "id" | "displayName" | "ticker" | "watchlist">,
): Promise<void> {
  await q.query(
    `INSERT INTO subjects (id, display_name, ticker, watchlist) VALUES ($1,$2,$3,$4)
     ON CONFLICT (id) DO UPDATE SET display_name = EXCLUDED.display_name,
       ticker = EXCLUDED.ticker, watchlist = EXCLUDED.watchlist`,
    [s.id, s.displayName, s.ticker.toUpperCase(), JSON.stringify(s.watchlist)],
  );
  await q.query("INSERT INTO treasuries (subject_id) VALUES ($1) ON CONFLICT DO NOTHING", [s.id]);
}

export async function markLaunched(q: Q, id: string, mint: string, poolId: string): Promise<void> {
  await q.query(
    "UPDATE subjects SET mint = $2, launch_pool_id = $3, status = 'live' WHERE id = $1",
    [id, mint, poolId],
  );
}

export async function setHlSubaccount(q: Q, id: string, address: string): Promise<void> {
  await q.query("UPDATE subjects SET hl_subaccount = $2 WHERE id = $1", [id, address]);
}

export async function markGraduated(q: Q, id: string, cpmmPoolId: string): Promise<void> {
  await q.query("UPDATE subjects SET cpmm_pool_id = $2, status = 'graduated' WHERE id = $1", [id, cpmmPoolId]);
}

// ---------------- treasury ----------------

export interface TreasuryBalances {
  buybackBufferLamports: bigint;
  floatLamports: bigint;
  pendingToVenueLamports: bigint;
  owedFromVenueUsd: number;
}

export async function getBalances(q: Q, subjectId: string): Promise<TreasuryBalances> {
  const r = (
    await q.query(
      `SELECT buyback_buffer_lamports, float_lamports, pending_to_venue_lamports, owed_from_venue_usd
       FROM treasuries WHERE subject_id = $1`,
      [subjectId],
    )
  ).rows[0];
  if (!r) throw new Error(`no treasury for ${subjectId}`);
  return {
    buybackBufferLamports: BigInt(r.buyback_buffer_lamports),
    floatLamports: BigInt(r.float_lamports),
    pendingToVenueLamports: BigInt(r.pending_to_venue_lamports),
    owedFromVenueUsd: Number(r.owed_from_venue_usd),
  };
}

export async function loadTreasuryState(q: Q, subjectId: string): Promise<TreasuryState> {
  const t = (
    await q.query(
      "SELECT equity_usd, start_of_day_equity_usd, halted_until FROM treasuries WHERE subject_id = $1",
      [subjectId],
    )
  ).rows[0];
  if (!t) throw new Error(`no treasury for ${subjectId}`);
  return {
    subjectId,
    equityUsd: Number(t.equity_usd),
    startOfDayEquityUsd: Number(t.start_of_day_equity_usd),
    haltedUntil: t.halted_until ? new Date(t.halted_until) : null,
    openPositions: await listPositions(q, subjectId),
  };
}

/** Record fresh equity; rolls the start-of-day mark on a new UTC day. */
export async function setEquity(q: Q, subjectId: string, equityUsd: number): Promise<void> {
  await q.query(
    `UPDATE treasuries SET
       start_of_day_equity_usd = CASE WHEN day <> (now() AT TIME ZONE 'utc')::date OR start_of_day_equity_usd = 0
                                      THEN $2 ELSE start_of_day_equity_usd END,
       day = (now() AT TIME ZONE 'utc')::date,
       equity_usd = $2, updated_at = now()
     WHERE subject_id = $1`,
    [subjectId, equityUsd],
  );
}

export async function haltTreasury(q: Q, subjectId: string, until: Date, reason: string): Promise<void> {
  await q.query(
    "UPDATE treasuries SET halted_until = $2, halt_reason = $3, updated_at = now() WHERE subject_id = $1",
    [subjectId, until, reason],
  );
}

/**
 * Record a fee claim and route it: platform share is just logged (it was
 * paid to the revenue wallet on-chain); AI share is split between the
 * Solana float and the amount waiting to be bridged to the venue.
 */
export async function recordFeeEvent(
  db: Db,
  e: {
    subjectId: string;
    source: "launchlab_platform" | "cpmm_creator" | "cpmm_lp";
    amountLamports: bigint;
    aiLamports: bigint;
    platformLamports: bigint;
    toFloatLamports: bigint;
    signature: string | null;
  },
): Promise<boolean> {
  return withTx(db, async (c) => {
    const ins = await c.query(
      `INSERT INTO fee_events (subject_id, source, amount_lamports, ai_lamports, platform_lamports, signature)
       VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (signature) DO NOTHING RETURNING id`,
      [e.subjectId, e.source, e.amountLamports.toString(), e.aiLamports.toString(), e.platformLamports.toString(), e.signature],
    );
    if (ins.rowCount === 0) return false; // already processed
    const toVenue = e.aiLamports - e.toFloatLamports;
    await c.query(
      `UPDATE treasuries SET float_lamports = float_lamports + $2,
         pending_to_venue_lamports = pending_to_venue_lamports + $3, updated_at = now()
       WHERE subject_id = $1`,
      [e.subjectId, e.toFloatLamports.toString(), toVenue.toString()],
    );
    return true;
  });
}

/**
 * Front a profit lock from the Solana float into the buyback buffer.
 * Returns the lamports actually moved (may be less than asked if the float is short).
 */
export async function frontProfitLock(
  db: Db,
  subjectId: string,
  lamports: bigint,
  usd: number,
): Promise<bigint> {
  return withTx(db, async (c) => {
    const r = (
      await c.query("SELECT float_lamports FROM treasuries WHERE subject_id = $1 FOR UPDATE", [subjectId])
    ).rows[0];
    const float = BigInt(r?.float_lamports ?? 0);
    const moved = lamports < float ? lamports : float;
    const movedUsd = lamports > 0n ? (usd * Number(moved)) / Number(lamports) : 0;
    await c.query(
      `UPDATE treasuries SET float_lamports = float_lamports - $2,
         buyback_buffer_lamports = buyback_buffer_lamports + $2,
         owed_from_venue_usd = owed_from_venue_usd + $3, updated_at = now()
       WHERE subject_id = $1`,
      [subjectId, moved.toString(), movedUsd],
    );
    return moved;
  });
}

/** Atomically take lamports out of the buyback buffer. Returns false if short. */
export async function debitBuffer(q: Q, subjectId: string, lamports: bigint): Promise<boolean> {
  const r = await q.query(
    `UPDATE treasuries SET buyback_buffer_lamports = buyback_buffer_lamports - $2, updated_at = now()
     WHERE subject_id = $1 AND buyback_buffer_lamports >= $2`,
    [subjectId, lamports.toString()],
  );
  return r.rowCount === 1;
}

export async function creditBuffer(q: Q, subjectId: string, lamports: bigint): Promise<void> {
  await q.query(
    `UPDATE treasuries SET buyback_buffer_lamports = buyback_buffer_lamports + $2, updated_at = now()
     WHERE subject_id = $1`,
    [subjectId, lamports.toString()],
  );
}

export async function adjustTransferBalances(
  q: Q,
  subjectId: string,
  d: { pendingToVenueLamports?: bigint; floatLamports?: bigint; owedFromVenueUsd?: number },
): Promise<void> {
  await q.query(
    `UPDATE treasuries SET
       pending_to_venue_lamports = pending_to_venue_lamports + $2,
       float_lamports = float_lamports + $3,
       owed_from_venue_usd = GREATEST(0, owed_from_venue_usd + $4),
       updated_at = now()
     WHERE subject_id = $1`,
    [
      subjectId,
      (d.pendingToVenueLamports ?? 0n).toString(),
      (d.floatLamports ?? 0n).toString(),
      d.owedFromVenueUsd ?? 0,
    ],
  );
}

// ---------------- intents ----------------

export async function insertIntent(q: Q, intent: TradeIntent): Promise<string> {
  const r = await q.query(
    "INSERT INTO trade_intents (subject_id, payload) VALUES ($1,$2) RETURNING id",
    [intent.subjectId, JSON.stringify(intent)],
  );
  return r.rows[0].id as string;
}

/** Claim the oldest pending intent; safe with many executors. */
export async function claimNextIntent(db: Db): Promise<{ id: string; intent: TradeIntent } | null> {
  const r = await db.query(
    `UPDATE trade_intents SET status = 'claimed', updated_at = now()
     WHERE id = (SELECT id FROM trade_intents WHERE status = 'pending'
                 ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1)
     RETURNING id, payload`,
  );
  const row = r.rows[0];
  return row ? { id: row.id as string, intent: row.payload as TradeIntent } : null;
}

export async function finishIntent(
  q: Q,
  id: string,
  status: "rejected" | "executed" | "failed",
  decision: unknown,
  error?: string,
): Promise<void> {
  await q.query(
    "UPDATE trade_intents SET status = $2, decision = $3, error = $4, updated_at = now() WHERE id = $1",
    [id, status, JSON.stringify(decision ?? null), error ?? null],
  );
}

/** Intents left 'claimed' by a crashed executor go back to the queue. */
export async function requeueStaleIntents(q: Q, olderThanSec = 120): Promise<number> {
  const r = await q.query(
    `UPDATE trade_intents SET status = 'pending', updated_at = now()
     WHERE status = 'claimed' AND updated_at < now() - ($1 || ' seconds')::interval`,
    [String(olderThanSec)],
  );
  return r.rowCount ?? 0;
}

// ---------------- trades & positions ----------------

export async function recordTrade(
  q: Q,
  t: {
    intentId: string | null;
    subjectId: string;
    venue: Venue;
    market: string;
    side: string;
    notionalUsd: number;
    leverage: number;
    fillPrice: number | null;
    realisedPnlUsd: number | null;
    mode: "live" | "paper";
    venueRef: string | null;
    reason: string;
    sources: string[];
  },
): Promise<number> {
  const r = await q.query(
    `INSERT INTO trades (intent_id, subject_id, venue, market, side, notional_usd, leverage,
       fill_price, realised_pnl_usd, mode, venue_ref, reason, sources)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id`,
    [
      t.intentId, t.subjectId, t.venue, t.market, t.side, t.notionalUsd, t.leverage,
      t.fillPrice, t.realisedPnlUsd, t.mode, t.venueRef, t.reason, JSON.stringify(t.sources),
    ],
  );
  return Number(r.rows[0].id);
}

export async function listPositions(q: Q, subjectId: string): Promise<(OpenPosition & { entryPrice: number | null; size: number | null })[]> {
  const r = await q.query(
    "SELECT venue, market, side, notional_usd, entry_price, size FROM positions WHERE subject_id = $1",
    [subjectId],
  );
  return r.rows.map((p) => ({
    venue: p.venue,
    market: p.market,
    side: p.side,
    notionalUsd: Number(p.notional_usd),
    entryPrice: p.entry_price === null ? null : Number(p.entry_price),
    size: p.size === null ? null : Number(p.size),
  }));
}

export async function upsertPosition(
  q: Q,
  subjectId: string,
  p: OpenPosition & { entryPrice: number | null; size: number | null },
): Promise<void> {
  await q.query(
    `INSERT INTO positions (subject_id, venue, market, side, notional_usd, entry_price, size)
     VALUES ($1,$2,$3,$4,$5,$6,$7)
     ON CONFLICT (subject_id, venue, market) DO UPDATE SET side = EXCLUDED.side,
       notional_usd = EXCLUDED.notional_usd, entry_price = EXCLUDED.entry_price, size = EXCLUDED.size`,
    [subjectId, p.venue, p.market, p.side, p.notionalUsd, p.entryPrice, p.size],
  );
}

export async function deletePosition(q: Q, subjectId: string, venue: Venue, market: string): Promise<void> {
  await q.query("DELETE FROM positions WHERE subject_id = $1 AND venue = $2 AND market = $3", [subjectId, venue, market]);
}

// ---------------- buybacks ----------------

export async function recordBuyback(
  q: Q,
  b: {
    subjectId: string;
    kind: BuybackKind;
    lamportsIn: bigint;
    tokensOut: bigint | null;
    priceImpactBps: number | null;
    signature: string | null;
    status: "sent" | "confirmed" | "skipped" | "failed";
    note?: string;
  },
): Promise<void> {
  await q.query(
    `INSERT INTO buybacks (subject_id, kind, lamports_in, tokens_out, price_impact_bps, signature, status, note)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [
      b.subjectId, b.kind, b.lamportsIn.toString(), b.tokensOut?.toString() ?? null,
      b.priceImpactBps, b.signature, b.status, b.note ?? null,
    ],
  );
}

// ---------------- transfers & audit ----------------

export async function recordTransfer(
  q: Q,
  t: { subjectId: string | null; direction: "to_venue" | "to_solana"; asset: string; amount: bigint; status: string; ref?: string; error?: string },
): Promise<number> {
  const r = await q.query(
    `INSERT INTO transfers (subject_id, direction, asset, amount, status, ref, error)
     VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
    [t.subjectId, t.direction, t.asset, t.amount.toString(), t.status, t.ref ?? null, t.error ?? null],
  );
  return Number(r.rows[0].id);
}

export async function audit(q: Q, actor: string, action: string, subjectId: string | null, detail: unknown): Promise<void> {
  await q.query(
    "INSERT INTO audit_log (actor, action, subject_id, detail) VALUES ($1,$2,$3,$4)",
    [actor, action, subjectId, JSON.stringify(detail, (_k, v) => (typeof v === "bigint" ? v.toString() : v))],
  );
}
