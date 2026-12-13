import {
  Raydium,
  TxVersion,
  LAUNCHPAD_PROGRAM,
  DEV_LAUNCHPAD_PROGRAM,
  getPdaLaunchpadConfigId,
  getPdaLaunchpadPoolId,
  Curve,
  type ApiV3PoolInfoStandardItemCpmm,
} from "@raydium-io/raydium-sdk-v2";
import { Keypair, VersionedTransaction, type Connection, type PublicKey, type Transaction } from "@solana/web3.js";
import { NATIVE_MINT } from "@solana/spl-token";
import BN from "bn.js";
import { confirm, randomTipAccount, sendViaJito } from "./solana.js";

export interface LaunchLabOptions {
  connection: Connection;
  owner: Keypair;
  cluster: "mainnet" | "devnet";
  jito?: { blockEngineUrl: string; tipLamports: bigint };
}

export interface PoolState {
  poolId: string;
  mint: string;
  /** 0 = trading on the curve; anything else = migrating / migrated. */
  status: number;
  /** Platform fee accrued on this pool and not yet claimed (lamports). */
  platformFeeLamports: bigint;
  /** SOL raised so far vs the graduation target (lamports). */
  raisedLamports: bigint;
  targetLamports: bigint;
}

export interface BuyQuote {
  lamportsIn: bigint;
  tokensOut: bigint;
  priceImpactBps: number;
}

const toBN = (v: bigint) => new BN(v.toString());
const toBig = (v: BN) => BigInt(v.toString());

/**
 * Thin wrapper over Raydium's LaunchLab + CPMM modules: everything the
 * platform needs to launch subjects, claim fees and buy back.
 */
export class LaunchLab {
  private constructor(
    private readonly raydium: Raydium,
    private readonly opts: LaunchLabOptions,
  ) {}

  static async create(opts: LaunchLabOptions): Promise<LaunchLab> {
    const raydium = await Raydium.load({
      connection: opts.connection,
      owner: opts.owner,
      cluster: opts.cluster,
      disableFeatureCheck: true,
      disableLoadToken: true,
      blockhashCommitment: "confirmed",
    });
    return new LaunchLab(raydium, opts);
  }

  get programId(): PublicKey {
    return this.opts.cluster === "mainnet" ? LAUNCHPAD_PROGRAM : DEV_LAUNCHPAD_PROGRAM;
  }

  /** Global LaunchLab config for SOL-quoted constant-product curves. */
  get solConfigId(): PublicKey {
    return getPdaLaunchpadConfigId(this.programId, NATIVE_MINT, 0, 0).publicKey;
  }

  poolIdForMint(mint: PublicKey): PublicKey {
    return getPdaLaunchpadPoolId(this.programId, mint, NATIVE_MINT).publicKey;
  }

  // ------------------------------------------------------------------ platform

  /**
   * Create this platform's LaunchLab config. One-off, run from the
   * create-platform script. Creator fee is 0: all fees are taken as the
   * platform fee, which is claimable per pool so it can be attributed to
   * each subject's treasury.
   */
  async createPlatform(p: {
    name: string;
    web: string;
    img: string;
    /** Platform fee in 1e-6 units (10_000 = 1%). */
    feeRate: number;
    claimFeeWallet: PublicKey;
    lockNftWallet: PublicKey;
    cpConfigId: PublicKey;
  }): Promise<{ signature: string; platformId: string }> {
    const owner = this.opts.owner.publicKey;
    const { transaction, signers, extInfo } = await this.raydium.launchpad.createPlatformConfig({
      programId: this.programId,
      platformAdmin: owner,
      platformClaimFeeWallet: p.claimFeeWallet,
      platformLockNftWallet: p.lockNftWallet,
      platformVestingWallet: owner,
      cpConfigId: p.cpConfigId,
      // After Raydium's 2026-08-17 upgrade creatorScale must be 0.
      migrateCpLockNftScale: { platformScale: new BN(900_000), creatorScale: new BN(0), burnScale: new BN(100_000) },
      transferFeeExtensionAuth: owner,
      creatorFeeRate: new BN(0),
      feeRate: new BN(p.feeRate),
      name: p.name,
      web: p.web,
      img: p.img,
      txVersion: TxVersion.V0,
    });
    const signature = await this.signAndSend(transaction, signers);
    const platformId = String((extInfo as { platformId?: PublicKey }).platformId ?? "");
    return { signature, platformId };
  }

  /**
   * Route post-graduation CPMM creator fees to a platform-controlled wallet,
   * so they keep flowing into the subject treasuries after migration.
   */
  async setCpCreator(platformId: PublicKey, wallet: PublicKey): Promise<string> {
    const { transaction, signers } = await this.raydium.launchpad.updatePlatformConfig({
      programId: this.programId,
      platformAdmin: this.opts.owner.publicKey,
      platformId,
      updateInfo: { type: "updatePlatformCpCreator", value: wallet },
      txVersion: TxVersion.V0,
    });
    return this.signAndSend(transaction, signers);
  }

  // ------------------------------------------------------------------ launch

  /** Launch one subject token on this platform's curve. */
  async launch(p: {
    platformId: PublicKey;
    name: string;
    symbol: string;
    uri: string;
    /** Optional initial buy by the platform, in lamports. */
    initialBuyLamports?: bigint;
  }): Promise<{ signature: string; mint: string; poolId: string }> {
    const mint = Keypair.generate();
    const { transactions, signers } = await this.raydium.launchpad.createLaunchpad({
      programId: this.programId,
      platformId: p.platformId,
      mintA: mint.publicKey,
      decimals: 6,
      name: p.name,
      symbol: p.symbol,
      uri: p.uri,
      migrateType: "cpmm",
      configId: this.solConfigId,
      buyAmount: toBN(p.initialBuyLamports ?? 0n),
      createOnly: (p.initialBuyLamports ?? 0n) === 0n,
      extraSigners: [mint],
      txVersion: TxVersion.V0,
    });
    let signature = "";
    for (let i = 0; i < transactions.length; i++) {
      signature = await this.signAndSend(transactions[i]!, signers[i] ?? [], false);
    }
    return { signature, mint: mint.publicKey.toBase58(), poolId: this.poolIdForMint(mint.publicKey).toBase58() };
  }

  // ------------------------------------------------------------------ state

  async poolState(poolId: PublicKey): Promise<PoolState> {
    const info = await this.raydium.launchpad.getRpcPoolInfo({ poolId });
    return {
      poolId: poolId.toBase58(),
      mint: info.mintA.toBase58(),
      status: info.status,
      platformFeeLamports: toBig(info.platformFee),
      raisedLamports: toBig(info.realB),
      targetLamports: toBig(info.totalFundRaisingB),
    };
  }

  // ------------------------------------------------------------------ fees

  /** Claim this pool's accrued platform fee to the platform claim wallet. */
  async claimPlatformFee(platformId: PublicKey, poolId: PublicKey, claimWallet: PublicKey): Promise<{ signature: string; lamports: bigint } | null> {
    const before = await this.poolState(poolId);
    if (before.platformFeeLamports === 0n) return null;
    const { transaction, signers } = await this.raydium.launchpad.claimPlatformFee({
      programId: this.programId,
      platformId,
      poolId,
      platformClaimFeeWallet: claimWallet,
      txVersion: TxVersion.V0,
    });
    const signature = await this.signAndSend(transaction, signers, false);
    return { signature, lamports: before.platformFeeLamports };
  }

  /** Collect accrued CPMM creator fees on a graduated pool. Returns lamports collected. */
  async collectCpmmCreatorFee(cpmmPoolId: string): Promise<{ signature: string; lamports: bigint } | null> {
    const { poolInfo, poolKeys, rpcData } = await this.raydium.cpmm.getPoolInfoFromRpc(cpmmPoolId);
    const solIsA = poolInfo.mintA.address === NATIVE_MINT.toBase58();
    const rd = rpcData as unknown as { creatorFeesMintA?: BN; creatorFeesMintB?: BN };
    const pending = toBig((solIsA ? rd.creatorFeesMintA : rd.creatorFeesMintB) ?? new BN(0));
    if (pending === 0n) return null;
    const { transaction, signers } = await this.raydium.cpmm.collectCreatorFees({
      poolInfo,
      poolKeys,
      txVersion: TxVersion.V0,
    });
    const signature = await this.signAndSend(transaction, signers, false);
    return { signature, lamports: pending };
  }

  // ------------------------------------------------------------------ buybacks

  /** Quote a SOL -> token buy on the bonding curve, with price impact. */
  async quoteCurveBuy(poolId: PublicKey, lamports: bigint): Promise<BuyQuote> {
    const pool = await this.raydium.launchpad.getRpcPoolInfo({ poolId });
    const platform = await this.platformFeeRate(pool.platformId);
    const slot = await this.opts.connection.getSlot();
    const quote = async (amountB: bigint) =>
      Curve.buyExactIn({
        poolInfo: pool,
        amountB: toBN(amountB),
        protocolFeeRate: pool.configInfo.tradeFeeRate,
        platformFeeRate: platform,
        curveType: pool.configInfo.curveType,
        shareFeeRate: new BN(0),
        creatorFeeRate: new BN(0),
        transferFeeConfigA: undefined,
        slot,
      });
    // Spot reference: a tiny buy. Impact = how much worse the real fill is.
    const probe = 10_000n;
    const spot = (await quote(probe)).amountA.amount;
    const real = (await quote(lamports)).amountA.amount;
    const spotRate = Number(toBig(spot)) / Number(probe);
    const realRate = Number(toBig(real)) / Number(lamports);
    const impact = spotRate > 0 ? Math.max(0, (1 - realRate / spotRate) * 10_000) : Infinity;
    return { lamportsIn: lamports, tokensOut: toBig(real), priceImpactBps: Math.round(impact) };
  }

  /** Buy on the bonding curve (pre-graduation). */
  async buyOnCurve(mint: PublicKey, lamports: bigint, slippageBps: number): Promise<string> {
    const { transaction, signers } = await this.raydium.launchpad.buyToken({
      programId: this.programId,
      mintA: mint,
      buyAmount: toBN(lamports),
      slippage: new BN(slippageBps),
      txVersion: TxVersion.V0,
      ...(await this.tipConfig()),
    });
    return this.signAndSend(transaction, signers);
  }

  /** Quote + buy on the graduated CPMM pool. */
  async quoteCpmmBuy(cpmmPoolId: string, lamports: bigint, slippageBps: number) {
    const { poolInfo, poolKeys, rpcData } = await this.raydium.cpmm.getPoolInfoFromRpc(cpmmPoolId);
    const solIsA = poolInfo.mintA.address === NATIVE_MINT.toBase58();
    const outputMint = solIsA ? poolInfo.mintB.address : poolInfo.mintA.address;
    const swap = this.raydium.cpmm.computeSwapAmount({
      pool: rpcData as never,
      amountIn: toBN(lamports),
      outputMint,
      slippage: slippageBps / 10_000,
    });
    return {
      quote: {
        lamportsIn: lamports,
        tokensOut: toBig(swap.amountOut),
        priceImpactBps: Math.round(Number(swap.priceImpact) * 10_000),
      } satisfies BuyQuote,
      poolInfo,
      poolKeys,
      solIsA,
      swap,
    };
  }

  async buyOnCpmm(cpmmPoolId: string, lamports: bigint, slippageBps: number): Promise<string> {
    const q = await this.quoteCpmmBuy(cpmmPoolId, lamports, slippageBps);
    const { transaction, signers } = await this.raydium.cpmm.swap({
      poolInfo: q.poolInfo as ApiV3PoolInfoStandardItemCpmm,
      poolKeys: q.poolKeys,
      inputAmount: toBN(lamports),
      swapResult: { inputAmount: toBN(lamports), outputAmount: q.swap.amountOut },
      baseIn: q.solIsA,
      slippage: slippageBps / 10_000,
      txVersion: TxVersion.V0,
      ...(await this.tipConfig()),
    });
    return this.signAndSend(transaction, signers);
  }

  /** Find the CPMM pool a graduated token migrated into. */
  async findCpmmPool(mint: string): Promise<string | null> {
    const res = await this.raydium.api.fetchPoolByMints({ mint1: NATIVE_MINT.toBase58(), mint2: mint });
    const pool = res.data.find((p) => p.type === "Standard" && p.programId);
    return pool?.id ?? null;
  }

  // ------------------------------------------------------------------ internals

  private feeRateCache = new Map<string, BN>();
  private async platformFeeRate(platformId: PublicKey): Promise<BN> {
    const key = platformId.toBase58();
    const hit = this.feeRateCache.get(key);
    if (hit) return hit;
    const acc = await this.opts.connection.getAccountInfo(platformId);
    if (!acc) throw new Error(`platform ${key} not found`);
    const { PlatformConfig } = await import("@raydium-io/raydium-sdk-v2");
    const rate = PlatformConfig.decode(acc.data).feeRate;
    this.feeRateCache.set(key, rate);
    return rate;
  }

  private async tipConfig(): Promise<{ txTipConfig?: { address: PublicKey; amount: BN } }> {
    if (!this.opts.jito || this.opts.cluster !== "mainnet") return {};
    return {
      txTipConfig: {
        address: await randomTipAccount(this.opts.jito.blockEngineUrl),
        amount: toBN(this.opts.jito.tipLamports),
      },
    };
  }

  /**
   * Sign with the owner (plus any extra signers) and send. Buybacks go
   * through Jito when configured; admin txs go through the normal RPC.
   */
  private async signAndSend(
    tx: VersionedTransaction | Transaction,
    extraSigners: { publicKey: PublicKey; secretKey: Uint8Array }[],
    private_ = true,
  ): Promise<string> {
    const signers = [this.opts.owner, ...(extraSigners as Keypair[])];
    if (tx instanceof VersionedTransaction) tx.sign(signers);
    else tx.partialSign(...signers);
    const usePrivate = private_ && this.opts.jito && this.opts.cluster === "mainnet";
    const signature = usePrivate
      ? await sendViaJito(this.opts.jito!.blockEngineUrl, tx)
      : await this.opts.connection.sendRawTransaction(tx.serialize(), { skipPreflight: false, maxRetries: 3 });
    const ok = await confirm(this.opts.connection, signature);
    if (!ok) throw new Error(`transaction ${signature} failed or timed out`);
    return signature;
  }
}
