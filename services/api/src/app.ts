import cors from "@fastify/cors";
import rateLimit from "@fastify/rate-limit";
import Fastify, { type FastifyInstance } from "fastify";
import { backingPerToken, repo, type Db, type Env } from "@polystocks/core";
import { PROFILES, mids, news, polymarket, posts, videos, xEnabled, type Profile } from "./signals.js";

const LAMPORTS = 1e9;
const lamportsToSol = (v: string | bigint | null) => (v === null ? null : Number(v) / LAMPORTS);

/** Extra words that make a news clip about this person (their companies and products). */
const VIDEO_EXTRA: Record<string, string[]> = { elon: ["Musk", "Tesla", "SpaceX", "xAI", "Grok", "Starlink", "Neuralink", "DOGE", "Robotaxi", "Optimus"] };

export async function buildApp(env: Env, db: Db): Promise<FastifyInstance> {
  const app = Fastify({ logger: { level: env.LOG_LEVEL }, trustProxy: true });
  await app.register(cors, { origin: env.CORS_ORIGINS.includes("*") ? true : env.CORS_ORIGINS });
  await app.register(rateLimit, { max: 300, timeWindow: "1 minute" });

  app.get("/health", async () => {
    await db.query("SELECT 1");
    return { ok: true, mode: env.TRADING_MODE, killSwitch: env.KILL_SWITCH, xEnabled: xEnabled() };
  });

  // ---------------- the fund: pool, backing, flows ----------------

  /** The mechanics as configured, so the site never hard-codes them. */
  const mechanics = () => ({
    feeTotalBps: 200,
    feeRaydiumBps: 25,
    feeOursBps: 175,
    split: { treasuryBps: env.FEE_TREASURY_BPS, liquidityBps: env.FEE_LIQUIDITY_BPS, platformBps: env.FEE_PLATFORM_BPS },
    profitLockBps: env.PROFIT_LOCK_BPS,
    profitLiquidityBps: env.PROFIT_LIQUIDITY_BPS,
    floor: { maxMultiplier: env.FLOOR_MAX_MULTIPLIER, fullDiscountBps: env.FLOOR_FULL_DISCOUNT_BPS },
    drip: { minSec: env.DRIP_MIN_INTERVAL_SEC, maxSec: env.DRIP_MAX_INTERVAL_SEC },
    lpLocked: true,
  });

  app.get<{ Params: { id: string } }>("/v1/fund/:id", async (req, reply) => {
    const s = await repo.getSubject(db, req.params.id);
    const profile = PROFILES.find((p) => p.id === req.params.id);
    if (!s && !profile) return reply.code(404).send({ error: "unknown fund" });
    const solUsd = (await mids().catch(() => ({} as Record<string, number>)))["SOL"] ?? null;
    reply.header("cache-control", "public, max-age=10");
    const base = { id: req.params.id, name: s?.displayName ?? profile!.name, ticker: s?.ticker ?? profile!.ticker, mechanics: mechanics(), solUsd };
    if (!s?.mint || !s.cpmmPoolId) return { ...base, status: "prelaunch" as const, plannedSeedUsd: 500 };

    const [snap, tre, bal, burned, liq, fees, bb24] = await Promise.all([
      repo.latestSnapshot(db, s.id),
      repo.loadTreasuryState(db, s.id),
      repo.getBalances(db, s.id),
      repo.burnedTotal(db, s.id),
      repo.liquidityTotals(db, s.id),
      db.query(
        `SELECT COALESCE(SUM(amount_lamports),0) t, COALESCE(SUM(ai_lamports),0) a, COALESCE(SUM(liquidity_lamports),0) l,
                COALESCE(SUM(platform_lamports),0) p FROM fee_events WHERE subject_id = $1`, [s.id]),
      db.query(
        `SELECT COALESCE(SUM(lamports_in),0) l, count(*)::int n FROM buybacks
         WHERE subject_id = $1 AND status = 'confirmed' AND created_at > now() - interval '24 hours'`, [s.id]),
    ]);
    const supply = s.supplyRaw ?? 0n;
    const dec = s.decimals;
    const sol = snap?.solUsd ?? solUsd ?? 0;
    const priceUsd = snap ? snap.priceSol * sol : null;
    const live = Number(supply - burned) / 10 ** dec;
    const backing = backingPerToken(tre.equityUsd, supply, burned, dec);
    const f = fees.rows[0]!;
    return {
      ...base,
      status: "live" as const,
      mint: s.mint, poolId: s.cpmmPoolId, decimals: dec, launchedAt: s.launchedAt, seedUsd: s.seedUsd,
      supply: Number(supply) / 10 ** dec,
      burned: Number(burned) / 10 ** dec,
      price: priceUsd != null ? { usd: priceUsd, sol: snap!.priceSol } : null,
      marketCapUsd: priceUsd != null ? priceUsd * live : null,
      pool: snap ? {
        solReserve: Number(snap.solReserve) / LAMPORTS,
        tokenReserve: Number(snap.tokenReserve) / 10 ** dec,
        liquidityUsd: (Number(snap.solReserve) / LAMPORTS) * sol * 2,
        at: snap.at,
      } : null,
      backing: { perTokenUsd: backing, treasuryUsd: tre.equityUsd, belowFloor: priceUsd != null && backing > 0 && priceUsd < backing },
      treasury: {
        equityUsd: tre.equityUsd,
        haltedUntil: tre.haltedUntil,
        buybackBufferSol: lamportsToSol(bal.buybackBufferLamports),
        floatSol: lamportsToSol(bal.floatLamports),
        liquidityBufferSol: lamportsToSol(bal.liquidityBufferLamports),
        pendingToVenueSol: lamportsToSol(bal.pendingToVenueLamports),
        positions: (await repo.listPositions(db, s.id)).map((p) => ({ venue: p.venue, market: p.market, side: p.side, notionalUsd: p.notionalUsd })),
      },
      feesLifetimeSol: { total: lamportsToSol(f.t), treasury: lamportsToSol(f.a), liquidity: lamportsToSol(f.l), platform: lamportsToSol(f.p) },
      liquidityAdded: { sol: lamportsToSol(liq.lamports), adds: liq.adds },
      buybacks24h: { sol: lamportsToSol(bb24.rows[0]!.l), count: Number(bb24.rows[0]!.n) },
    };
  });

  /** Price history from the pool indexer. range: 1h | 1d | 1w | 1m | all */
  app.get<{ Params: { id: string }; Querystring: { range?: string } }>("/v1/fund/:id/chart", async (req, reply) => {
    const ms: Record<string, number> = { "1h": 3.6e6, "1d": 8.64e7, "1w": 6.048e8, "1m": 2.592e9, all: 3.2e10 };
    const span = ms[req.query.range ?? "1d"] ?? ms["1d"]!;
    const s = await repo.getSubject(db, req.params.id);
    if (!s) return reply.code(404).send({ error: "unknown fund" });
    const rows = await repo.snapshotsSince(db, s.id, new Date(Date.now() - span), 600);
    const live = (burned: bigint) => Number((s.supplyRaw ?? 0n) - burned) / 10 ** s.decimals;
    reply.header("cache-control", "public, max-age=15");
    return rows.map((r) => ({
      t: Math.floor(r.at.getTime() / 1000),
      price: r.priceSol * r.solUsd,
      backing: live(r.burnedRaw) > 0 ? r.treasuryUsd / live(r.burnedRaw) : 0,
      liquidityUsd: (Number(r.solReserve) / LAMPORTS) * r.solUsd * 2,
    }));
  });

  /** Daily totals for dashboards: buybacks, burns, fees by destination and liquidity added. */
  app.get<{ Params: { id: string }; Querystring: { days?: string } }>("/v1/fund/:id/history", async (req, reply) => {
    const days = clamp(req.query.days, 30, 365);
    const s = await repo.getSubject(db, req.params.id);
    if (!s) return reply.code(404).send({ error: "unknown fund" });
    const dec = 10 ** s.decimals;
    const r = await db.query(
      `WITH d AS (SELECT generate_series(date_trunc('day', now()) - ($2::int - 1) * interval '1 day', date_trunc('day', now()), interval '1 day') AS day)
       SELECT d.day,
         COALESCE((SELECT SUM(lamports_in) FROM buybacks b WHERE b.subject_id = $1 AND b.status = 'confirmed' AND date_trunc('day', b.created_at) = d.day), 0) AS bb_l,
         COALESCE((SELECT SUM(tokens_out) FROM buybacks b WHERE b.subject_id = $1 AND b.status = 'confirmed' AND date_trunc('day', b.created_at) = d.day), 0) AS bb_t,
         COALESCE((SELECT COUNT(*) FROM buybacks b WHERE b.subject_id = $1 AND b.status = 'confirmed' AND date_trunc('day', b.created_at) = d.day), 0) AS bb_n,
         COALESCE((SELECT SUM(ai_lamports) FROM fee_events f WHERE f.subject_id = $1 AND date_trunc('day', f.created_at) = d.day), 0) AS fee_t,
         COALESCE((SELECT SUM(liquidity_lamports) FROM fee_events f WHERE f.subject_id = $1 AND date_trunc('day', f.created_at) = d.day), 0) AS fee_l,
         COALESCE((SELECT SUM(platform_lamports) FROM fee_events f WHERE f.subject_id = $1 AND date_trunc('day', f.created_at) = d.day), 0) AS fee_p,
         COALESCE((SELECT SUM(lamports_in) FROM liquidity_adds a WHERE a.subject_id = $1 AND a.status = 'confirmed' AND a.kind <> 'seed' AND date_trunc('day', a.created_at) = d.day), 0) AS liq
       FROM d ORDER BY d.day`, [s.id, days]);
    reply.header("cache-control", "public, max-age=60");
    return r.rows.map((x) => ({
      day: new Date(x.day).toISOString().slice(0, 10),
      buybackSol: lamportsToSol(x.bb_l), buybacks: Number(x.bb_n), burned: Number(x.bb_t) / dec,
      feesSol: { treasury: lamportsToSol(x.fee_t), liquidity: lamportsToSol(x.fee_l), platform: lamportsToSol(x.fee_p) },
      liquidityAddedSol: lamportsToSol(x.liq),
    }));
  });

  app.get<{ Params: { id: string } }>("/v1/fund/:id/liquidity", async (req) => {
    const r = await db.query(
      `SELECT kind, lamports_in, tokens_in, lp_locked, lock_nft, signature, status, note, created_at
       FROM liquidity_adds WHERE subject_id = $1 ORDER BY created_at DESC LIMIT 50`, [req.params.id]);
    return r.rows.map((x) => ({
      kind: x.kind, sol: lamportsToSol(x.lamports_in), lpLocked: x.lp_locked, lockNft: x.lock_nft,
      signature: x.signature, status: x.status, note: x.note, at: x.created_at,
    }));
  });

  // ---------------- live signals: news, Polymarket, X posts, prices ----------------

  /** A launched subject's own watchlist wins; otherwise fall back to the built-in profile. */
  async function profileFor(id: string): Promise<Profile | null> {
    const s = await repo.getSubject(db, id).catch(() => null);
    const base = PROFILES.find((p) => p.id === id);
    if (s && s.status !== "draft") {
      const w = s.watchlist as { keywords?: string[]; perps?: string[]; xHandle?: string; polymarketQuery?: string };
      return {
        id: s.id, name: s.displayName, ticker: s.ticker,
        keywords: w.keywords?.length ? w.keywords : [s.displayName],
        xHandle: w.xHandle ?? base?.xHandle, polymarketQuery: w.polymarketQuery ?? base?.polymarketQuery ?? s.displayName,
        perps: w.perps ?? base?.perps ?? [],
      };
    }
    return base ?? null;
  }

  const settled = async <T>(p: Promise<T>, fallback: T, label: string): Promise<{ data: T; error: string | null }> => {
    try { return { data: await p, error: null }; } catch (err) {
      app.log.warn({ err, label }, "signal source failed");
      return { data: fallback, error: (err as Error).message };
    }
  };

  app.get("/v1/profiles", async () => {
    const launched = new Set((await repo.listSubjects(db, ["live", "graduated"])).map((s) => s.id));
    return PROFILES.map((p) => ({ id: p.id, name: p.name, ticker: p.ticker, xHandle: p.xHandle ?? null, launched: launched.has(p.id) }));
  });

  /** Everything live for one person, in one call. */
  app.get<{ Params: { id: string } }>("/v1/signals/:id", async (req, reply) => {
    const p = await profileFor(req.params.id);
    if (!p) return reply.code(404).send({ error: "unknown person" });
    const [n, m, x, px, v] = await Promise.all([
      settled(news(p.keywords, 15), [], "news"),
      settled(polymarket(p.polymarketQuery ?? p.name, 6), [], "polymarket"),
      settled(p.xHandle ? posts(p.xHandle, 10) : Promise.resolve([]), [], "x"),
      settled(mids(), {} as Record<string, number>, "prices"),
      settled(videos([...p.keywords, ...VIDEO_EXTRA[p.id] ?? []], 12), [], "videos"),
    ]);
    reply.header("cache-control", "public, max-age=30");
    return {
      person: { id: p.id, name: p.name, ticker: p.ticker, xHandle: p.xHandle ?? null },
      news: n.data,
      markets: m.data,
      posts: x.data,
      videos: v.data,
      xEnabled: xEnabled(),
      prices: Object.fromEntries((p.perps ?? []).filter((c) => c in px.data).map((c) => [c, px.data[c]!])),
      errors: { news: n.error, polymarket: m.error, x: x.error, prices: px.error },
      at: new Date().toISOString(),
    };
  });

  /** The newswire across everyone: latest headlines, odds and posts, newest first. */
  app.get("/v1/wire", async (_req, reply) => {
    const vids = settled(videos(PROFILES.flatMap((p) => [...p.keywords, ...VIDEO_EXTRA[p.id] ?? []]), 16), [], "videos");
    const per = await Promise.all(PROFILES.map(async (p) => {
      const share = (n: number) => Math.max(2, Math.ceil(n / PROFILES.length));
      const [n, m, x] = await Promise.all([
        settled(news(p.keywords, share(30)), [], "news"),
        settled(polymarket(p.polymarketQuery ?? p.name, share(12)), [], "polymarket"),
        settled(p.xHandle ? posts(p.xHandle, share(20)) : Promise.resolve([]), [], "x"),
      ]);
      const who = { id: p.id, name: p.name, ticker: p.ticker };
      return {
        news: n.data.map((h) => ({ ...h, person: who })),
        markets: m.data.map((k) => ({ ...k, person: who })),
        posts: x.data.map((t) => ({ ...t, person: who })),
      };
    }));
    reply.header("cache-control", "public, max-age=30");
    return {
      news: per.flatMap((x) => x.news).sort((a, b) => b.publishedAt.localeCompare(a.publishedAt)).slice(0, 30),
      markets: per.flatMap((x) => x.markets).sort((a, b) => b.volume24hUsd - a.volume24hUsd).slice(0, 12),
      posts: per.flatMap((x) => x.posts).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 20),
      videos: (await vids).data,
      xEnabled: xEnabled(),
      at: new Date().toISOString(),
    };
  });

  app.get("/v1/prices", async (_req, reply) => {
    reply.header("cache-control", "public, max-age=10");
    return mids();
  });

  /** All launched subjects with headline treasury numbers. */
  app.get("/v1/subjects", async () => {
    const r = await db.query(`
      SELECT s.id, s.display_name, s.ticker, s.mint, s.status, s.launch_pool_id, s.cpmm_pool_id,
             t.equity_usd, t.start_of_day_equity_usd, t.halted_until,
             (SELECT COALESCE(SUM(lamports_in),0) FROM buybacks b
               WHERE b.subject_id = s.id AND b.status = 'confirmed'
                 AND b.created_at > now() - interval '24 hours') AS bought_back_24h
      FROM subjects s JOIN treasuries t ON t.subject_id = s.id
      WHERE s.status <> 'draft' ORDER BY s.created_at`);
    return r.rows.map((x) => ({
      id: x.id,
      name: x.display_name,
      ticker: x.ticker,
      mint: x.mint,
      status: x.status,
      pool: x.cpmm_pool_id ?? x.launch_pool_id,
      equityUsd: Number(x.equity_usd),
      dayChangePct: Number(x.start_of_day_equity_usd) > 0
        ? Math.round((Number(x.equity_usd) / Number(x.start_of_day_equity_usd) - 1) * 10_000) / 100 : 0,
      halted: x.halted_until ? new Date(x.halted_until) > new Date() : false,
      boughtBack24hSol: lamportsToSol(x.bought_back_24h),
    }));
  });

  /** One subject's full treasury view. */
  app.get<{ Params: { id: string } }>("/v1/subjects/:id", async (req, reply) => {
    const s = await repo.getSubject(db, req.params.id);
    if (!s || s.status === "draft") return reply.code(404).send({ error: "not found" });
    const [state, bal, fees] = await Promise.all([
      repo.loadTreasuryState(db, s.id),
      repo.getBalances(db, s.id),
      db.query(
        `SELECT COALESCE(SUM(amount_lamports),0) total, COALESCE(SUM(ai_lamports),0) ai,
                COALESCE(SUM(platform_lamports),0) platform FROM fee_events WHERE subject_id = $1`,
        [s.id],
      ),
    ]);
    return {
      id: s.id, name: s.displayName, ticker: s.ticker, mint: s.mint, status: s.status,
      hlSubaccount: s.hlSubaccount,
      treasury: {
        equityUsd: state.equityUsd,
        startOfDayEquityUsd: state.startOfDayEquityUsd,
        haltedUntil: state.haltedUntil,
        buybackBufferSol: lamportsToSol(bal.buybackBufferLamports),
        floatSol: lamportsToSol(bal.floatLamports),
        pendingToVenueSol: lamportsToSol(bal.pendingToVenueLamports),
      },
      positions: state.openPositions,
      feesLifetimeSol: {
        total: lamportsToSol(fees.rows[0].total),
        aiTreasury: lamportsToSol(fees.rows[0].ai),
        platform: lamportsToSol(fees.rows[0].platform),
      },
    };
  });

  app.get<{ Params: { id: string }; Querystring: { limit?: string } }>("/v1/subjects/:id/trades", async (req) => {
    const limit = clamp(req.query.limit, 50, 200);
    const r = await db.query(
      `SELECT id, venue, market, side, notional_usd, leverage, fill_price, realised_pnl_usd, mode, reason, sources, created_at
       FROM trades WHERE subject_id = $1 ORDER BY created_at DESC LIMIT $2`,
      [req.params.id, limit],
    );
    return r.rows.map(tradeRow);
  });

  app.get<{ Params: { id: string }; Querystring: { limit?: string } }>("/v1/subjects/:id/buybacks", async (req) => {
    const limit = clamp(req.query.limit, 50, 200);
    const r = await db.query(
      `SELECT id, kind, lamports_in, tokens_out, price_impact_bps, signature, created_at
       FROM buybacks WHERE subject_id = $1 AND status = 'confirmed' ORDER BY created_at DESC LIMIT $2`,
      [req.params.id, limit],
    );
    return r.rows.map(buybackRow);
  });

  /** Global live feed: AI trades and buybacks across all subjects, newest first. */
  app.get<{ Querystring: { limit?: string } }>("/v1/feed", async (req) => {
    const limit = clamp(req.query.limit, 50, 200);
    const r = await db.query(
      `(SELECT 'trade' AS type, t.subject_id, s.ticker, t.created_at,
               jsonb_build_object('market', t.market, 'side', t.side, 'notionalUsd', t.notional_usd,
                                  'pnlUsd', t.realised_pnl_usd, 'reason', t.reason, 'mode', t.mode) AS data
        FROM trades t JOIN subjects s ON s.id = t.subject_id ORDER BY t.created_at DESC LIMIT $1)
       UNION ALL
       (SELECT 'buyback', b.subject_id, s.ticker, b.created_at,
               jsonb_build_object('kind', b.kind, 'sol', b.lamports_in::numeric / 1e9, 'signature', b.signature)
        FROM buybacks b JOIN subjects s ON s.id = b.subject_id WHERE b.status = 'confirmed'
        ORDER BY b.created_at DESC LIMIT $1)
       ORDER BY created_at DESC LIMIT $1`,
      [limit],
    );
    return r.rows;
  });

  /** AI PnL leaderboard over a window. */
  app.get<{ Querystring: { days?: string } }>("/v1/leaderboard", async (req) => {
    const days = clamp(req.query.days, 30, 365);
    const r = await db.query(
      `SELECT s.id, s.display_name, s.ticker, t.equity_usd,
              COALESCE(SUM(tr.realised_pnl_usd) FILTER (WHERE tr.created_at > now() - ($1 || ' days')::interval), 0) AS pnl,
              COUNT(tr.id) FILTER (WHERE tr.created_at > now() - ($1 || ' days')::interval) AS trades
       FROM subjects s JOIN treasuries t ON t.subject_id = s.id
       LEFT JOIN trades tr ON tr.subject_id = s.id
       WHERE s.status IN ('live','graduated')
       GROUP BY s.id, t.equity_usd ORDER BY pnl DESC`,
      [String(days)],
    );
    return r.rows.map((x) => ({
      id: x.id, name: x.display_name, ticker: x.ticker,
      equityUsd: Number(x.equity_usd), realisedPnlUsd: Number(x.pnl), trades: Number(x.trades),
    }));
  });

  // ---- admin (bearer ADMIN_TOKEN) ----
  app.post<{ Params: { id: string }; Body: { hours?: number; reason?: string } }>(
    "/v1/admin/subjects/:id/halt",
    async (req, reply) => {
      if (!env.ADMIN_TOKEN || req.headers.authorization !== `Bearer ${env.ADMIN_TOKEN}`) {
        return reply.code(401).send({ error: "unauthorised" });
      }
      const hours = Math.min(Math.max(Number(req.body?.hours ?? 24), 1), 24 * 30);
      const until = new Date(Date.now() + hours * 3_600_000);
      await repo.haltTreasury(db, req.params.id, until, req.body?.reason ?? "manual halt");
      await repo.audit(db, "admin", "halt", req.params.id, { hours, ip: req.ip });
      return { haltedUntil: until };
    },
  );

  return app;
}

function clamp(v: string | undefined, def: number, max: number): number {
  const n = Number(v ?? def);
  return Number.isFinite(n) ? Math.min(Math.max(Math.floor(n), 1), max) : def;
}

function tradeRow(x: Record<string, unknown>) {
  return {
    id: Number(x.id), venue: x.venue, market: x.market, side: x.side,
    notionalUsd: Number(x.notional_usd), leverage: Number(x.leverage),
    fillPrice: x.fill_price === null ? null : Number(x.fill_price),
    realisedPnlUsd: x.realised_pnl_usd === null ? null : Number(x.realised_pnl_usd),
    mode: x.mode, reason: x.reason, sources: x.sources, at: x.created_at,
  };
}

function buybackRow(x: Record<string, unknown>) {
  return {
    id: Number(x.id), kind: x.kind, sol: lamportsToSol(x.lamports_in as string),
    tokensOut: x.tokens_out, priceImpactBps: x.price_impact_bps, signature: x.signature, at: x.created_at,
  };
}
