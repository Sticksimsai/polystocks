# Runbook

## First-time setup

1. **Wallets**
   - Platform authority (Solana): `solana-keygen new -o platform.json` → `PLATFORM_SECRET_KEY`.
     Fund with SOL for fees + the float.
   - Revenue wallet (Solana): a separate wallet, ideally a multisig (Squads) → `PLATFORM_REVENUE_WALLET`.
   - Hyperliquid master wallet (EVM) → `HL_MASTER_PRIVATE_KEY`. Used only by scripts and the rebalancer.
   - Hyperliquid agent wallet: create in the Hyperliquid UI ("API" → generate), approve it for the master
     account → `HL_AGENT_PRIVATE_KEY`. It can trade sub-accounts but cannot withdraw.

2. **Create the LaunchLab platform** (devnet first):
   ```
   PLATFORM_NAME=… PLATFORM_WEB=… PLATFORM_IMG=… PLATFORM_FEE_BPS=150 CPMM_CONFIG_ID=… npm run platform:create
   ```
   Set the printed id as `LAUNCHLAB_PLATFORM_ID`.

3. **Add and launch a subject**:
   ```
   npx tsx scripts/add-subject.ts subjects/elon.json        # creates HL sub-account
   npx tsx scripts/launch-subject.ts elon https://…/meta.json
   ```
   Check every market in `watchlist.perps` exists on Hyperliquid (exact names, including builder-dex
   prefixes such as `dex:COIN`). The agent ignores markets with no price.

4. **Fund the sub-account** with starting USDC (Hyperliquid UI → transfer to sub-account) so the AI has
   capital before fee income arrives.

## Enabling the rebalancer

Unit bridge addresses are **pinned, never fetched at runtime**:

1. Get the deposit address that credits SOL to your HL master account and the HL address that releases
   SOL to your platform wallet from Unit (app.hyperunit.xyz or its API).
2. Verify both against Unit's guardian signatures, then send a small test amount each way.
3. Set `UNIT_SOL_DEPOSIT_ADDRESS`, `UNIT_SOL_WITHDRAW_ADDRESS`, `HL_SOL_SPOT_TOKEN` (spot token id
   string, e.g. `USOL:0x…`, from Hyperliquid's spotMeta), confirm `HL_SOL_SPOT_PAIR`, then
   `REBALANCER_ENABLED=true`.

## Emergencies

| Situation | Action |
|---|---|
| Anything looks wrong | Set `KILL_SWITCH=true` on engine + agent in Render → redeploy. Nothing is signed. |
| One subject misbehaving | `POST /v1/admin/subjects/:id/halt {"hours":24}` with `Authorization: Bearer $ADMIN_TOKEN` |
| AI making bad calls | Lower `RISK_MAX_POSITION_BPS` / `RISK_MAX_LEVERAGE`, or raise `RISK_MIN_CONFIDENCE` |
| Agent key leaked | Revoke the agent in the Hyperliquid UI (it can't withdraw), issue a new one |
| Platform key leaked | Kill switch, move funds, rotate key, `updateClaimFeeWallet` + `updatePlatformCpCreator` to the new wallet |

## Audit trail

Every risk decision, fee split, profit lock, burn, transfer and admin action is in `audit_log`.

## Before scaling treasuries up

- Move `PLATFORM_SECRET_KEY` and `HL_MASTER_PRIVATE_KEY` to an MPC/KMS signer (e.g. Turnkey).
- Use a paid Solana RPC (Helius/Triton) for `SOLANA_RPC_URL`.
- Add alerting (Render log streams → Better Stack/Datadog) on `level>=50` and on `drawdown breaker tripped`.
