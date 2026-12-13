# Spec — attention-trading platform (working name `polystocks`)

> Working name. The product name, domain and handle are still to be chosen.

## 1. Product

Every subject (a public figure, e.g. Elon Musk) gets **one canonical token**,
launched only by the platform on its own Raydium LaunchLab config. Copycats
can copy a name or picture, but not the treasury, so vamps carry no value.

Each token is backed by an **AI-run treasury** that trades the subject's news
flow (longs and shorts on Hyperliquid perps, including equity perps for
companies tied to the subject). Realised profits are turned into **constant
buybacks** of the token. Good or bad news can both be traded, so news in
either direction can feed the token.

## 2. Money flow

```
 traders buy/sell $ELON on LaunchLab curve  ──►  platform fee (per pool)
                                                    │
                                         engine claims every 60s
                                                    │
                              ┌─────────────────────┴───────────────────────┐
                         20% platform                                  80% AI treasury
                    (paid to revenue wallet)                                │
                                                      ┌─────────────────────┴───────────┐
                                               25% Solana float                75% bridged to Hyperliquid
                                          (fronts instant buybacks)            (subject's sub-account)
                                                      ▲                                │
                                                      │                        AI trades news
                                                      │                                │
                                       rebalancer refills float ◄── 40% of every realised profit
                                                                                       │
                                                         instant chunked buyback  ◄────┘
                                                         + drip buyback every 20–70s
                                                         → bought tokens burned
```

After graduation to a Raydium CPMM pool, the CPMM creator fee is routed to
the engine wallet (`updatePlatformCpCreator`) and follows the same split.

## 3. Fees

| Item | Value | Where set |
|---|---|---|
| Platform fee on curve trades | 1.5% (cap 5%) | `PLATFORM_FEE_BPS` at platform creation |
| Raydium protocol fee | 0.25% | Raydium |
| Split of platform fee | 80% AI treasury / 20% platform | `AI_TREASURY_BPS=8000` |
| AI share kept on Solana as float | 25% | `SOLANA_FLOAT_BPS=2500` |
| Profit locked into buybacks | 40% of each realised win | `PROFIT_LOCK_BPS=4000` |

Creator fee on the curve is set to 0 so all fees are claimable **per pool** and
attributable to one subject.

## 4. AI treasury

- **Agent** (`services/agent`): every 90s per subject, reads Google News
  headlines for the subject's keywords, Polymarket odds (read-only signal),
  Hyperliquid mids for the subject's tradable markets, open positions and recent
  trades. Calls Claude with one forced tool (`submit_decisions`, 0–3 trades).
  Output is schema-validated; markets outside the subject's list are dropped.
  **Holds no keys.** It can only insert rows into `trade_intents`.
- **Executor** (`services/engine`): claims intents with `FOR UPDATE SKIP LOCKED`,
  runs the risk engine, executes on Hyperliquid with an agent (API) key that can
  trade but cannot withdraw, records the trade publicly with the AI's reasoning.

### Risk rules (`packages/core/src/risk.ts`)

| Rule | Default |
|---|---|
| Max new position | 10% of equity |
| Max leverage | 5x (clamped, not rejected) |
| Max gross exposure | 3x equity |
| Max open positions | 6 |
| Daily drawdown breaker | 15% → halts new positions until 00:00 UTC |
| Min confidence | 0.55 |
| Own token | always blocked |
| Closing positions | always allowed, even when halted |
| Global kill switch | `KILL_SWITCH=true` — nothing is signed anywhere |

## 5. Buybacks (`services/engine/src/buybacks.ts`)

- **Per-trade**: the moment a profitable close is recorded, 40% of the profit
  is fronted from the Solana float and bought instantly, in chunks of ≤ 2 SOL.
- **Drip**: each subject has its own timer, randomised 20–70s, buying a
  randomised 1.4–2.6% of its buffer each time.
- **Protection**: quote first; skip if price impact > 1.5%; 1% slippage cap;
  sent privately through Jito on mainnet; buffer debited atomically and refunded
  on skip or failure.
- **Burn**: bought tokens are burned (`BUYBACK_BURN=true`).

## 6. Components

| Service | Render type | Holds | Job |
|---|---|---|---|
| `api` | web | nothing secret | public read API + admin halt |
| `engine` | worker | platform wallet, HL agent key | fees, executor, equity, buybacks |
| `agent` | worker | Anthropic key only | AI decisions → intents |
| `rebalancer` | cron /10m | platform wallet, HL master key | Solana ⇄ Hyperliquid via Unit |
| Postgres 16 | database | — | state, queue, audit log |

## 7. Public API

`GET /health` · `/v1/subjects` · `/v1/subjects/:id` · `/v1/subjects/:id/trades`
· `/v1/subjects/:id/buybacks` · `/v1/feed` · `/v1/leaderboard?days=30`
· `POST /v1/admin/subjects/:id/halt` (bearer `ADMIN_TOKEN`)

## 8. Not built yet

- Front-end (next phase).
- Polymarket as a trading venue (used only as a read-only signal; its trading
  SDK and regional access need sorting first).
- MPC/KMS signing (keys are env secrets today; see RUNBOOK).
- Attention-index perps (the platform's own markets).
