-- Core schema. Money in base units as NUMERIC(39,0) (fits u128); USD as NUMERIC(20,6).

CREATE TABLE IF NOT EXISTS subjects (
  id               TEXT PRIMARY KEY,               -- slug, e.g. "elon"
  display_name     TEXT NOT NULL,                  -- "Elon Musk"
  ticker           TEXT NOT NULL UNIQUE,           -- "ELON"
  mint             TEXT UNIQUE,                    -- SPL mint once launched
  launch_pool_id   TEXT,                           -- LaunchLab pool
  cpmm_pool_id     TEXT,                           -- CPMM pool after graduation
  hl_subaccount    TEXT UNIQUE,                    -- Hyperliquid sub-account the AI trades in
  status           TEXT NOT NULL DEFAULT 'draft'
                   CHECK (status IN ('draft','live','graduated','paused')),
  -- What the AI watches for this subject: tickers, keywords, polymarket slugs.
  watchlist        JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Per-subject AI treasury state.
CREATE TABLE IF NOT EXISTS treasuries (
  subject_id               TEXT PRIMARY KEY REFERENCES subjects(id),
  equity_usd               NUMERIC(20,6) NOT NULL DEFAULT 0,
  start_of_day_equity_usd  NUMERIC(20,6) NOT NULL DEFAULT 0,
  day                      DATE NOT NULL DEFAULT (now() AT TIME ZONE 'utc')::date,
  halted_until             TIMESTAMPTZ,
  halt_reason              TEXT,
  -- SOL on Solana earmarked for buybacks; the drip spends from this.
  buyback_buffer_lamports  NUMERIC(39,0) NOT NULL DEFAULT 0 CHECK (buyback_buffer_lamports >= 0),
  -- AI-owned SOL kept on Solana to front instant buybacks when a trade wins,
  -- so a buyback never waits on a bridge. Refilled by the rebalancer.
  float_lamports           NUMERIC(39,0) NOT NULL DEFAULT 0 CHECK (float_lamports >= 0),
  -- AI share of fees waiting to be bridged to the trading venue.
  pending_to_venue_lamports NUMERIC(39,0) NOT NULL DEFAULT 0 CHECK (pending_to_venue_lamports >= 0),
  -- Profit locks already fronted from the float, to be pulled back from the venue.
  owed_from_venue_usd      NUMERIC(20,6) NOT NULL DEFAULT 0 CHECK (owed_from_venue_usd >= 0),
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Every fee claim and how it was split.
CREATE TABLE IF NOT EXISTS fee_events (
  id               BIGSERIAL PRIMARY KEY,
  subject_id       TEXT NOT NULL REFERENCES subjects(id),
  source           TEXT NOT NULL CHECK (source IN ('launchlab_platform','cpmm_creator','cpmm_lp')),
  amount_lamports  NUMERIC(39,0) NOT NULL,
  ai_lamports      NUMERIC(39,0) NOT NULL,
  platform_lamports NUMERIC(39,0) NOT NULL,
  signature        TEXT UNIQUE,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Queue of AI proposals. The agent inserts; the executor claims with SKIP LOCKED.
CREATE TABLE IF NOT EXISTS trade_intents (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  subject_id       TEXT NOT NULL REFERENCES subjects(id),
  payload          JSONB NOT NULL,
  status           TEXT NOT NULL DEFAULT 'pending'
                   CHECK (status IN ('pending','claimed','rejected','executed','failed')),
  decision         JSONB,
  error            TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS trade_intents_pending ON trade_intents (created_at) WHERE status = 'pending';

-- Executed trades: the public AI trade feed.
CREATE TABLE IF NOT EXISTS trades (
  id               BIGSERIAL PRIMARY KEY,
  intent_id        UUID REFERENCES trade_intents(id),
  subject_id       TEXT NOT NULL REFERENCES subjects(id),
  venue            TEXT NOT NULL,
  market           TEXT NOT NULL,
  side             TEXT NOT NULL,
  notional_usd     NUMERIC(20,6) NOT NULL,
  leverage         NUMERIC(6,2) NOT NULL DEFAULT 1,
  fill_price       NUMERIC(30,10),
  realised_pnl_usd NUMERIC(20,6),
  mode             TEXT NOT NULL CHECK (mode IN ('live','paper')),
  venue_ref        TEXT,
  reason           TEXT NOT NULL,
  sources          JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS trades_subject_time ON trades (subject_id, created_at DESC);

-- Open positions as the executor sees them (reconciled against venues).
CREATE TABLE IF NOT EXISTS positions (
  subject_id       TEXT NOT NULL REFERENCES subjects(id),
  venue            TEXT NOT NULL,
  market           TEXT NOT NULL,
  side             TEXT NOT NULL,
  notional_usd     NUMERIC(20,6) NOT NULL,
  entry_price      NUMERIC(30,10),
  size             NUMERIC(30,10),
  opened_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (subject_id, venue, market)
);

-- Every buyback: the live ticker.
CREATE TABLE IF NOT EXISTS buybacks (
  id               BIGSERIAL PRIMARY KEY,
  subject_id       TEXT NOT NULL REFERENCES subjects(id),
  kind             TEXT NOT NULL CHECK (kind IN ('trade','drip')),
  lamports_in      NUMERIC(39,0) NOT NULL,
  tokens_out       NUMERIC(39,0),
  price_impact_bps INTEGER,
  signature        TEXT UNIQUE,
  status           TEXT NOT NULL CHECK (status IN ('sent','confirmed','skipped','failed')),
  note             TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS buybacks_subject_time ON buybacks (subject_id, created_at DESC);

-- Cross-chain moves between Solana and the trading venues.
CREATE TABLE IF NOT EXISTS transfers (
  id               BIGSERIAL PRIMARY KEY,
  subject_id       TEXT REFERENCES subjects(id),
  direction        TEXT NOT NULL CHECK (direction IN ('to_venue','to_solana')),
  asset            TEXT NOT NULL,
  amount           NUMERIC(39,0) NOT NULL,
  status           TEXT NOT NULL CHECK (status IN ('requested','sent','confirmed','failed')),
  ref              TEXT,
  error            TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Append-only audit log of every signed action and every risk decision.
CREATE TABLE IF NOT EXISTS audit_log (
  id               BIGSERIAL PRIMARY KEY,
  actor            TEXT NOT NULL,
  action           TEXT NOT NULL,
  subject_id       TEXT,
  detail           JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
