# Fund mechanics (v2: one fund, liquidity-first)

Decided 16 Dec 2026. Replaces the LaunchLab bonding-curve launch for new funds.

## Summary

| | |
|---|---|
| First fund | **$ELON** (Elon Musk) |
| Venue | Raydium **CPMM** pool, SOL / ELON |
| Fee per trade | **2%** on buys and sells: 0.25% Raydium trade fee + **1.75% creator fee to us**, always paid in **SOL** (CPMM fee config #24) |
| Our 1.75% | **60% treasury / 20% pool / 20% platform** |
| Seed | **$500 of SOL + 100% of supply**, LP **locked forever** |
| Supply | 1,000,000,000 (6 dp). Mint and freeze authority revoked at launch. No team tokens. Supply only goes down (burns). |
| Price model | Market price on the pool, with a published **backing floor** that the treasury defends |

## Why not a buy-only tax

A Raydium pool can be traded by anyone directly (Jupiter, bots, wallets), which skips any tax charged by our own swap screen. Raydium CPMM's creator fee is charged on both directions. A true buy-only tax needs our own AMM program: weeks of work plus an audit, and no Jupiter routing at first. Config #24 gives exactly 2% per trade, in SOL, today.

## Flow of money

```
every trade ─ 2% fee ─┬─ 0.25%  Raydium (LP share accrues to our locked LP → harvested → back into the pool)
                      └─ 1.75%  creator fee, SOL, collected every 60s
                                 ├─ 60% treasury ─┬─ 25% float on Solana (fronts instant buybacks)
                                 │                └─ 75% → Hyperliquid, AI trades Elon's news
                                 ├─ 20% pool      → zap: swap ~half to ELON, deposit both, lock LP
                                 └─ 20% platform  → revenue wallet

AI closes a trade in profit ─ 40% locked ─┬─ price below backing → 100% buy back + burn
                                          └─ otherwise           → 50% buy back + burn, 50% into the pool
```

## Backing floor

`backing per token = treasury equity (USD) ÷ tokens that still exist (supply − burned)`

* Published live on the site and at `GET /v1/fund/elon`.
* The drip buyback (every 20–70 s) scales up when the price is below backing: ×1 at backing, rising linearly to **×3 at 20% below**.
* Profits route 100% to buybacks while the price is below backing.
* Every burn reduces the denominator, so backing per token rises.
* Holders have **no claim** on the treasury. Backing is a target the treasury defends, not a redemption price.

## Why the pool gets steadier

$500 is thin: a $100 buy moves the price ~17–20%. Three things deepen the pool over time, and none can be withdrawn:

1. 20% of every creator fee is added as liquidity and locked.
2. Locked LP earns ~0.21% of volume; the engine harvests it hourly and adds it back.
3. Above the floor, half of each locked profit is added as liquidity.

## Engine loops

| Loop | Every | Does |
|---|---|---|
| fees | 60 s | Collect creator fee, split 60/20/20, pay platform |
| snapshots | 30 s | Price, reserves, burned, treasury → `pool_snapshots` (charts + floor) |
| drip | 2 s tick, 20–70 s per fund | Floor-scaled buy + burn |
| liquidity | 5 min | Zap the liquidity buffer into the pool, lock LP (min 0.05 SOL) |
| lp-harvest | 1 h | Harvest locked LP fees into the liquidity buffer |
| executor | 1.5 s | AI intents → risk → Hyperliquid; profits routed as above |

All wallet-token work (buy + burn, zap + deposit, harvest) runs under one lock so a burn can never eat tokens meant for a deposit.

## Launch

```
npm run fund:launch -- elon https://…/elon.json --seed-usd 500          # dry run, prints the plan
npm run fund:launch -- elon https://…/elon.json --seed-usd 500 --yes    # sends it
```

Wallet needs: seed SOL + 0.15 SOL Raydium pool fee + ~0.1 SOL rent and fees. Then set on the web service:
`VITE_FUND_MINT=<mint>` and `VITE_FUND_POOL=<pool>`.

## Settings (env)

`CPMM_CONFIG_INDEX=24`, `FEE_TREASURY_BPS=6000`, `FEE_LIQUIDITY_BPS=2000`, `FEE_PLATFORM_BPS=2000` (must sum to 10000), `PROFIT_LOCK_BPS=4000`, `PROFIT_LIQUIDITY_BPS=5000`, `FLOOR_MAX_MULTIPLIER=3`, `FLOOR_FULL_DISCOUNT_BPS=2000`, `LIQUIDITY_MIN_LAMPORTS=50000000`, `LIQUIDITY_INTERVAL_SEC=300`, `SNAPSHOT_INTERVAL_SEC=30`, `LP_HARVEST_INTERVAL_SEC=3600`.

## Open risks

* **Legal.** An AI-managed treasury tied to a token may be treated as a collective investment scheme or security (UK FCA, US SEC). Using a real person's name and likeness adds right-of-publicity risk. Get advice before mainnet.
* **Thin start.** Early price moves will be large; the site says so.
* **Venue risk.** Raydium, Hyperliquid and the Unit bridge can fail or pause.
