-- Earth Cash On-Ramp API — PostgreSQL 16 Schema (Self-Hosted Docker Deployment)
-- Safe to run repeatedly (idempotent DDL + seed inserts).

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Liquidity Pools
CREATE TABLE IF NOT EXISTS liquidity_pools (
  asset                  TEXT PRIMARY KEY,
  kind                   TEXT NOT NULL CHECK (kind IN ('fiat', 'crypto')),
  available_reserve      NUMERIC(24, 8) NOT NULL CHECK (available_reserve >= 0),
  initial_reserve        NUMERIC(24, 8) NOT NULL CHECK (initial_reserve > 0),
  networks               TEXT[] NOT NULL DEFAULT '{}',
  spread_bps             INTEGER NOT NULL CHECK (spread_bps >= 0),
  avg_settlement_seconds INTEGER NOT NULL CHECK (avg_settlement_seconds > 0),
  status                 TEXT NOT NULL DEFAULT 'operational'
                           CHECK (status IN ('operational', 'low_liquidity', 'paused')),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO liquidity_pools (asset, kind, available_reserve, initial_reserve, networks, spread_bps, avg_settlement_seconds, status)
VALUES
  ('USD',  'fiat',   4200000,    5000000,    ARRAY['ach_pull','fednow','debit_card','wire_transfer'],          15, 12,  'operational'),
  ('NGN',  'fiat',   2850000000, 3500000000, ARRAY['nip_bank_transfer','ngn_virtual_account','ngn_card','ussd'], 35, 28,  'operational'),
  ('USDC', 'crypto', 3400000,    4000000,    ARRAY['base','optimism','ethereum','polygon','arbitrum'],         12, 8,   'operational'),
  ('USDT', 'crypto', 2150000,    2500000,    ARRAY['tron','optimism','ethereum','polygon'],                    18, 14,  'operational'),
  ('WLD',  'crypto', 850000,     1000000,    ARRAY['optimism','ethereum'],                                     42, 9,   'operational'),
  ('ETH',  'crypto', 640,        800,        ARRAY['optimism','base','ethereum'],                              28, 10,  'operational'),
  ('BTC',  'crypto', 32.5,       40,         ARRAY['bitcoin'],                                                 38, 420, 'operational')
ON CONFLICT (asset) DO NOTHING;

-- 2. Liquidity Quotes & Executions
CREATE TABLE IF NOT EXISTS liquidity_quotes (
  liquidity_quote_id TEXT PRIMARY KEY,
  source_currency    TEXT NOT NULL REFERENCES liquidity_pools(asset),
  source_amount      NUMERIC(24, 8) NOT NULL CHECK (source_amount > 0),
  target_asset       TEXT NOT NULL REFERENCES liquidity_pools(asset),
  network            TEXT NOT NULL,
  target_amount      NUMERIC(24, 8) NOT NULL CHECK (target_amount > 0),
  unit_price_usd     NUMERIC(24, 8) NOT NULL,
  fx_rate_ngn_per_usd NUMERIC(18, 4) NOT NULL,
  spread_bps         INTEGER NOT NULL,
  price_impact_bps   INTEGER NOT NULL,
  network_fee_usd    NUMERIC(18, 6) NOT NULL,
  status             TEXT NOT NULL DEFAULT 'quoted' CHECK (status IN ('quoted', 'executed', 'expired')),
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at         TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS liquidity_executions (
  execution_id         TEXT PRIMARY KEY,
  liquidity_quote_id   TEXT NOT NULL UNIQUE REFERENCES liquidity_quotes(liquidity_quote_id),
  status               TEXT NOT NULL DEFAULT 'settled',
  source_currency      TEXT NOT NULL,
  source_amount        NUMERIC(24, 8) NOT NULL,
  target_asset         TEXT NOT NULL,
  target_amount        NUMERIC(24, 8) NOT NULL,
  network              TEXT NOT NULL,
  destination_address  TEXT,
  tx_hash              TEXT NOT NULL,
  updated_pool_reserve NUMERIC(24, 8) NOT NULL,
  blockchain_mode      TEXT NOT NULL CHECK (blockchain_mode IN ('simulated_sandbox', 'live_evm_mainnet')),
  is_onchain_broadcast BOOLEAN NOT NULL DEFAULT FALSE,
  executed_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. On-Ramp Quotes (60-second FX lock)
CREATE TABLE IF NOT EXISTS onramp_quotes (
  quote_id            TEXT PRIMARY KEY,
  fiat_currency       TEXT NOT NULL CHECK (fiat_currency IN ('USD', 'NGN')),
  fiat_amount         NUMERIC(18, 2) NOT NULL CHECK (fiat_amount > 0),
  crypto_asset        TEXT NOT NULL,
  network             TEXT NOT NULL,
  payment_method      TEXT NOT NULL,
  fx_rate_ngn_per_usd NUMERIC(18, 4) NOT NULL,
  asset_price_usd     NUMERIC(24, 8) NOT NULL,
  exchange_rate       NUMERIC(24, 8) NOT NULL,
  processing_fee_fiat NUMERIC(18, 2) NOT NULL,
  network_fee_fiat    NUMERIC(18, 2) NOT NULL,
  net_fiat_amount     NUMERIC(18, 2) NOT NULL,
  crypto_amount       NUMERIC(24, 8) NOT NULL,
  token_contract      TEXT,
  used                BOOLEAN NOT NULL DEFAULT FALSE,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at          TIMESTAMPTZ NOT NULL
);

-- 4. On-Ramp Orders
CREATE TABLE IF NOT EXISTS onramp_orders (
  order_id             TEXT PRIMARY KEY,
  quote_id             TEXT NOT NULL REFERENCES onramp_quotes(quote_id),
  status               TEXT NOT NULL DEFAULT 'awaiting_payment'
                         CHECK (status IN (
                           'awaiting_payment',
                           'payment_detected',
                           'processing',
                           'settled',
                           'underpaid',
                           'expired',
                           'failed',
                           'cancelled'
                         )),
  fiat_currency        TEXT NOT NULL CHECK (fiat_currency IN ('USD', 'NGN')),
  fiat_amount          NUMERIC(18, 2) NOT NULL,
  fiat_amount_paid     NUMERIC(18, 2) NOT NULL DEFAULT 0,
  crypto_asset         TEXT NOT NULL,
  crypto_amount        NUMERIC(24, 8) NOT NULL,
  network              TEXT NOT NULL,
  wallet_address       TEXT NOT NULL,
  is_smart_wallet      BOOLEAN NOT NULL DEFAULT FALSE,
  payment_method       TEXT NOT NULL,
  customer_reference   TEXT,
  world_id_verified    BOOLEAN NOT NULL DEFAULT FALSE,
  kyc_tier             TEXT NOT NULL DEFAULT 'tier_1' CHECK (kyc_tier IN ('tier_1', 'tier_2', 'tier_3')),
  payment_instructions JSONB,
  cancel_reason        TEXT,
  tx_hash              TEXT,
  block_confirmations  INTEGER NOT NULL DEFAULT 0,
  is_onchain_broadcast BOOLEAN NOT NULL DEFAULT FALSE,
  blockchain_mode      TEXT NOT NULL DEFAULT 'simulated_sandbox'
                         CHECK (blockchain_mode IN ('simulated_sandbox', 'live_evm_mainnet')),
  metadata             JSONB NOT NULL DEFAULT '{}'::jsonb,
  webhook_events       JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at           TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_onramp_orders_created_at ON onramp_orders (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_onramp_orders_status ON onramp_orders (status);
CREATE INDEX IF NOT EXISTS idx_onramp_orders_fiat_currency ON onramp_orders (fiat_currency);
CREATE INDEX IF NOT EXISTS idx_onramp_orders_customer_ref ON onramp_orders (customer_reference);

-- 5. World ID Action-Scoped Nullifiers (Sybil Replay Protection)
CREATE TABLE IF NOT EXISTS world_id_nullifiers (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  action             TEXT NOT NULL,
  nullifier_hash     TEXT NOT NULL,
  verification_level TEXT NOT NULL CHECK (verification_level IN ('orb', 'device')),
  signal             TEXT,
  verified_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (action, nullifier_hash)
);

-- 6. Customer KYC Records (Store PII encrypted at rest in production)
CREATE TABLE IF NOT EXISTS customer_kyc_records (
  kyc_id                TEXT PRIMARY KEY,
  customer_reference    TEXT NOT NULL UNIQUE,
  country               CHAR(2) NOT NULL,
  id_type               TEXT NOT NULL,
  status                TEXT NOT NULL DEFAULT 'approved' CHECK (status IN ('pending', 'approved', 'rejected')),
  assigned_tier         TEXT NOT NULL CHECK (assigned_tier IN ('tier_1', 'tier_2', 'tier_3')),
  daily_limit_usd       NUMERIC(18, 2) NOT NULL,
  daily_limit_ngn       NUMERIC(18, 2) NOT NULL,
  wld_purchase_eligible BOOLEAN NOT NULL DEFAULT TRUE,
  restriction_note      TEXT,
  verified_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Webhook Subscriptions
CREATE TABLE IF NOT EXISTS webhook_endpoints (
  endpoint_id    TEXT PRIMARY KEY,
  url            TEXT NOT NULL,
  events         TEXT[] NOT NULL,
  signing_secret TEXT NOT NULL,
  enabled        BOOLEAN NOT NULL DEFAULT TRUE,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. Namespaced Idempotency Cache (orders, liq:, bc:)
CREATE TABLE IF NOT EXISTS idempotency_keys (
  cache_key      TEXT PRIMARY KEY,
  status_code    INTEGER NOT NULL,
  response_body  JSONB NOT NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at     TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_idempotency_expires_at ON idempotency_keys (expires_at);

-- 9. Live EVM On-Chain Broadcast Audit Log
CREATE TABLE IF NOT EXISTS onchain_broadcasts (
  broadcast_id   TEXT PRIMARY KEY,
  order_id       TEXT REFERENCES onramp_orders(order_id),
  network        TEXT NOT NULL CHECK (network IN ('ethereum', 'optimism', 'base', 'polygon', 'arbitrum')),
  asset          TEXT NOT NULL CHECK (asset IN ('ETH', 'USDC', 'USDT', 'WLD')),
  recipient      TEXT NOT NULL,
  amount         NUMERIC(36, 18) NOT NULL CHECK (amount > 0),
  tx_hash        TEXT NOT NULL UNIQUE,
  status         TEXT NOT NULL CHECK (status IN ('pending', 'confirmed', 'reverted')),
  block_number   TEXT,
  confirmations  INTEGER NOT NULL DEFAULT 0,
  gas_used       TEXT,
  explorer_url   TEXT NOT NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
