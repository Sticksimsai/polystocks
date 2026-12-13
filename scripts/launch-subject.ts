/**
 * Launch a registered subject's token on our LaunchLab platform. Only the
 * platform can launch, so there is exactly one canonical token per subject.
 *
 *   npx tsx scripts/launch-subject.ts elon https://…/elon-metadata.json [initialBuySol]
 */
import { PublicKey } from "@solana/web3.js";
import { LaunchLab, connection, keypairFromSecret } from "@polystocks/chain";
import { createPool, loadEnv, repo, requireEnv } from "@polystocks/core";

const [id, uri, initialBuySol] = process.argv.slice(2);
if (!id || !uri) throw new Error("usage: tsx scripts/launch-subject.ts <subject-id> <metadata-uri> [initialBuySol]");

const env = loadEnv();
requireEnv(env, "PLATFORM_SECRET_KEY", "LAUNCHLAB_PLATFORM_ID");
const db = createPool(env.DATABASE_URL, 1);
const s = await repo.getSubject(db, id);
if (!s) throw new Error(`unknown subject ${id}; run add-subject first`);
if (s.mint) throw new Error(`${id} already launched: ${s.mint}`);
if (env.TRADING_MODE === "live" && !s.hlSubaccount) throw new Error(`${id} has no Hyperliquid sub-account`);

const owner = keypairFromSecret(env.PLATFORM_SECRET_KEY!);
const ll = await LaunchLab.create({ connection: connection(env.SOLANA_RPC_URL), owner, cluster: env.SOLANA_CLUSTER });
const initialBuyLamports = initialBuySol ? BigInt(Math.round(Number(initialBuySol) * 1e9)) : 0n;

const { signature, mint, poolId } = await ll.launch({
  platformId: new PublicKey(env.LAUNCHLAB_PLATFORM_ID!),
  name: s.displayName,
  symbol: s.ticker,
  uri,
  initialBuyLamports,
});
await repo.markLaunched(db, id, mint, poolId);
await repo.audit(db, "script", "launch", id, { mint, poolId, signature });
console.log(`${s.ticker} launched\n  mint ${mint}\n  pool ${poolId}\n  tx   ${signature}`);
await db.end();
