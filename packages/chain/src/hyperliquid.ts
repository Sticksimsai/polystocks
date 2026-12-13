import { ExchangeClient, HttpTransport, InfoClient } from "@nktkas/hyperliquid";
import { SymbolConverter, formatPrice, formatSize } from "@nktkas/hyperliquid/utils";
import { privateKeyToAccount } from "viem/accounts";

export interface HlPosition {
  coin: string;
  /** Signed size: + long, - short. */
  size: number;
  entryPx: number;
  positionValueUsd: number;
  unrealisedPnlUsd: number;
}

export interface HlFill {
  coin: string;
  size: number;
  avgPx: number;
  oid: number;
  /** Set when the order reduced/closed a position. */
  realisedPnlUsd: number | null;
}

/** Aggressive IOC orders cross the book by this much to fill like a market order. */
const MARKET_SLIPPAGE = 0.01;

/**
 * Hyperliquid venue. Trades with an *agent* (API) key, which Hyperliquid
 * lets place orders but never withdraw. Each subject trades in its own
 * sub-account so treasuries stay separate and PnL is attributable.
 */
export class Hyperliquid {
  readonly info: InfoClient;
  private readonly exchange: ExchangeClient | null;
  private converter: SymbolConverter | null = null;

  constructor(opts: { agentPrivateKey?: string; testnet: boolean }) {
    const transport = new HttpTransport({ isTestnet: opts.testnet });
    this.info = new InfoClient({ transport });
    this.exchange = opts.agentPrivateKey
      ? new ExchangeClient({ transport, wallet: privateKeyToAccount(opts.agentPrivateKey as `0x${string}`) })
      : null;
    this.transport = transport;
  }
  private readonly transport: HttpTransport;

  private async symbols(): Promise<SymbolConverter> {
    // Builder dexs (e.g. equity perps such as "xyz:TSLA") are included.
    this.converter ??= await SymbolConverter.create({ transport: this.transport, dexs: true });
    return this.converter;
  }

  /** Mid price for a coin, including builder-dex coins ("dex:COIN"). */
  async mid(coin: string): Promise<number> {
    const dex = coin.includes(":") ? coin.split(":")[0] : undefined;
    const mids = (await this.info.allMids(dex ? { dex } : {})) as Record<string, string>;
    const px = mids[coin];
    if (!px) throw new Error(`no mid price for ${coin}`);
    return Number(px);
  }

  async equityUsd(account: string): Promise<number> {
    const s = await this.info.clearinghouseState({ user: account as `0x${string}` });
    return Number(s.marginSummary.accountValue);
  }

  async positions(account: string): Promise<HlPosition[]> {
    const s = await this.info.clearinghouseState({ user: account as `0x${string}` });
    return s.assetPositions.map((ap) => ({
      coin: ap.position.coin,
      size: Number(ap.position.szi),
      entryPx: Number(ap.position.entryPx),
      positionValueUsd: Number(ap.position.positionValue),
      unrealisedPnlUsd: Number(ap.position.unrealizedPnl),
    }));
  }

  /** Open or add to a position for `notionalUsd` at up to `leverage`. */
  async open(p: { account: string; coin: string; isLong: boolean; notionalUsd: number; leverage: number }): Promise<HlFill> {
    const ex = this.requireExchange();
    const sym = await this.symbols();
    const asset = sym.getAssetId(p.coin);
    const szDecimals = sym.getSzDecimals(p.coin);
    if (asset === undefined || szDecimals === undefined) throw new Error(`unknown market ${p.coin}`);

    const vault = { vaultAddress: p.account as `0x${string}` };
    await ex.updateLeverage({ asset, isCross: false, leverage: p.leverage }, vault);

    const mid = await this.mid(p.coin);
    const px = p.isLong ? mid * (1 + MARKET_SLIPPAGE) : mid * (1 - MARKET_SLIPPAGE);
    const size = p.notionalUsd / mid;
    const res = await ex.order(
      {
        orders: [{
          a: asset,
          b: p.isLong,
          p: formatPrice(px, szDecimals),
          s: formatSize(size, szDecimals),
          r: false,
          t: { limit: { tif: "Ioc" } },
        }],
        grouping: "na",
      },
      vault,
    );
    return this.parseFill(p.coin, res.response.data.statuses[0], null);
  }

  /** Close the whole position in `coin` with a reduce-only IOC. */
  async close(p: { account: string; coin: string }): Promise<HlFill> {
    const ex = this.requireExchange();
    const sym = await this.symbols();
    const asset = sym.getAssetId(p.coin);
    const szDecimals = sym.getSzDecimals(p.coin);
    if (asset === undefined || szDecimals === undefined) throw new Error(`unknown market ${p.coin}`);

    const pos = (await this.positions(p.account)).find((x) => x.coin === p.coin);
    if (!pos || pos.size === 0) throw new Error(`no open ${p.coin} position`);
    const isLong = pos.size > 0;
    const mid = await this.mid(p.coin);
    const px = isLong ? mid * (1 - MARKET_SLIPPAGE) : mid * (1 + MARKET_SLIPPAGE);
    const res = await ex.order(
      {
        orders: [{
          a: asset,
          b: !isLong,
          p: formatPrice(px, szDecimals),
          s: formatSize(Math.abs(pos.size), szDecimals),
          r: true,
          t: { limit: { tif: "Ioc" } },
        }],
        grouping: "na",
      },
      { vaultAddress: p.account as `0x${string}` },
    );
    return this.parseFill(p.coin, res.response.data.statuses[0], pos);
  }

  private parseFill(coin: string, status: unknown, closing: HlPosition | null): HlFill {
    const s = status as { filled?: { totalSz: string; avgPx: string; oid: number }; error?: string } | string | undefined;
    if (!s || typeof s === "string" || !s.filled) {
      const why = typeof s === "object" && s?.error ? s.error : JSON.stringify(s);
      throw new Error(`order for ${coin} did not fill: ${why}`);
    }
    const size = Number(s.filled.totalSz);
    const avgPx = Number(s.filled.avgPx);
    let realisedPnlUsd: number | null = null;
    if (closing) {
      const dir = closing.size > 0 ? 1 : -1;
      realisedPnlUsd = (avgPx - closing.entryPx) * size * dir;
    }
    return { coin, size, avgPx, oid: s.filled.oid, realisedPnlUsd };
  }

  private requireExchange(): ExchangeClient {
    if (!this.exchange) throw new Error("HL_AGENT_PRIVATE_KEY not set: trading disabled");
    return this.exchange;
  }
}

/**
 * Master-account operations: sub-accounts and moving money. Only the
 * rebalancer and the one-off setup scripts use this. The AI and the
 * executor never see the master key.
 */
export class HyperliquidTreasury {
  private readonly ex: ExchangeClient;
  readonly info: InfoClient;
  readonly address: `0x${string}`;
  private readonly transport: HttpTransport;
  private converter: SymbolConverter | null = null;

  constructor(opts: { masterPrivateKey: string; testnet: boolean }) {
    this.transport = new HttpTransport({ isTestnet: opts.testnet });
    const wallet = privateKeyToAccount(opts.masterPrivateKey as `0x${string}`);
    this.address = wallet.address;
    this.ex = new ExchangeClient({ transport: this.transport, wallet });
    this.info = new InfoClient({ transport: this.transport });
  }

  async createSubAccount(name: string): Promise<string> {
    const res = await this.ex.createSubAccount({ name: name.slice(0, 16) });
    return String(res.response.data);
  }

  /** Move USDC (perp balance) between master and a subject sub-account. */
  async moveToSub(sub: string, usd: number, toSub: boolean): Promise<void> {
    await this.ex.subAccountTransfer({
      subAccountUser: sub as `0x${string}`,
      isDeposit: toSub,
      usd: Math.floor(usd * 1_000_000),
    });
  }

  /** Move USDC between master spot and master perp balances. */
  async classTransfer(usd: number, toPerp: boolean): Promise<void> {
    await this.ex.usdClassTransfer({ amount: usd.toFixed(2), toPerp });
  }

  async spotBalance(coin: string): Promise<number> {
    const s = await this.info.spotClearinghouseState({ user: this.address });
    const b = s.balances.find((x) => x.coin === coin);
    return b ? Number(b.total) - Number(b.hold) : 0;
  }

  async perpWithdrawableUsd(): Promise<number> {
    const s = await this.info.clearinghouseState({ user: this.address });
    return Number(s.withdrawable);
  }

  /** Market-ish spot order via IOC (e.g. pair "USOL/USDC"). `size` in base units. */
  async spotIoc(pair: string, isBuy: boolean, size: number): Promise<{ filled: number; avgPx: number }> {
    this.converter ??= await SymbolConverter.create({ transport: this.transport });
    const asset = this.converter.getAssetId(pair);
    const szDecimals = this.converter.getSzDecimals(pair);
    if (asset === undefined || szDecimals === undefined) throw new Error(`unknown spot pair ${pair}`);
    const mids = (await this.info.allMids()) as Record<string, string>;
    const mid = Number(mids[`@${asset - 10_000}`] ?? mids[pair]);
    if (!mid) throw new Error(`no mid for ${pair}`);
    const px = isBuy ? mid * 1.01 : mid * 0.99;
    const res = await this.ex.order({
      orders: [{
        a: asset,
        b: isBuy,
        p: formatPrice(px, szDecimals, "spot"),
        s: formatSize(size, szDecimals),
        r: false,
        t: { limit: { tif: "Ioc" } },
      }],
      grouping: "na",
    });
    const st = res.response.data.statuses[0] as { filled?: { totalSz: string; avgPx: string } } | string;
    if (typeof st === "string" || !st.filled) throw new Error(`spot order ${pair} did not fill`);
    return { filled: Number(st.filled.totalSz), avgPx: Number(st.filled.avgPx) };
  }

  /** Send a spot token (e.g. "USOL:0x…") to an address — used for bridge withdrawals. */
  async spotSend(destination: string, token: string, amount: number): Promise<void> {
    await this.ex.spotSend({ destination: destination as `0x${string}`, token, amount: String(amount) });
  }
}
