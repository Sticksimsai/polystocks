import Anthropic from "@anthropic-ai/sdk";
import { Hyperliquid, fetchHeadlines, fetchPolymarketEvent, type Headline, type PredictionMarket } from "@polystocks/chain";
import {
  createLogger,
  createPool,
  loadEnv,
  migrate,
  repo,
  requireEnv,
  runLoop,
  shutdownSignal,
  type Db,
  type Subject,
} from "@polystocks/core";
import { decide } from "./decide.js";
import { SYSTEM_PROMPT, buildUserMessage } from "./prompt.js";

const log = createLogger("agent");

async function main(): Promise<void> {
  const env = loadEnv();
  requireEnv(env, "ANTHROPIC_API_KEY");
  const db = createPool(env.DATABASE_URL, 4);
  await migrate(db, (m) => log.info(m));

  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
  // Read-only Hyperliquid client: no key is passed, so it cannot trade.
  const hl = new Hyperliquid({ testnet: env.HL_TESTNET });
  const signal = shutdownSignal(log);

  log.info({ model: env.AGENT_MODEL, everySec: env.AGENT_INTERVAL_SEC }, "agent starting");

  await runLoop(
    "decide",
    log,
    async () => {
      if (env.KILL_SWITCH) return;
      const subjects = await repo.listSubjects(db, ["live", "graduated"]);
      for (const s of subjects) {
        if (signal.aborted) return;
        try {
          await cycle(db, client, hl, env.AGENT_MODEL, s);
        } catch (err) {
          log.error({ subject: s.id, err }, "agent cycle failed");
        }
      }
    },
    () => env.AGENT_INTERVAL_SEC * 1000,
    signal,
  );
  await db.end();
}

async function cycle(db: Db, client: Anthropic, hl: Hyperliquid, model: string, s: Subject): Promise<void> {
  const perps = s.watchlist.perps ?? [];
  if (!perps.length) return;

  const state = await repo.loadTreasuryState(db, s.id);
  if (state.haltedUntil && state.haltedUntil > new Date()) return;

  // Skip if the previous cycle's intents haven't been processed yet.
  const pending = await db.query(
    "SELECT 1 FROM trade_intents WHERE subject_id = $1 AND status IN ('pending','claimed') LIMIT 1",
    [s.id],
  );
  if (pending.rowCount) return;

  const mids: Record<string, number> = {};
  await Promise.all(perps.map(async (m) => {
    try { mids[m] = await hl.mid(m); } catch { /* market unavailable this cycle */ }
  }));

  const headlines = dedupe((await Promise.all(
    (s.watchlist.keywords ?? [s.displayName]).map((k) => fetchHeadlines(k, 10).catch((): Headline[] => [])),
  )).flat()).slice(0, 30);

  const markets = (await Promise.all(
    (s.watchlist.polymarketSlugs ?? []).map((slug) => fetchPolymarketEvent(slug).catch((): PredictionMarket[] => [])),
  )).flat();

  const recentTrades = (await db.query(
    `SELECT market, side, notional_usd, reason, created_at FROM trades
     WHERE subject_id = $1 ORDER BY created_at DESC LIMIT 10`,
    [s.id],
  )).rows;

  const positions = await repo.listPositions(db, s.id);
  const user = buildUserMessage({ subject: s, equityUsd: state.equityUsd, positions, mids, headlines, markets, recentTrades });
  const intents = await decide(client, model, SYSTEM_PROMPT, user, s.id, Object.keys(mids));

  for (const intent of intents) {
    const id = await repo.insertIntent(db, intent);
    log.info({ subject: s.id, id, market: intent.market, side: intent.side, usd: intent.notionalUsd }, "intent proposed");
  }
  if (!intents.length) log.debug({ subject: s.id }, "no trade this cycle");
}

function dedupe(h: Headline[]): Headline[] {
  const seen = new Set<string>();
  return h.filter((x) => {
    const k = x.title.toLowerCase().slice(0, 80);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

main().catch((err) => {
  log.fatal({ err }, "agent crashed");
  process.exit(1);
});
