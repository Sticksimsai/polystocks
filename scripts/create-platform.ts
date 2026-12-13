/**
 * One-off: create this platform's LaunchLab config and route post-graduation
 * creator fees to the engine wallet.
 *
 *   PLATFORM_FEE_BPS=150 PLATFORM_NAME="Polystocks" PLATFORM_WEB=https://… PLATFORM_IMG=https://…/logo.png \
 *   CPMM_CONFIG_ID=<raydium cpmm fee config> npm run platform:create
 *
 * Then put the printed platform id into LAUNCHLAB_PLATFORM_ID.
 */
import { PublicKey } from "@solana/web3.js";
import { LaunchLab, connection, keypairFromSecret } from "@polystocks/chain";
import { loadEnv, requireEnv } from "@polystocks/core";

const env = loadEnv();
requireEnv(env, "PLATFORM_SECRET_KEY");
const need = (k: string) => {
  const v = process.env[k];
  if (!v) throw new Error(`${k} is required`);
  return v;
};

const feeBps = Number(process.env.PLATFORM_FEE_BPS ?? 150);
if (!(feeBps > 0 && feeBps <= 500)) throw new Error("PLATFORM_FEE_BPS must be 1..500 (LaunchLab caps platform fee at 5%)");

const owner = keypairFromSecret(env.PLATFORM_SECRET_KEY!);
const ll = await LaunchLab.create({ connection: connection(env.SOLANA_RPC_URL), owner, cluster: env.SOLANA_CLUSTER });

console.log(`Creating platform on ${env.SOLANA_CLUSTER} with ${feeBps / 100}% fee, admin ${owner.publicKey.toBase58()}`);
const { signature, platformId } = await ll.createPlatform({
  name: need("PLATFORM_NAME"),
  web: need("PLATFORM_WEB"),
  img: need("PLATFORM_IMG"),
  feeRate: feeBps * 100, // LaunchLab uses 1e-6 units: 1 bps = 100
  claimFeeWallet: owner.publicKey,
  lockNftWallet: owner.publicKey,
  cpConfigId: new PublicKey(need("CPMM_CONFIG_ID")),
});
console.log(`platform created: ${platformId}\n  tx ${signature}`);

const sig2 = await ll.setCpCreator(new PublicKey(platformId), owner.publicKey);
console.log(`post-graduation creator fees routed to engine wallet\n  tx ${sig2}`);
console.log(`\nSet LAUNCHLAB_PLATFORM_ID=${platformId}`);
