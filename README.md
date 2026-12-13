# umbrella

> Codename — final product name TBD.

Attention-trading platform on Solana. Each public figure gets **one canonical
token** launched on our own **Raydium LaunchLab** platform. 80% of trading fees
fund an **AI treasury** that trades the person's news flow (long or short) on
Hyperliquid; profits become **buybacks every 20–70 seconds** plus instant
buybacks after every winning trade. 20% goes to the platform.

See [`docs/SPEC.md`](docs/SPEC.md) for the full design and
[`docs/RUNBOOK.md`](docs/RUNBOOK.md) for setup and emergencies.

## Layout

```
packages/
  core/        fee maths, risk engine, buyback scheduling, config, Postgres schema + repo
  chain/       Raydium LaunchLab + CPMM, Jito, Hyperliquid, news + Polymarket signals
services/
  api/         public REST API (Render web service)
  engine/      key-holding worker: fee claims, 80/20 split, executor, buybacks
  agent/       the AI trader — no keys, proposes trades only
  rebalancer/  cron: Solana ⇄ Hyperliquid bridging
scripts/       create-platform, add-subject, launch-subject
```

## Develop

```bash
npm ci
cp .env.example .env            # fill in
npm run build
TEST_DATABASE_URL=postgres://… npm test
```

Run a service locally: `node --env-file=.env services/api/dist/index.js`.

## Deploy

`render.yaml` is a Render Blueprint: API, engine, agent, rebalancer cron and
Postgres in Frankfurt. Secrets are prompted on first deploy (`sync: false`).

**Safety switches:** `KILL_SWITCH=true` stops all signing; `TRADING_MODE=paper`
simulates fills at live prices; the risk engine caps size (10%), leverage (5x)
and daily drawdown (15%).
