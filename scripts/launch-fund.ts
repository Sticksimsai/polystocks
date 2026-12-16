/**
 * Launch a fund token straight into a Raydium CPMM pool.
 *
 *   npm run fund:launch -- elon https://…/elon.json --seed-usd 500          # dry run: prints the plan
 *   npm run fund:launch -- elon https://…/elon.json --seed-usd 500 --yes    # sends it
 *
 * What it does:
 *   1. Mints the whole supply (default 1,000,000,000, 6 decimals) and
 *      revokes the mint and freeze authorities, so supply can only go down.
 *   2. Creates the SOL / token pool on fee config 24: 2% per trade, of which
 *      1.75% is our creator fee, always paid in SOL.
 *   3. Seeds it with $seed-usd of SOL and 100% of the supply. No team tokens.
 *   4. Locks all LP forever (Raydium lock). The fee-key NFT can still
 *      harvest LP fees, which the engine adds back to the pool.
 */
import { FundPool, Hyperliquid, connection, keypairFromSecret } from "@polystocks/chain";
import { createPool, loadEnv, repo, requireEnv } from "@polystocks/core";

const args = process.argv.slice(2);
const [id, uri] = args;
const flag = (name: string, def?: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : def;
};
if (!id || !uri) throw new Error("usage: npm run fund:launch -- <subject-id> <metadata-uri> --seed-usd 500 [--supply 1000000000] [--decimals 6] [--yes]");
const seedUsd = Number(flag("seed-usd", "500"));
const supplyWhole = BigInt(flag("supply", "1000000000")!);
const decimals = Number(flag("decimals", "6"));
const send = args.includes("--yes");

const env = loadEnv();
requireEnv(env, "PLATFORM_SECRET_KEY");
const db = createPool(env.DATABASE_URL, 1);
const s = await repo.getSubject(db, id);
if (!s) throw new Error(`unknown subject ${id}; run subject:add first`);
if (s.mint) throw new Error(`${id} already launched: ${s.mint}`);

const owner = keypairFromSecret(env.PLATFORM_SECRET_KEY!);
const conn = connection(env.SOLANA_RPC_URL);
const pool = await FundPool.create({ connection: conn, owner, cluster: env.SOLANA_CLUSTER });
const solUsd = await new Hyperliquid({ testnet: false }).mid("SOL");
const seedLamports = BigInt(Math.round((seedUsd / solUsd) * 1e9));
const supplyRaw = supplyWhole * 10n ** BigInt(decimals);
const cfg = await pool.feeConfig(env.CPMM_CONFIG_INDEX);
const balance = await conn.getBalance(owner.publicKey);
const startPriceUsd = seedUsd / Number(supplyWhole);

console.log(`
Launch plan for $${s.ticker} (${s.displayName})
  cluster          ${env.SOLANA_CLUSTER}
  wallet           ${owner.publicKey.toBase58()}  (${(balance / 1e9).toFixed(3)} SOL)
  supply           ${supplyWhole.toLocaleString()} (${decimals} dp), 100% into the pool
  seed             $${seedUsd} = ${(Number(seedLamports) / 1e9).toFixed(4)} SOL @ $${solUsd.toFixed(2)}
  start price      $${startPriceUsd.toExponential(3)}  (market cap $${seedUsd.toLocaleString()})
  fee config       #${cfg.index}: trade ${cfg.tradeFeeRate / 1e4}% + creator ${cfg.creatorFeeRate / 1e4}% = ${(cfg.tradeFeeRate + cfg.creatorFeeRate) / 1e4}%
  pool creation    ${(Number(cfg.createPoolFee) / 1e9).toFixed(2)} SOL Raydium fee + rent
  LP               locked forever
  fee split        treasury ${env.FEE_TREASURY_BPS / 100}% / pool ${env.FEE_LIQUIDITY_BPS / 100}% / platform ${env.FEE_PLATFORM_BPS / 100}%
`);
if (!send) {
  console.log("Dry run. Add --yes to send.");
  await db.end();
  process.exit(0);
}
const need = Number(seedLamports) + Number(cfg.createPoolFee) + 0.1e9;
if (balance < need) throw new Error(`wallet needs at least ${(need / 1e9).toFixed(3)} SOL`);

const token = await pool.createToken({ name: s.displayName, symbol: s.ticker, uri, decimals, supply: supplyRaw });
console.log(`token   ${token.mint}  (${token.signature})`);
const created = await pool.createPool({ mint: token.mint, decimals, tokenAmount: supplyRaw, lamports: seedLamports, configIndex: env.CPMM_CONFIG_INDEX });
console.log(`pool    ${created.poolId}  (${created.signature})`);
await repo.markFundLaunched(db, id, { mint: token.mint, poolId: created.poolId, decimals, supplyRaw, seedLamports, seedUsd });
const lock = await pool.lockAllLp(created.poolId);
console.log(lock ? `LP lock ${lock.lpLocked} LP -> fee key ${lock.nftMint}  (${lock.signature})` : "LP lock: nothing to lock?");
await repo.recordLiquidityAdd(db, {
  subjectId: id, kind: "seed", lamportsIn: seedLamports, swappedLamports: 0n, tokensIn: supplyRaw,
  lpLocked: lock?.lpLocked ?? null, lockNft: lock?.nftMint ?? null, signature: created.signature, status: "confirmed",
});
await repo.audit(db, "script", "fund_launch", id, { mint: token.mint, poolId: created.poolId, seedLamports, seedUsd, lock });
console.log(`\n$${s.ticker} is live. Set VITE_FUND_MINT=${token.mint} and VITE_FUND_POOL=${created.poolId} on the web service.`);
await db.end();
