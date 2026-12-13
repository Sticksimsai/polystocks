/**
 * Register a subject (draft) and give it its own Hyperliquid sub-account.
 *
 *   npx tsx scripts/add-subject.ts subjects/elon.json
 *
 * subjects/elon.json:
 *   { "id": "elon", "displayName": "Elon Musk", "ticker": "ELON",
 *     "watchlist": { "keywords": ["Elon Musk","Tesla","SpaceX"],
 *                    "perps": ["xyz:TSLA","DOGE"], "polymarketSlugs": [] } }
 */
import { readFile } from "node:fs/promises";
import { HyperliquidTreasury } from "@polystocks/chain";
import { createPool, loadEnv, migrate, repo, type Watchlist } from "@polystocks/core";

const file = process.argv[2];
if (!file) throw new Error("usage: tsx scripts/add-subject.ts <subject.json>");
const spec = JSON.parse(await readFile(file, "utf8")) as {
  id: string; displayName: string; ticker: string; watchlist: Watchlist;
};
if (!/^[a-z0-9-]{2,32}$/.test(spec.id)) throw new Error("id must be a lowercase slug");
if (!/^[A-Z0-9]{2,10}$/.test(spec.ticker)) throw new Error("ticker must be 2-10 uppercase letters/digits");

const env = loadEnv();
const db = createPool(env.DATABASE_URL, 1);
await migrate(db);
await repo.upsertSubject(db, spec);
console.log(`subject ${spec.id} saved (draft)`);

const existing = await repo.getSubject(db, spec.id);
if (!existing?.hlSubaccount) {
  if (!env.HL_MASTER_PRIVATE_KEY) {
    console.warn("HL_MASTER_PRIVATE_KEY not set: skipping sub-account (required before live trading)");
  } else {
    const hlt = new HyperliquidTreasury({ masterPrivateKey: env.HL_MASTER_PRIVATE_KEY, testnet: env.HL_TESTNET });
    const sub = await hlt.createSubAccount(spec.id);
    await repo.setHlSubaccount(db, spec.id, sub);
    console.log(`Hyperliquid sub-account: ${sub}`);
  }
}
await db.end();
