import {
  CREATE_CPMM_POOL_FEE_ACC,
  CREATE_CPMM_POOL_PROGRAM,
  DEVNET_PROGRAM_ID,
  FeeOn,
  Percent,
  Raydium,
  TxVersion,
  getCpmmPdaAmmConfigId,
  type ApiCpmmConfigInfo,
  type ApiV3PoolInfoStandardItemCpmm,
  type CpmmKeys,
} from "@raydium-io/raydium-sdk-v2";
import {
  AuthorityType,
  MINT_SIZE,
  NATIVE_MINT,
  TOKEN_PROGRAM_ID,
  createAssociatedTokenAccountIdempotentInstruction,
  createInitializeMint2Instruction,
  createMintToInstruction,
  createSetAuthorityInstruction,
  getAssociatedTokenAddressSync,
  getMinimumBalanceForRentExemptMint,
} from "@solana/spl-token";
import {
  Keypair,
  PublicKey,
  SystemProgram,
  Transaction,
  VersionedTransaction,
  sendAndConfirmTransaction,
  type Connection,
} from "@solana/web3.js";
import { createCreateMetadataAccountV3Instruction, PROGRAM_ID as METADATA_PROGRAM } from "@metaplex-foundation/mpl-token-metadata";
import BN from "bn.js";
import { confirm, randomTipAccount, sendViaJito } from "./solana.js";

const toBN = (v: bigint) => new BN(v.toString());
const toBig = (v: BN | number | string) => BigInt(v.toString());

export interface FundPoolOptions {
  connection: Connection;
  owner: Keypair;
  cluster: "mainnet" | "devnet";
  jito?: { blockEngineUrl: string; tipLamports: bigint };
}

export interface FundPoolState {
  poolId: string;
  mint: string;
  solIsA: boolean;
  solReserve: bigint;
  tokenReserve: bigint;
  /** Spot price: SOL per whole token. */
  priceSol: number;
  decimals: number;
  /** Creator fee accrued in SOL and not yet collected (lamports). */
  pendingCreatorFeeLamports: bigint;
  lpSupply: bigint;
  /** Total trade fee rate in bps (Raydium trade fee + creator fee). */
  totalFeeBps: number;
}

/**
 * Everything the fund needs from Raydium CPMM: create the token, seed a
 * pool whose 1.75% creator fee is paid in SOL, lock the liquidity forever,
 * collect fees, deepen the pool and read its state.
 */
export class FundPool {
  private constructor(
    private readonly raydium: Raydium,
    private readonly opts: FundPoolOptions,
  ) {}

  static async create(opts: FundPoolOptions): Promise<FundPool> {
    const raydium = await Raydium.load({
      connection: opts.connection,
      owner: opts.owner,
      cluster: opts.cluster,
      disableFeatureCheck: true,
      disableLoadToken: true,
      blockhashCommitment: "confirmed",
    });
    return new FundPool(raydium, opts);
  }

  get programId(): PublicKey {
    return this.opts.cluster === "mainnet" ? CREATE_CPMM_POOL_PROGRAM : DEVNET_PROGRAM_ID.CREATE_CPMM_POOL_PROGRAM;
  }

  get poolFeeAccount(): PublicKey {
    return this.opts.cluster === "mainnet" ? CREATE_CPMM_POOL_FEE_ACC : DEVNET_PROGRAM_ID.CREATE_CPMM_POOL_FEE_ACC;
  }

  /** The published CPMM fee config with this index (24 = 0.25% + 1.75% creator). */
  async feeConfig(index: number): Promise<ApiCpmmConfigInfo> {
    const all = await this.raydium.api.getCpmmConfigs();
    const cfg = all.find((c) => c.index === index);
    if (!cfg) throw new Error(`CPMM config index ${index} not found (have ${all.map((c) => c.index).join(",")})`);
    if (this.opts.cluster === "devnet") cfg.id = getCpmmPdaAmmConfigId(this.programId, cfg.index).publicKey.toBase58();
    return cfg;
  }

  // ------------------------------------------------------------------ token

  /**
   * Mint the whole supply to the owner, attach metadata, then revoke the
   * mint and freeze authorities so supply can only ever go down (burns).
   */
  async createToken(p: { name: string; symbol: string; uri: string; decimals: number; supply: bigint }): Promise<{ mint: string; signature: string }> {
    const conn = this.opts.connection;
    const owner = this.opts.owner;
    const mint = Keypair.generate();
    const ata = getAssociatedTokenAddressSync(mint.publicKey, owner.publicKey);
    const [metadata] = PublicKey.findProgramAddressSync(
      [Buffer.from("metadata"), METADATA_PROGRAM.toBuffer(), mint.publicKey.toBuffer()],
      METADATA_PROGRAM,
    );
    const rent = await getMinimumBalanceForRentExemptMint(conn);
    const tx = new Transaction().add(
      SystemProgram.createAccount({ fromPubkey: owner.publicKey, newAccountPubkey: mint.publicKey, space: MINT_SIZE, lamports: rent, programId: TOKEN_PROGRAM_ID }),
      createInitializeMint2Instruction(mint.publicKey, p.decimals, owner.publicKey, owner.publicKey),
      createAssociatedTokenAccountIdempotentInstruction(owner.publicKey, ata, owner.publicKey, mint.publicKey),
      createMintToInstruction(mint.publicKey, ata, owner.publicKey, p.supply),
      createCreateMetadataAccountV3Instruction(
        { metadata, mint: mint.publicKey, mintAuthority: owner.publicKey, payer: owner.publicKey, updateAuthority: owner.publicKey },
        {
          createMetadataAccountArgsV3: {
            data: { name: p.name, symbol: p.symbol, uri: p.uri, sellerFeeBasisPoints: 0, creators: null, collection: null, uses: null },
            isMutable: true,
            collectionDetails: null,
          },
        },
      ),
      createSetAuthorityInstruction(mint.publicKey, owner.publicKey, AuthorityType.MintTokens, null),
      createSetAuthorityInstruction(mint.publicKey, owner.publicKey, AuthorityType.FreezeAccount, null),
    );
    const signature = await sendAndConfirmTransaction(conn, tx, [owner, mint], { commitment: "confirmed" });
    return { mint: mint.publicKey.toBase58(), signature };
  }

  // ------------------------------------------------------------------ pool

  /**
   * Create the SOL / token pool and seed it. The creator fee is set to be
   * taken in SOL on both buys and sells, so fees never need selling.
   */
  async createPool(p: { mint: string; decimals: number; tokenAmount: bigint; lamports: bigint; configIndex: number }): Promise<{ poolId: string; lpMint: string; signature: string }> {
    const feeConfig = await this.feeConfig(p.configIndex);
    // Raydium orders the pair by mint address; FeeOn refers to that order.
    const mintToken = new PublicKey(p.mint);
    const solFirst = Buffer.compare(NATIVE_MINT.toBuffer(), mintToken.toBuffer()) < 0;
    const sol = { address: NATIVE_MINT.toBase58(), decimals: 9, programId: TOKEN_PROGRAM_ID.toBase58() };
    const tok = { address: p.mint, decimals: p.decimals, programId: TOKEN_PROGRAM_ID.toBase58() };
    const { transaction, signers, extInfo } = await this.raydium.cpmm.createPool({
      programId: this.programId,
      poolFeeAccount: this.poolFeeAccount,
      mintA: solFirst ? sol : tok,
      mintB: solFirst ? tok : sol,
      mintAAmount: toBN(solFirst ? p.lamports : p.tokenAmount),
      mintBAmount: toBN(solFirst ? p.tokenAmount : p.lamports),
      startTime: new BN(0),
      feeConfig,
      associatedOnly: false,
      ownerInfo: { useSOLBalance: true },
      creatorFeeOn: solFirst ? FeeOn.OnlyTokenA : FeeOn.OnlyTokenB,
      txVersion: TxVersion.V0,
    });
    const signature = await this.signAndSend(transaction, signers, false);
    return { poolId: extInfo.address.poolId.toBase58(), lpMint: extInfo.address.lpMint.toBase58(), signature };
  }

  /**
   * Lock every LP token the owner holds for this pool, forever. Raydium
   * mints a fee-key NFT that can still harvest the LP's share of fees.
   */
  async lockAllLp(poolId: string): Promise<{ lpLocked: bigint; nftMint: string; signature: string } | null> {
    const { poolInfo, poolKeys } = await this.raydium.cpmm.getPoolInfoFromRpc(poolId);
    const lpMint = new PublicKey(poolInfo.lpMint.address);
    const ata = getAssociatedTokenAddressSync(lpMint, this.opts.owner.publicKey);
    const bal = await this.opts.connection.getTokenAccountBalance(ata).catch(() => null);
    const lp = bal ? BigInt(bal.value.amount) : 0n;
    if (lp === 0n) return null;
    const { transaction, extInfo } = await this.raydium.cpmm.lockLp({
      poolInfo,
      poolKeys,
      lpAmount: toBN(lp),
      withMetadata: true,
      txVersion: TxVersion.V0,
    });
    const tx = transaction as unknown as VersionedTransaction;
    const signature = await this.signAndSend(tx, [], false);
    return { lpLocked: lp, nftMint: extInfo.nftMint.toBase58(), signature };
  }

  async state(poolId: string): Promise<FundPoolState> {
    const { poolInfo, rpcData } = await this.raydium.cpmm.getPoolInfoFromRpc(poolId);
    const solIsA = poolInfo.mintA.address === NATIVE_MINT.toBase58();
    const rd = rpcData as unknown as {
      baseReserve: BN; quoteReserve: BN; lpAmount: BN; creatorFeesMintA?: BN; creatorFeesMintB?: BN;
      configInfo?: { tradeFeeRate: BN; creatorFeeRate?: BN };
    };
    const solReserve = toBig(solIsA ? rd.baseReserve : rd.quoteReserve);
    const tokenReserve = toBig(solIsA ? rd.quoteReserve : rd.baseReserve);
    const decimals = solIsA ? poolInfo.mintB.decimals : poolInfo.mintA.decimals;
    const priceSol = tokenReserve > 0n ? (Number(solReserve) / 1e9) / (Number(tokenReserve) / 10 ** decimals) : 0;
    const tradeFee = rd.configInfo ? Number(rd.configInfo.tradeFeeRate.toString()) : 2500;
    const creatorFee = rd.configInfo?.creatorFeeRate ? Number(rd.configInfo.creatorFeeRate.toString()) : 0;
    return {
      poolId,
      mint: solIsA ? poolInfo.mintB.address : poolInfo.mintA.address,
      solIsA,
      solReserve,
      tokenReserve,
      priceSol,
      decimals,
      pendingCreatorFeeLamports: toBig((solIsA ? rd.creatorFeesMintA : rd.creatorFeesMintB) ?? new BN(0)),
      lpSupply: toBig(rd.lpAmount ?? new BN(0)),
      totalFeeBps: Math.round((tradeFee + creatorFee) / 100),
    };
  }

  // ------------------------------------------------------------------ fees

  /** Collect the 1.75% creator fee (SOL) to the owner. */
  async collectCreatorFee(poolId: string): Promise<{ lamports: bigint; signature: string } | null> {
    const st = await this.state(poolId);
    if (st.pendingCreatorFeeLamports === 0n) return null;
    const { poolInfo, poolKeys } = await this.raydium.cpmm.getPoolInfoFromRpc(poolId);
    const { transaction, signers } = await this.raydium.cpmm.collectCreatorFees({ poolInfo, poolKeys, txVersion: TxVersion.V0 });
    const signature = await this.signAndSend(transaction, signers, false);
    return { lamports: st.pendingCreatorFeeLamports, signature };
  }

  /**
   * Harvest the LP-fee share of every locked position we hold in this pool.
   * Returns the SOL received (token side is left in the wallet for burning).
   */
  async harvestLockedLp(poolId: string): Promise<{ lamports: bigint; signatures: string[] }> {
    const locks = (await this.raydium.cpmm.fetchCpmmLockBalances()).filter((l) => l.poolInfo.id === poolId);
    const signatures: string[] = [];
    const before = await this.opts.connection.getBalance(this.opts.owner.publicKey);
    for (const l of locks) {
      const lpFee = Math.floor(l.positionInfo.unclaimedFee.lp * 10 ** l.poolInfo.lpMint.decimals);
      if (lpFee <= 0) continue;
      const { poolInfo, poolKeys } = await this.raydium.cpmm.getPoolInfoFromRpc(poolId);
      const { transaction } = await this.raydium.cpmm.harvestLockLp({
        poolInfo, poolKeys, nftMint: l.nftMint, lpFeeAmount: new BN(lpFee), closeWsol: true, txVersion: TxVersion.V0,
      });
      signatures.push(await this.signAndSend(transaction as unknown as VersionedTransaction, [], false));
    }
    const after = await this.opts.connection.getBalance(this.opts.owner.publicKey);
    return { lamports: BigInt(Math.max(0, after - before)), signatures };
  }

  // ------------------------------------------------------------------ swaps

  async quoteBuy(poolId: string, lamports: bigint, slippageBps: number) {
    const { poolInfo, poolKeys, rpcData } = await this.raydium.cpmm.getPoolInfoFromRpc(poolId);
    const solIsA = poolInfo.mintA.address === NATIVE_MINT.toBase58();
    const outputMint = solIsA ? poolInfo.mintB.address : poolInfo.mintA.address;
    const swap = this.raydium.cpmm.computeSwapAmount({ pool: rpcData as never, amountIn: toBN(lamports), outputMint, slippage: slippageBps / 10_000 });
    return {
      tokensOut: toBig(swap.amountOut),
      priceImpactBps: Math.round(Number(swap.priceImpact) * 10_000),
      poolInfo, poolKeys, solIsA, swap,
    };
  }

  async buy(poolId: string, lamports: bigint, slippageBps: number, private_ = true): Promise<{ signature: string; tokensOut: bigint }> {
    const q = await this.quoteBuy(poolId, lamports, slippageBps);
    const { transaction, signers } = await this.raydium.cpmm.swap({
      poolInfo: q.poolInfo as ApiV3PoolInfoStandardItemCpmm,
      poolKeys: q.poolKeys,
      inputAmount: toBN(lamports),
      swapResult: { inputAmount: toBN(lamports), outputAmount: q.swap.amountOut },
      baseIn: q.solIsA,
      slippage: slippageBps / 10_000,
      txVersion: TxVersion.V0,
      ...(private_ ? await this.tipConfig() : {}),
    });
    const signature = await this.signAndSend(transaction, signers, private_);
    return { signature, tokensOut: q.tokensOut };
  }

  /**
   * Deposit SOL + tokens (the SOL side is `lamports`; the token side is
   * computed by the pool ratio) and lock the LP received.
   */
  async addAndLock(poolId: string, lamports: bigint, slippageBps: number): Promise<{ signature: string; lockSignature: string | null; lpLocked: bigint; nftMint: string | null }> {
    const { poolInfo, poolKeys } = await this.raydium.cpmm.getPoolInfoFromRpc(poolId);
    const solIsA = poolInfo.mintA.address === NATIVE_MINT.toBase58();
    const { transaction, signers } = await this.raydium.cpmm.addLiquidity({
      poolInfo,
      poolKeys: poolKeys as CpmmKeys,
      inputAmount: toBN(lamports),
      baseIn: solIsA,
      slippage: new Percent(slippageBps, 10_000),
      txVersion: TxVersion.V0,
    });
    const signature = await this.signAndSend(transaction, signers, false);
    const lock = await this.lockAllLp(poolId);
    return { signature, lockSignature: lock?.signature ?? null, lpLocked: lock?.lpLocked ?? 0n, nftMint: lock?.nftMint ?? null };
  }

  /** Token balance the owner holds (raw units). */
  async tokenBalance(mint: string): Promise<bigint> {
    const ata = getAssociatedTokenAddressSync(new PublicKey(mint), this.opts.owner.publicKey);
    const bal = await this.opts.connection.getTokenAccountBalance(ata).catch(() => null);
    return bal ? BigInt(bal.value.amount) : 0n;
  }

  // ------------------------------------------------------------------ internals

  private async tipConfig(): Promise<{ txTipConfig?: { address: PublicKey; amount: BN } }> {
    if (!this.opts.jito || this.opts.cluster !== "mainnet") return {};
    return { txTipConfig: { address: await randomTipAccount(this.opts.jito.blockEngineUrl), amount: toBN(this.opts.jito.tipLamports) } };
  }

  private async signAndSend(
    tx: VersionedTransaction | Transaction,
    extraSigners: { publicKey: PublicKey; secretKey: Uint8Array }[],
    private_: boolean,
  ): Promise<string> {
    const signers = [this.opts.owner, ...(extraSigners as Keypair[])];
    if (tx instanceof VersionedTransaction) tx.sign(signers);
    else tx.partialSign(...signers);
    const usePrivate = private_ && this.opts.jito && this.opts.cluster === "mainnet";
    const signature = usePrivate
      ? await sendViaJito(this.opts.jito!.blockEngineUrl, tx)
      : await this.opts.connection.sendRawTransaction(tx.serialize(), { skipPreflight: false, maxRetries: 3 });
    if (!(await confirm(this.opts.connection, signature))) throw new Error(`transaction ${signature} failed or timed out`);
    return signature;
  }
}
