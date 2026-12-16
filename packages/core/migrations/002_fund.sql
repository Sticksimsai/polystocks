-- Fund mechanics: CPMM pool with a 2% fee, three-way fee split,
-- liquidity that is added and locked forever, and pool price snapshots.

ALTER TABLE treasuries
  ADD COLUMN IF NOT EXISTS liquidity_buffer_lamports NUMERIC(39,0) NOT NULL DEFAULT 0
    CHECK (liquidity_buffer_lamports >= 0);

ALTER TABLE fee_events
  ADD COLUMN IF NOT EXISTS liquidity_lamports NUMERIC(39,0) NOT NULL DEFAULT 0;

ALTER TABLE subjects
  ADD COLUMN IF NOT EXISTS decimals     INTEGER NOT NULL DEFAULT 6,
  ADD COLUMN IF NOT EXISTS supply_raw   NUMERIC(39,0),
  ADD COLUMN IF NOT EXISTS seed_lamports NUMERIC(39,0),
  ADD COLUMN IF NOT EXISTS seed_usd     NUMERIC(20,6),
  ADD COLUMN IF NOT EXISTS launched_at  TIMESTAMPTZ;

-- Every time fees or profits are added to the pool (and locked).
CREATE TABLE IF NOT EXISTS liquidity_adds (
  id               BIGSERIAL PRIMARY KEY,
  subject_id       TEXT NOT NULL REFERENCES subjects(id),
  kind             TEXT NOT NULL CHECK (kind IN ('seed','fees','profit')),
  lamports_in      NUMERIC(39,0) NOT NULL,
  swapped_lamports NUMERIC(39,0),
  tokens_in        NUMERIC(39,0),
  lp_locked        NUMERIC(39,0),
  lock_nft         TEXT,
  signature        TEXT UNIQUE,
  status           TEXT NOT NULL CHECK (status IN ('confirmed','skipped','failed')),
  note             TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS liquidity_adds_subject_time ON liquidity_adds (subject_id, created_at DESC);

-- The price indexer: one row per snapshot of the pool.
CREATE TABLE IF NOT EXISTS pool_snapshots (
  subject_id       TEXT NOT NULL REFERENCES subjects(id),
  at               TIMESTAMPTZ NOT NULL DEFAULT now(),
  sol_reserve      NUMERIC(39,0) NOT NULL,
  token_reserve    NUMERIC(39,0) NOT NULL,
  price_sol        NUMERIC(30,18) NOT NULL,
  sol_usd          NUMERIC(20,6) NOT NULL,
  burned_raw       NUMERIC(39,0) NOT NULL DEFAULT 0,
  treasury_usd     NUMERIC(20,6) NOT NULL DEFAULT 0,
  PRIMARY KEY (subject_id, at)
);

ALTER TABLE fee_events DROP CONSTRAINT IF EXISTS fee_events_source_check;
ALTER TABLE fee_events ADD CONSTRAINT fee_events_source_check
  CHECK (source IN ('launchlab_platform','cpmm_creator','cpmm_lp'));
