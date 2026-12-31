import pg from 'pg';

const { Pool } = pg;

let pool: pg.Pool | null = null;

export function isPostgresEnabled(): boolean {
  return Boolean(
    process.env.POSTGRES_HOST?.trim() &&
      process.env.POSTGRES_DB?.trim() &&
      process.env.POSTGRES_USER?.trim() &&
      process.env.POSTGRES_PASSWORD?.trim()
  );
}

function getPool(): pg.Pool | null {
  if (!isPostgresEnabled()) return null;
  if (!pool) {
    pool = new Pool({
      host: process.env.POSTGRES_HOST!.trim(),
      port: Number(process.env.POSTGRES_PORT || 5432),
      database: process.env.POSTGRES_DB!.trim(),
      user: process.env.POSTGRES_USER!.trim(),
      password: process.env.POSTGRES_PASSWORD!.trim(),
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
      ssl: process.env.POSTGRES_SSL === 'true' ? { rejectUnauthorized: true } : false,
    });
    pool.on('error', (err) => {
      console.error('PostgreSQL pool error:', err.message);
    });
  }
  return pool;
}

async function runQuery(text: string, values: unknown[]): Promise<void> {
  const clientPool = getPool();
  if (!clientPool) return;
  try {
    await clientPool.query(text, values);
  } catch (err) {
    console.error('PostgreSQL write failed:', err instanceof Error ? err.message : 'database error');
  }
}

export function persistQuote(
  quote: {
    quote_id: string;
    fiat_currency: string;
    fiat_amount: number;
    crypto_asset: string;
    network: string;
    payment_method: string;
    fx_rate_ngn_per_usd: number;
    asset_price_usd: number;
    exchange_rate: number;
    processing_fee_fiat: number;
    network_fee_fiat: number;
    net_fiat_amount: number;
    crypto_amount: string;
    expires_at: string;
    created_at: string;
    used?: boolean;
  },
  tokenContract: string | null
): void {
  void runQuery(
    `INSERT INTO onramp_quotes (
      quote_id, fiat_currency, fiat_amount, crypto_asset, network, payment_method,
      fx_rate_ngn_per_usd, asset_price_usd, exchange_rate, processing_fee_fiat,
      network_fee_fiat, net_fiat_amount, crypto_amount, token_contract, used, created_at, expires_at
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
    ON CONFLICT (quote_id) DO UPDATE SET used = EXCLUDED.used`,
    [
      quote.quote_id,
      quote.fiat_currency,
      quote.fiat_amount,
      quote.crypto_asset,
      quote.network,
      quote.payment_method,
      quote.fx_rate_ngn_per_usd,
      quote.asset_price_usd,
      quote.exchange_rate,
      quote.processing_fee_fiat,
      quote.network_fee_fiat,
      quote.net_fiat_amount,
      quote.crypto_amount,
      tokenContract,
      Boolean(quote.used),
      quote.created_at,
      quote.expires_at,
    ]
  );
}

export function markQuoteUsed(quoteId: string): void {
  void runQuery(`UPDATE onramp_quotes SET used = TRUE WHERE quote_id = $1`, [quoteId]);
}

export function persistOrder(order: {
  order_id: string;
  quote_id: string;
  status: string;
  fiat_currency: string;
  fiat_amount: number;
  fiat_amount_paid: number;
  crypto_asset: string;
  crypto_amount: string;
  network: string;
  wallet_address: string;
  is_smart_wallet: boolean;
  payment_method: string;
  customer_reference: string | null;
  world_id_verified: boolean;
  kyc_tier: string;
  payment_instructions: Record<string, unknown> | null;
  cancel_reason?: string | null;
  tx_hash: string | null;
  block_confirmations: number;
  is_onchain_broadcast: boolean;
  blockchain_mode: string;
  metadata: Record<string, unknown>;
  webhook_events: unknown[];
  created_at: string;
  updated_at: string;
  expires_at: string;
}): void {
  void runQuery(
    `INSERT INTO onramp_orders (
      order_id, quote_id, status, fiat_currency, fiat_amount, fiat_amount_paid,
      crypto_asset, crypto_amount, network, wallet_address, is_smart_wallet,
      payment_method, customer_reference, world_id_verified, kyc_tier,
      payment_instructions, cancel_reason, tx_hash, block_confirmations,
      is_onchain_broadcast, blockchain_mode, metadata, webhook_events,
      created_at, updated_at, expires_at
    ) VALUES (
      $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26
    )
    ON CONFLICT (order_id) DO UPDATE SET
      status = EXCLUDED.status,
      fiat_amount_paid = EXCLUDED.fiat_amount_paid,
      payment_instructions = EXCLUDED.payment_instructions,
      cancel_reason = EXCLUDED.cancel_reason,
      tx_hash = EXCLUDED.tx_hash,
      block_confirmations = EXCLUDED.block_confirmations,
      is_onchain_broadcast = EXCLUDED.is_onchain_broadcast,
      blockchain_mode = EXCLUDED.blockchain_mode,
      webhook_events = EXCLUDED.webhook_events,
      updated_at = EXCLUDED.updated_at`,
    [
      order.order_id,
      order.quote_id,
      order.status,
      order.fiat_currency,
      order.fiat_amount,
      order.fiat_amount_paid,
      order.crypto_asset,
      order.crypto_amount,
      order.network,
      order.wallet_address,
      order.is_smart_wallet,
      order.payment_method,
      order.customer_reference,
      order.world_id_verified,
      order.kyc_tier,
      order.payment_instructions ? JSON.stringify(order.payment_instructions) : null,
      order.cancel_reason ?? null,
      order.tx_hash,
      order.block_confirmations,
      order.is_onchain_broadcast,
      order.blockchain_mode,
      JSON.stringify(order.metadata ?? {}),
      JSON.stringify(order.webhook_events ?? []),
      order.created_at,
      order.updated_at,
      order.expires_at,
    ]
  );
}

export function persistWorldIdNullifier(
  action: string,
  nullifierHash: string,
  level: string,
  signal: string | null
): void {
  void runQuery(
    `INSERT INTO world_id_nullifiers (action, nullifier_hash, verification_level, signal)
     VALUES ($1,$2,$3,$4)
     ON CONFLICT (action, nullifier_hash) DO NOTHING`,
    [action, nullifierHash, level, signal]
  );
}

export function persistKycRecord(record: {
  kyc_id: string;
  customer_reference: string;
  country: string;
  id_type: string;
  status: string;
  assigned_tier: string;
  daily_limit_usd: number;
  daily_limit_ngn: number;
  wld_purchase_eligible: boolean;
  restriction_note: string | null;
  verified_at: string;
}): void {
  void runQuery(
    `INSERT INTO customer_kyc_records (
      kyc_id, customer_reference, country, id_type, status, assigned_tier,
      daily_limit_usd, daily_limit_ngn, wld_purchase_eligible, restriction_note, verified_at
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
    ON CONFLICT (customer_reference) DO UPDATE SET
      kyc_id = EXCLUDED.kyc_id,
      country = EXCLUDED.country,
      id_type = EXCLUDED.id_type,
      status = EXCLUDED.status,
      assigned_tier = EXCLUDED.assigned_tier,
      daily_limit_usd = EXCLUDED.daily_limit_usd,
      daily_limit_ngn = EXCLUDED.daily_limit_ngn,
      wld_purchase_eligible = EXCLUDED.wld_purchase_eligible,
      restriction_note = EXCLUDED.restriction_note,
      verified_at = EXCLUDED.verified_at`,
    [
      record.kyc_id,
      record.customer_reference,
      record.country,
      record.id_type,
      record.status,
      record.assigned_tier,
      record.daily_limit_usd,
      record.daily_limit_ngn,
      record.wld_purchase_eligible,
      record.restriction_note,
      record.verified_at,
    ]
  );
}

export function persistWebhookEndpoint(ep: {
  endpoint_id: string;
  url: string;
  events: string[];
  signing_secret: string;
  enabled: boolean;
  created_at: string;
}): void {
  void runQuery(
    `INSERT INTO webhook_endpoints (endpoint_id, url, events, signing_secret, enabled, created_at)
     VALUES ($1,$2,$3,$4,$5,$6)
     ON CONFLICT (endpoint_id) DO NOTHING`,
    [ep.endpoint_id, ep.url, ep.events, ep.signing_secret, ep.enabled, ep.created_at]
  );
}

export function persistLiquidityQuote(q: {
  liquidity_quote_id: string;
  source_currency: string;
  source_amount: number;
  target_asset: string;
  network: string;
  target_amount: string;
  unit_price_usd: number;
  fx_rate_ngn_per_usd: number;
  spread_bps: number;
  price_impact_bps: number;
  network_fee_usd: number;
  status: string;
  created_at: string;
  expires_at: string;
}): void {
  void runQuery(
    `INSERT INTO liquidity_quotes (
      liquidity_quote_id, source_currency, source_amount, target_asset, network,
      target_amount, unit_price_usd, fx_rate_ngn_per_usd, spread_bps,
      price_impact_bps, network_fee_usd, status, created_at, expires_at
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
    ON CONFLICT (liquidity_quote_id) DO UPDATE SET status = EXCLUDED.status`,
    [
      q.liquidity_quote_id,
      q.source_currency,
      q.source_amount,
      q.target_asset,
      q.network,
      q.target_amount,
      q.unit_price_usd,
      q.fx_rate_ngn_per_usd,
      q.spread_bps,
      q.price_impact_bps,
      q.network_fee_usd,
      q.status,
      q.created_at,
      q.expires_at,
    ]
  );
}

export function persistLiquidityExecution(exec: {
  execution_id: string;
  liquidity_quote_id: string;
  status: string;
  source_currency: string;
  source_amount: number;
  target_asset: string;
  target_amount: string;
  network: string;
  destination_address: string | null;
  tx_hash: string;
  updated_pool_reserve: number;
  blockchain_mode: string;
  is_onchain_broadcast: boolean;
  executed_at: string;
}): void {
  void runQuery(
    `INSERT INTO liquidity_executions (
      execution_id, liquidity_quote_id, status, source_currency, source_amount,
      target_asset, target_amount, network, destination_address, tx_hash,
      updated_pool_reserve, blockchain_mode, is_onchain_broadcast, executed_at
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
    ON CONFLICT (execution_id) DO NOTHING`,
    [
      exec.execution_id,
      exec.liquidity_quote_id,
      exec.status,
      exec.source_currency,
      exec.source_amount,
      exec.target_asset,
      exec.target_amount,
      exec.network,
      exec.destination_address,
      exec.tx_hash,
      exec.updated_pool_reserve,
      exec.blockchain_mode,
      exec.is_onchain_broadcast,
      exec.executed_at,
    ]
  );
  void runQuery(
    `UPDATE liquidity_pools SET available_reserve = $1, updated_at = NOW() WHERE asset = $2`,
    [exec.updated_pool_reserve, exec.target_asset]
  );
  void runQuery(
    `UPDATE liquidity_quotes SET status = 'executed' WHERE liquidity_quote_id = $1`,
    [exec.liquidity_quote_id]
  );
}

export function persistOnchainBroadcast(record: {
  broadcast_id: string;
  order_id: string | null;
  network: string;
  asset: string;
  recipient: string;
  amount: string;
  tx_hash: string;
  status: string;
  block_number?: string | null;
  confirmations: number;
  gas_used?: string | null;
  explorer_url: string;
}): void {
  void runQuery(
    `INSERT INTO onchain_broadcasts (
      broadcast_id, order_id, network, asset, recipient, amount,
      tx_hash, status, block_number, confirmations, gas_used, explorer_url
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
    ON CONFLICT (tx_hash) DO NOTHING`,
    [
      record.broadcast_id,
      record.order_id,
      record.network,
      record.asset,
      record.recipient,
      record.amount,
      record.tx_hash,
      record.status,
      record.block_number ?? null,
      record.confirmations,
      record.gas_used ?? null,
      record.explorer_url,
    ]
  );
}

export async function closePostgresPool(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = null;
  }
}
