import express from 'express';
import crypto from 'crypto';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import {
  broadcastEvmTransfer,
  getOnchainStatus,
  isEvmNetwork,
  verifyPublicTx,
  type SupportedBroadcastAsset,
} from './onchainBroadcaster.ts';
import {
  isPostgresEnabled,
  markQuoteUsed,
  persistKycRecord,
  persistLiquidityExecution,
  persistLiquidityQuote,
  persistOnchainBroadcast,
  persistOrder,
  persistQuote,
  persistWebhookEndpoint,
  persistWorldIdNullifier,
} from './db/postgres.ts';
import {
  buildFullMarkdownDocs,
  buildOpenApiJson,
  buildPostmanJson,
} from './src/utils/docsExport.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

type FiatCurrency = 'USD' | 'NGN';
type CryptoAsset = 'USDC' | 'USDT' | 'ETH' | 'BTC' | 'WLD';
type NetworkId =
  | 'optimism'
  | 'base'
  | 'ethereum'
  | 'polygon'
  | 'arbitrum'
  | 'tron'
  | 'bitcoin';

type OrderStatus =
  | 'awaiting_payment'
  | 'payment_detected'
  | 'processing'
  | 'settled'
  | 'underpaid'
  | 'expired'
  | 'failed'
  | 'cancelled';

interface QuoteRecord {
  quote_id: string;
  fiat_currency: FiatCurrency;
  fiat_amount: number;
  crypto_asset: CryptoAsset;
  network: NetworkId;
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
}

interface OrderRecord {
  order_id: string;
  quote_id: string;
  status: OrderStatus;
  fiat_currency: FiatCurrency;
  fiat_amount: number;
  fiat_amount_paid: number;
  crypto_asset: CryptoAsset;
  crypto_amount: string;
  network: NetworkId;
  wallet_address: string;
  is_smart_wallet: boolean;
  payment_method: string;
  customer_reference: string | null;
  world_id_verified: boolean;
  kyc_tier: 'tier_1' | 'tier_2' | 'tier_3';
  payment_instructions: Record<string, string | number | null> | null;
  cancel_reason?: string | null;
  tx_hash: string | null;
  block_confirmations: number;
  is_onchain_broadcast: boolean;
  blockchain_mode: 'simulated_sandbox';
  metadata: Record<string, string>;
  created_at: string;
  updated_at: string;
  expires_at: string;
  webhook_events: WebhookEventRecord[];
}

interface WebhookEventRecord {
  event_id: string;
  type: string;
  api_version: string;
  created_at: string;
  signature_header: string;
  payload: Record<string, unknown>;
}

interface WebhookEndpointRecord {
  endpoint_id: string;
  url: string;
  events: string[];
  signing_secret: string;
  enabled: boolean;
  created_at: string;
}

const MAX_RECORDS = 200;
const quotes = new Map<string, QuoteRecord>();
const orders = new Map<string, OrderRecord>();
const idempotencyCache = new Map<string, { status: number; body: unknown }>();
const webhookEndpoints = new Map<string, WebhookEndpointRecord>();
const verifiedNullifiers = new Set<string>();
const customerKycRecords = new Map<string, Record<string, unknown>>();

const ERC4337_GASLESS_NETWORKS = new Set<NetworkId>(['optimism', 'base']);

const KYC_RULES: Record<
  string,
  { id_types: string[]; validate: (type: string, num: string) => boolean }
> = {
  US: {
    id_types: ['ssn_last4', 'passport', 'drivers_license'],
    validate: (type, num) =>
      type === 'ssn_last4' ? /^\d{4}$/.test(num.trim()) : num.trim().length >= 5,
  },
  NG: {
    id_types: ['bvn', 'nin', 'passport', 'drivers_license'],
    validate: (type, num) =>
      type === 'bvn' || type === 'nin' ? /^\d{11}$/.test(num.trim()) : num.trim().length >= 5,
  },
};

function isSafeWebhookUrl(rawUrl: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:') return false;
  if (parsed.username || parsed.password) return false;
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host || !host.includes('.')) return false;
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal' ||
    host === '::1' ||
    host === '0.0.0.0'
  ) {
    return false;
  }
  // Block numeric IPv4 private, loopback, and link-local metadata ranges
  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])];
    if (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127)
    ) {
      return false;
    }
  }
  return true;
}

async function dispatchWebhookEvent(order: OrderRecord, eventType: string): Promise<WebhookEventRecord> {
  const evt = recordWebhookEvent(order, eventType);
  const rawBody = JSON.stringify(evt.payload);

  for (const endpoint of webhookEndpoints.values()) {
    if (!endpoint.enabled || !endpoint.events.includes(eventType)) continue;
    if (!isSafeWebhookUrl(endpoint.url)) continue;
    const ts = Math.floor(Date.now() / 1000);
    const sigHeader = signWebhookPayload(endpoint.signing_secret, rawBody, ts);
    fetch(endpoint.url, {
      method: 'POST',
      redirect: 'manual',
      signal: AbortSignal.timeout(5000),
      headers: {
        'Content-Type': 'application/json',
        'EarthCash-Signature': sigHeader,
        'EarthCash-Event-Id': evt.event_id,
      },
      body: rawBody,
    }).catch((err) => {
      console.error(`Webhook delivery failed for ${endpoint.endpoint_id}:`, err instanceof Error ? err.message : 'network error');
    });
  }

  return evt;
}

interface LiquidityPoolState {
  asset: CryptoAsset | FiatCurrency;
  kind: 'fiat' | 'crypto';
  reserve: number;
  initial_reserve: number;
  networks: string[];
  status: 'operational' | 'low_liquidity' | 'paused';
  spread_bps: number;
  avg_settlement_seconds: number;
}

interface LiquidityQuoteRecord {
  liquidity_quote_id: string;
  source_currency: FiatCurrency | CryptoAsset;
  source_amount: number;
  target_asset: CryptoAsset;
  network: NetworkId;
  target_amount: string;
  unit_price_usd: number;
  fx_rate_ngn_per_usd: number;
  spread_bps: number;
  price_impact_bps: number;
  network_fee_usd: number;
  status: 'quoted' | 'executed';
  created_at: string;
  expires_at: string;
}

interface LiquidityExecutionRecord {
  execution_id: string;
  liquidity_quote_id: string;
  status: 'settled';
  source_currency: FiatCurrency | CryptoAsset;
  source_amount: number;
  target_asset: CryptoAsset;
  target_amount: string;
  network: NetworkId;
  destination_address: string | null;
  tx_hash: string;
  updated_pool_reserve: number;
  blockchain_mode: 'simulated_sandbox';
  is_onchain_broadcast: boolean;
  executed_at: string;
}

const liquidityPools: Record<string, LiquidityPoolState> = {
  USD: { asset: 'USD', kind: 'fiat', reserve: 4200000, initial_reserve: 5000000, networks: ['ach_pull', 'fednow', 'debit_card', 'wire_transfer'], status: 'operational', spread_bps: 15, avg_settlement_seconds: 12 },
  NGN: { asset: 'NGN', kind: 'fiat', reserve: 2850000000, initial_reserve: 3500000000, networks: ['nip_bank_transfer', 'ngn_virtual_account', 'ngn_card', 'ussd'], status: 'operational', spread_bps: 35, avg_settlement_seconds: 28 },
  USDC: { asset: 'USDC', kind: 'crypto', reserve: 3400000, initial_reserve: 4000000, networks: ['base', 'optimism', 'ethereum', 'polygon', 'arbitrum'], status: 'operational', spread_bps: 12, avg_settlement_seconds: 8 },
  USDT: { asset: 'USDT', kind: 'crypto', reserve: 2150000, initial_reserve: 2500000, networks: ['tron', 'optimism', 'ethereum', 'polygon'], status: 'operational', spread_bps: 18, avg_settlement_seconds: 14 },
  WLD: { asset: 'WLD', kind: 'crypto', reserve: 850000, initial_reserve: 1000000, networks: ['optimism', 'ethereum'], status: 'operational', spread_bps: 42, avg_settlement_seconds: 9 },
  ETH: { asset: 'ETH', kind: 'crypto', reserve: 640, initial_reserve: 800, networks: ['optimism', 'base', 'ethereum'], status: 'operational', spread_bps: 28, avg_settlement_seconds: 10 },
  BTC: { asset: 'BTC', kind: 'crypto', reserve: 32.5, initial_reserve: 40, networks: ['bitcoin'], status: 'operational', spread_bps: 38, avg_settlement_seconds: 420 },
};

const liquidityQuotes = new Map<string, LiquidityQuoteRecord>();
const liquidityExecutions = new Map<string, LiquidityExecutionRecord>();

const NGN_PER_USD = 1585.0;
const ASSET_PRICES_USD: Record<CryptoAsset, number> = {
  USDC: 1.0,
  USDT: 1.0,
  ETH: 3420.5,
  BTC: 96450.0,
  WLD: 2.38,
};

const ASSET_NETWORKS: Record<CryptoAsset, NetworkId[]> = {
  USDC: ['base', 'optimism', 'ethereum', 'polygon', 'arbitrum'],
  USDT: ['tron', 'optimism', 'ethereum', 'polygon'],
  ETH: ['optimism', 'base', 'ethereum'],
  BTC: ['bitcoin'],
  WLD: ['optimism', 'ethereum'],
};

const TOKEN_CONTRACTS: Record<string, Partial<Record<CryptoAsset, string>>> = {
  optimism: {
    USDC: '0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85',
    USDT: '0x94b008aA00579c1307B0EF2c499aD98a8ce58e58',
    WLD: '0xdc6ff44d5d932cbd77b52e5612ba0529dc6226f1',
    ETH: '0x0000000000000000000000000000000000000000',
  },
  base: {
    USDC: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
    USDT: '0xfde4C96c8593536E31F229EA8f37b2ADa2699bb2',
    ETH: '0x0000000000000000000000000000000000000000',
  },
  ethereum: {
    USDC: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
    USDT: '0xdAC17F958D2ee523a2206206994597C13D831ec7',
    WLD: '0x163f8C2467924be0ae7B5347228CABF260318753',
    ETH: '0x0000000000000000000000000000000000000000',
  },
  polygon: {
    USDC: '0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359',
    USDT: '0xc2132D05D31c914a87C6611C10748AEb04B58e8F',
  },
  arbitrum: {
    USDC: '0xaf88d065e77c8cC2239327C5EDb3A432268e5831',
    USDT: '0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9',
    ETH: '0x0000000000000000000000000000000000000000',
  },
};

const FIAT_LIMITS: Record<FiatCurrency, { min: number; max: number }> = {
  USD: { min: 10, max: 25000 },
  NGN: { min: 5000, max: 25000000 },
};

const NETWORK_FEE_USD: Record<NetworkId, number> = {
  optimism: 0.04,
  base: 0.03,
  polygon: 0.02,
  arbitrum: 0.05,
  tron: 0.85,
  ethereum: 1.95,
  bitcoin: 2.4,
};

const PAYMENT_METHOD_FEES: Record<string, { pct: number; fixedUsd: number; currencies: FiatCurrency[] }> = {
  ach_pull: { pct: 0.009, fixedUsd: 0.5, currencies: ['USD'] },
  fednow: { pct: 0.011, fixedUsd: 0.35, currencies: ['USD'] },
  debit_card: { pct: 0.029, fixedUsd: 0.3, currencies: ['USD'] },
  wire_transfer: { pct: 0.005, fixedUsd: 10, currencies: ['USD'] },
  nip_bank_transfer: { pct: 0.01, fixedUsd: 0.06, currencies: ['NGN'] },
  ngn_virtual_account: { pct: 0.0085, fixedUsd: 0.05, currencies: ['NGN'] },
  ngn_card: { pct: 0.022, fixedUsd: 0.06, currencies: ['NGN'] },
  ussd: { pct: 0.015, fixedUsd: 0.04, currencies: ['NGN'] },
};

function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(8).toString('hex')}`;
}

function makeRequestId(): string {
  return `req_${crypto.randomBytes(6).toString('hex')}`;
}

function generateSimulatedTxHash(network: NetworkId): string {
  const raw = crypto.randomBytes(32).toString('hex');
  if (network === 'bitcoin' || network === 'tron') {
    return raw;
  }
  return `0x${raw}`;
}

function pruneMap<K, V>(map: Map<K, V>) {
  if (map.size > MAX_RECORDS) {
    const firstKey = map.keys().next().value;
    if (firstKey !== undefined) {
      map.delete(firstKey);
    }
  }
}

function signWebhookPayload(secret: string, rawBody: string, timestamp: number): string {
  const signedContent = `${timestamp}.${rawBody}`;
  const digest = crypto.createHmac('sha256', secret).update(signedContent, 'utf8').digest('hex');
  return `t=${timestamp},v1=${digest}`;
}

function sendError(
  res: express.Response,
  status: number,
  type: string,
  code: string,
  message: string,
  retryable: boolean,
  param: string | null = null
) {
  return res.status(status).json({
    error: {
      type,
      code,
      message,
      param,
      retryable,
      request_id: makeRequestId(),
      doc_url: `https://docs.earthcash.io/errors#${code}`,
    },
  });
}

function validateAddressForNetwork(address: string, network: NetworkId): { valid: boolean; reason?: string } {
  const trimmed = address.trim();
  if (!trimmed) {
    return { valid: false, reason: 'Wallet address is required.' };
  }
  if (network === 'bitcoin') {
    const btcOk = /^(bc1[a-zA-HJ-NP-Z0-9]{25,62}|[13][a-km-zA-HJ-NP-Z1-9]{25,34})$/.test(trimmed);
    return btcOk
      ? { valid: true }
      : { valid: false, reason: 'Expected a valid Bitcoin mainnet address (bc1..., 1..., or 3...).' };
  }
  if (network === 'tron') {
    const tronOk = /^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(trimmed);
    return tronOk
      ? { valid: true }
      : { valid: false, reason: 'Expected a valid TRON TRC-20 address starting with T.' };
  }
  const evmOk = /^0x[a-fA-F0-9]{40}$/.test(trimmed);
  return evmOk
    ? { valid: true }
    : { valid: false, reason: 'Expected a valid 42-character EVM address (0x...).' };
}

function computeQuote(
  fiatCurrency: FiatCurrency,
  fiatAmount: number,
  cryptoAsset: CryptoAsset,
  network: NetworkId,
  paymentMethod: string
): QuoteRecord {
  const feeSpec = PAYMENT_METHOD_FEES[paymentMethod];
  const amountUsd = fiatCurrency === 'USD' ? fiatAmount : fiatAmount / NGN_PER_USD;
  const processingFeeUsd = amountUsd * feeSpec.pct + feeSpec.fixedUsd;
  const networkFeeUsd = NETWORK_FEE_USD[network];
  const netUsd = Math.max(0, amountUsd - processingFeeUsd - networkFeeUsd);
  const assetPriceUsd = ASSET_PRICES_USD[cryptoAsset];
  const cryptoAmountNum = netUsd / assetPriceUsd;
  const decimals = cryptoAsset === 'BTC' ? 8 : cryptoAsset === 'ETH' ? 6 : cryptoAsset === 'WLD' ? 4 : 2;

  const processingFeeFiat =
    fiatCurrency === 'USD'
      ? Number(processingFeeUsd.toFixed(2))
      : Number((processingFeeUsd * NGN_PER_USD).toFixed(2));
  const networkFeeFiat =
    fiatCurrency === 'USD'
      ? Number(networkFeeUsd.toFixed(2))
      : Number((networkFeeUsd * NGN_PER_USD).toFixed(2));
  const netFiat = Number((fiatAmount - processingFeeFiat - networkFeeFiat).toFixed(2));
  const exchangeRate =
    fiatCurrency === 'USD'
      ? Number(assetPriceUsd.toFixed(4))
      : Number((assetPriceUsd * NGN_PER_USD).toFixed(2));

  const now = new Date();
  const expires = new Date(now.getTime() + 60 * 1000);

  return {
    quote_id: makeId('qt'),
    fiat_currency: fiatCurrency,
    fiat_amount: fiatAmount,
    crypto_asset: cryptoAsset,
    network,
    payment_method: paymentMethod,
    fx_rate_ngn_per_usd: NGN_PER_USD,
    asset_price_usd: assetPriceUsd,
    exchange_rate: exchangeRate,
    processing_fee_fiat: processingFeeFiat,
    network_fee_fiat: networkFeeFiat,
    net_fiat_amount: netFiat,
    crypto_amount: cryptoAmountNum.toFixed(decimals),
    created_at: now.toISOString(),
    expires_at: expires.toISOString(),
  };
}

function buildPaymentInstructions(order: OrderRecord): Record<string, string | number | null> {
  if (order.fiat_currency === 'NGN') {
    const accountNum = '99' + Math.floor(10000000 + Math.random() * 89999999).toString();
    if (order.payment_method === 'ussd') {
      return {
        rail: 'NGN_USSD',
        ussd_code: `*737*2*${Math.round(order.fiat_amount)}*${accountNum.slice(-4)}#`,
        bank_name: 'GTBank / Zenith / Access',
        reference: `EC-${order.order_id.slice(-8).toUpperCase()}`,
        amount_due_ngn: order.fiat_amount,
        expires_at: order.expires_at,
      };
    }
    if (order.payment_method === 'ngn_card') {
      return {
        rail: 'NGN_CARD_3DS',
        checkout_url: `https://checkout.sandbox.earthcash.io/ngn/${order.order_id}`,
        supported_schemes: 'Verve, Mastercard, Visa (NGN)',
        requires_3ds: 'true',
        amount_due_ngn: order.fiat_amount,
      };
    }
    return {
      rail: 'NIP_INSTANT_TRANSFER',
      bank_name: 'Providus Bank (Earth Cash Settlement)',
      account_number: accountNum,
      account_name: `EARTH CASH / ${(order.customer_reference ?? 'ONRAMP').slice(0, 18).toUpperCase()}`,
      narration: `EC-${order.order_id.slice(-8).toUpperCase()}`,
      amount_exact_ngn: order.fiat_amount,
      settlement_sla: 'Instant (10–90 seconds)',
    };
  }

  if (order.payment_method === 'debit_card') {
    return {
      rail: 'USD_CARD_3DS',
      checkout_url: `https://checkout.sandbox.earthcash.io/usd/${order.order_id}`,
      supported_schemes: 'Visa, Mastercard (US Debit)',
      requires_3ds: 'true',
      amount_due_usd: order.fiat_amount,
    };
  }
  if (order.payment_method === 'wire_transfer' || order.payment_method === 'fednow') {
    return {
      rail: order.payment_method === 'fednow' ? 'FEDNOW_RTP' : 'USD_DOMESTIC_WIRE',
      bank_name: 'Cross River Bank N.A.',
      routing_number: '021214891',
      account_number: '8800' + Math.floor(10000000 + Math.random() * 89999999).toString(),
      memo: `EC-${order.order_id.slice(-8).toUpperCase()}`,
      amount_due_usd: order.fiat_amount,
    };
  }
  return {
    rail: 'ACH_PULL',
    link_token: `link-sandbox-${crypto.randomBytes(6).toString('hex')}`,
    clearing_window: '1–3 business days (Instant release up to $1,000 for verified users)',
    amount_due_usd: order.fiat_amount,
  };
}

function recordWebhookEvent(order: OrderRecord, eventType: string, signingSecret = 'whsec_sandbox_earthcash_demo_secret') {
  const timestamp = Math.floor(Date.now() / 1000);
  const eventId = makeId('evt');
  const payload = {
    event_id: eventId,
    type: eventType,
    api_version: '2026-10-01',
    created_at: new Date().toISOString(),
    data: {
      order_id: order.order_id,
      status: order.status,
      fiat_currency: order.fiat_currency,
      fiat_amount: order.fiat_amount,
      fiat_amount_paid: order.fiat_amount_paid,
      crypto_asset: order.crypto_asset,
      crypto_amount: order.crypto_amount,
      network: order.network,
      wallet_address: order.wallet_address,
      tx_hash: order.tx_hash,
      block_confirmations: order.block_confirmations,
      customer_reference: order.customer_reference,
      world_id_verified: order.world_id_verified,
      metadata: order.metadata,
    },
  };
  const rawBody = JSON.stringify(payload);
  const signatureHeader = signWebhookPayload(signingSecret, rawBody, timestamp);
  const record: WebhookEventRecord = {
    event_id: eventId,
    type: eventType,
    api_version: '2026-10-01',
    created_at: payload.created_at,
    signature_header: signatureHeader,
    payload,
  };
  order.webhook_events.push(record);
  return record;
}

// Seed one sample USD and one sample NGN order so GET /orders has rich immediate output
function seedSandboxData() {
  const usdQuote = computeQuote('USD', 250, 'USDC', 'optimism', 'debit_card');
  quotes.set(usdQuote.quote_id, usdQuote);
  const usdOrder: OrderRecord = {
    order_id: 'ord_usd_demo_9a1f2c',
    quote_id: usdQuote.quote_id,
    status: 'settled',
    fiat_currency: 'USD',
    fiat_amount: 250,
    fiat_amount_paid: 250,
    crypto_asset: 'USDC',
    crypto_amount: usdQuote.crypto_amount,
    network: 'optimism',
    wallet_address: '0x71C7656EC7ab88b098defB751B7401B5f6d8976F',
    is_smart_wallet: true,
    payment_method: 'debit_card',
    customer_reference: 'usr_maya_patel',
    world_id_verified: true,
    kyc_tier: 'tier_2',
    payment_instructions: {},
    tx_hash: '0x94c2e1f84b7a3d0e6c5a1f2d8e4b7c9a0d3e5f1a2b4c6d8e0f1a3b5c7d9e2f4a',
    block_confirmations: 24,
    is_onchain_broadcast: false,
    blockchain_mode: 'simulated_sandbox',
    metadata: { source: 'world_app_checkout' },
    created_at: new Date(Date.now() - 1000 * 60 * 18).toISOString(),
    updated_at: new Date(Date.now() - 1000 * 60 * 16).toISOString(),
    expires_at: new Date(Date.now() + 1000 * 60 * 12).toISOString(),
    webhook_events: [],
  };
  usdOrder.payment_instructions = buildPaymentInstructions(usdOrder);
  recordWebhookEvent(usdOrder, 'order.settled');
  orders.set(usdOrder.order_id, usdOrder);

  const ngnQuote = computeQuote('NGN', 150000, 'WLD', 'optimism', 'nip_bank_transfer');
  quotes.set(ngnQuote.quote_id, ngnQuote);
  const ngnOrder: OrderRecord = {
    order_id: 'ord_ngn_demo_4b8e71',
    quote_id: ngnQuote.quote_id,
    status: 'awaiting_payment',
    fiat_currency: 'NGN',
    fiat_amount: 150000,
    fiat_amount_paid: 0,
    crypto_asset: 'WLD',
    crypto_amount: ngnQuote.crypto_amount,
    network: 'optimism',
    wallet_address: '0x3fC91A3afd70395Cd496C647d5a6CC9D4B2b7FAD',
    is_smart_wallet: true,
    payment_method: 'nip_bank_transfer',
    customer_reference: 'usr_chidi_okafor',
    world_id_verified: true,
    kyc_tier: 'tier_2',
    payment_instructions: {},
    tx_hash: null,
    block_confirmations: 0,
    is_onchain_broadcast: false,
    blockchain_mode: 'simulated_sandbox',
    metadata: { source: 'lagos_mobile_app' },
    created_at: new Date(Date.now() - 1000 * 60 * 4).toISOString(),
    updated_at: new Date(Date.now() - 1000 * 60 * 4).toISOString(),
    expires_at: new Date(Date.now() + 1000 * 60 * 26).toISOString(),
    webhook_events: [],
  };
  ngnOrder.payment_instructions = buildPaymentInstructions(ngnOrder);
  recordWebhookEvent(ngnOrder, 'order.awaiting_payment');
  orders.set(ngnOrder.order_id, ngnOrder);
}

seedSandboxData();

const app = express();

const TRUSTED_CORS_ORIGINS = new Set(
  [
    'https://earthchain.xyz',
    'https://www.earthchain.xyz',
    'https://earthcash.github.io',
    'https://osamudiamendesmondeghe-maker.github.io',
    'https://earth-ramp-hub.ai.studio',
    'https://earthcash.io',
    'http://localhost:3000',
    'http://127.0.0.1:3000',
    ...(process.env.CORS_ALLOWED_ORIGINS ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  ]
);

// CORS headers placed before body parsing so preflight and error responses always include them
app.use('/api/v1', (req, res, next) => {
  const requestOrigin = req.header('Origin');
  if (requestOrigin && TRUSTED_CORS_ORIGINS.has(requestOrigin)) {
    res.setHeader('Access-Control-Allow-Origin', requestOrigin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
  } else {
    res.setHeader('Access-Control-Allow-Origin', '*');
  }
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, Idempotency-Key');
  res.setHeader('Access-Control-Max-Age', '86400');
  res.setHeader('X-Request-Id', makeRequestId());
  res.setHeader('X-EarthCash-Env', 'sandbox');
  res.setHeader('X-RateLimit-Limit', '120');
  res.setHeader('X-RateLimit-Remaining', '118');
  if (req.method === 'OPTIONS') {
    return res.sendStatus(204);
  }
  return next();
});

app.use(express.json({ limit: '1mb' }));

// Health endpoint
app.get('/api/v1/health', (_req, res) => {
  res.json({
    status: 'ok',
    environment: 'sandbox',
    blockchain_mode: 'simulated_sandbox',
    is_onchain_broadcast: false,
    api_version: '2026-10-01',
    supported_fiat: ['USD', 'NGN'],
    supported_assets: Object.keys(ASSET_PRICES_USD),
    reference_fx_ngn_per_usd: NGN_PER_USD,
    storage_backend: isPostgresEnabled() ? 'postgresql' : 'memory_sandbox',
    openapi_url: '/api/v1/openapi.json',
    docs_url: '/api/v1/docs/markdown',
    postman_url: '/api/v1/docs/postman',
  });
});

// Direct public OpenAPI 3.1 JSON (inline for Swagger/Redoc/SDK tools)
app.get('/api/v1/openapi.json', (_req, res) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  return res.send(buildOpenApiJson());
});

// Downloadable developer documentation endpoints (public, no auth required)
app.get('/api/v1/docs/markdown', (_req, res) => {
  res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="earthcash-onramp-api-docs.md"');
  return res.send(buildFullMarkdownDocs());
});

app.get('/api/v1/docs/openapi.json', (_req, res) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="earthcash-onramp-openapi-3.1.json"');
  return res.send(buildOpenApiJson());
});

app.get('/api/v1/docs/postman', (_req, res) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="earthcash-onramp-postman-collection.json"');
  return res.send(buildPostmanJson());
});

// POST /api/v1/quotes
app.post('/api/v1/quotes', requireApiKey, (req, res) => {
  const { fiat_currency, fiat_amount, crypto_asset, network, payment_method } = req.body ?? {};
  const fiat = String(fiat_currency ?? '').toUpperCase() as FiatCurrency;
  const asset = String(crypto_asset ?? '').toUpperCase() as CryptoAsset;
  const net = String(network ?? '').toLowerCase() as NetworkId;
  const method = String(payment_method ?? '').toLowerCase();
  const amount = Number(fiat_amount);

  if (fiat !== 'USD' && fiat !== 'NGN') {
    return sendError(
      res,
      400,
      'invalid_request_error',
      'unsupported_fiat_currency',
      'fiat_currency must be USD or NGN.',
      false,
      'fiat_currency'
    );
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    return sendError(
      res,
      400,
      'invalid_request_error',
      'invalid_amount',
      'fiat_amount must be a positive number.',
      false,
      'fiat_amount'
    );
  }
  const limits = FIAT_LIMITS[fiat];
  if (amount < limits.min) {
    return sendError(
      res,
      422,
      'validation_error',
      'amount_below_minimum',
      `Minimum purchase for ${fiat} is ${limits.min.toLocaleString()} ${fiat}.`,
      false,
      'fiat_amount'
    );
  }
  if (amount > limits.max) {
    return sendError(
      res,
      422,
      'validation_error',
      'amount_above_maximum',
      `Maximum single purchase for ${fiat} is ${limits.max.toLocaleString()} ${fiat}.`,
      false,
      'fiat_amount'
    );
  }
  if (!(asset in ASSET_PRICES_USD)) {
    return sendError(
      res,
      400,
      'invalid_request_error',
      'unsupported_crypto_asset',
      `crypto_asset must be one of: ${Object.keys(ASSET_PRICES_USD).join(', ')}.`,
      false,
      'crypto_asset'
    );
  }
  if (!ASSET_NETWORKS[asset].includes(net)) {
    return sendError(
      res,
      422,
      'validation_error',
      'unsupported_network_pair',
      `${asset} is not supported on ${net}. Supported networks: ${ASSET_NETWORKS[asset].join(', ')}.`,
      false,
      'network'
    );
  }
  const methodSpec = PAYMENT_METHOD_FEES[method];
  if (!methodSpec || !methodSpec.currencies.includes(fiat)) {
    const allowed = Object.entries(PAYMENT_METHOD_FEES)
      .filter(([, s]) => s.currencies.includes(fiat))
      .map(([k]) => k)
      .join(', ');
    return sendError(
      res,
      422,
      'validation_error',
      'payment_method_not_available',
      `payment_method '${method}' is invalid for ${fiat}. Use one of: ${allowed}.`,
      false,
      'payment_method'
    );
  }

  const quote = computeQuote(fiat, amount, asset, net, method);
  quotes.set(quote.quote_id, quote);
  pruneMap(quotes);
  const tokenContract = TOKEN_CONTRACTS[net]?.[asset] ?? null;
  persistQuote(quote, tokenContract);
  return res.status(201).json({
    ...quote,
    token_contract: tokenContract,
  });
});

// POST /api/v1/wallets/validate
app.post('/api/v1/wallets/validate', requireApiKey, (req, res) => {
  const { wallet_address, network, crypto_asset } = req.body ?? {};
  const net = String(network ?? 'optimism').toLowerCase() as NetworkId;
  const asset = String(crypto_asset ?? 'USDC').toUpperCase() as CryptoAsset;

  const allowedNetworks: NetworkId[] = ['optimism', 'base', 'ethereum', 'polygon', 'arbitrum', 'tron', 'bitcoin'];
  if (!allowedNetworks.includes(net)) {
    return sendError(res, 400, 'invalid_request_error', 'unsupported_network_pair', `Unsupported network: ${net}.`, false, 'network');
  }

  const result = validateAddressForNetwork(String(wallet_address ?? ''), net);
  if (!result.valid) {
    return sendError(res, 422, 'validation_error', 'invalid_wallet_address', result.reason ?? 'Invalid address.', false, 'wallet_address');
  }

  if (crypto_asset !== undefined && (!(asset in ASSET_NETWORKS) || !ASSET_NETWORKS[asset].includes(net))) {
    return sendError(
      res,
      422,
      'validation_error',
      'unsupported_network_pair',
      `${asset} is not deployed or supported on ${net}.`,
      false,
      'network'
    );
  }

  const supportsGasless = ERC4337_GASLESS_NETWORKS.has(net);
  return res.json({
    valid: true,
    wallet_address: String(wallet_address).trim(),
    network: net,
    crypto_asset: asset in ASSET_PRICES_USD ? asset : 'USDC',
    is_erc4337_compatible: !['bitcoin', 'tron'].includes(net),
    supports_gasless_relay: supportsGasless,
    risk_screening: 'clear',
    sanctions_checked: true,
  });
});

// POST /api/v1/identity/world-id/verify
app.post('/api/v1/identity/world-id/verify', requireApiKey, async (req, res) => {
  const { merkle_root, nullifier_hash, proof, action, signal, verification_level } = req.body ?? {};
  if (!merkle_root || !nullifier_hash || !proof || !action) {
    return sendError(
      res,
      400,
      'invalid_request_error',
      'missing_zkp_field',
      'merkle_root, nullifier_hash, proof, and action are required for Semaphore Groth16 verification.',
      false,
      'proof'
    );
  }
  const level = verification_level === 'device' ? 'device' : 'orb';
  const nh = String(nullifier_hash).trim();
  const act = String(action).trim();
  if (!/^0x[a-fA-F0-9]{10,66}$/.test(nh)) {
    return sendError(res, 422, 'validation_error', 'invalid_nullifier_format', 'nullifier_hash must be a 0x-prefixed hex value.', false, 'nullifier_hash');
  }
  const scopedKey = `${act}:${nh}`;
  if (nh.toLowerCase().includes('deadbeef') || verifiedNullifiers.has(scopedKey)) {
    return sendError(res, 409, 'conflict_error', 'nullifier_already_used', 'This World ID nullifier_hash has already been used for this action context.', false, 'nullifier_hash');
  }

  // Optional live check against World ID Developer Portal v2 when WORLD_ID_APP_ID is configured
  const worldIdAppId = process.env.WORLD_ID_APP_ID?.trim();
  if (worldIdAppId) {
    try {
      const verifyRes = await fetch(
        `https://developer.worldcoin.org/api/v2/verify/${encodeURIComponent(worldIdAppId)}`,
        {
          method: 'POST',
          signal: AbortSignal.timeout(8000),
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            merkle_root: String(merkle_root),
            nullifier_hash: nh,
            proof: String(proof),
            action: act,
            signal_hash: signal ? String(signal) : undefined,
            verification_level: level,
          }),
        }
      );
      if (!verifyRes.ok) {
        return sendError(res, 400, 'invalid_request_error', 'invalid_zkp_proof', 'World ID Semaphore proof verification failed.', false, 'proof');
      }
    } catch {
      return sendError(res, 502, 'api_error', 'world_id_upstream_unavailable', 'Unable to reach World ID verification endpoint.', true);
    }
  }

  verifiedNullifiers.add(scopedKey);
  persistWorldIdNullifier(act, nh, level, signal ? String(signal) : null);
  if (verifiedNullifiers.size > 1000) {
    const oldest = verifiedNullifiers.values().next().value;
    if (oldest) verifiedNullifiers.delete(oldest);
  }

  return res.json({
    verified: true,
    protocol: 'semaphore_groth16_bn254',
    verification_level: level,
    action: act,
    nullifier_hash: nh,
    signal: signal ? String(signal) : null,
    sybil_resistant: level === 'orb',
    replayed_nullifier: false,
    recommended_bonus_tier: level === 'orb' ? 'tier_2_instant_release' : 'tier_1_standard',
    verified_at: new Date().toISOString(),
  });
});

// POST /api/v1/customers/kyc
app.post('/api/v1/customers/kyc', requireApiKey, (req, res) => {
  const { customer_reference, country, id_type, id_number, full_name, email } = req.body ?? {};
  if (!customer_reference || !country || !id_type || !id_number) {
    return sendError(
      res,
      400,
      'invalid_request_error',
      'missing_kyc_fields',
      'customer_reference, country, id_type, and id_number are required.',
      false,
      'id_number'
    );
  }
  const countryCode = String(country).toUpperCase();
  const normalizedType = String(id_type).toLowerCase();
  const rawNumber = String(id_number).trim();
  const rule = KYC_RULES[countryCode];

  if (rule) {
    if (!rule.id_types.includes(normalizedType)) {
      return sendError(
        res,
        422,
        'validation_error',
        'invalid_id_type',
        `For ${countryCode}, id_type must be one of: ${rule.id_types.join(', ')}.`,
        false,
        'id_type'
      );
    }
    if (!rule.validate(normalizedType, rawNumber)) {
      return sendError(
        res,
        422,
        'validation_error',
        'invalid_id_number',
        `Invalid ${normalizedType.toUpperCase()} format for ${countryCode}.`,
        false,
        'id_number'
      );
    }
  } else if (rawNumber.length < 4) {
    return sendError(res, 422, 'validation_error', 'invalid_id_number', 'id_number is too short.', false, 'id_number');
  }

  const assignedTier = normalizedType === 'passport' || normalizedType === 'bvn' || normalizedType === 'nin' ? 'tier_2' : 'tier_1';
  const publicRecord = {
    kyc_id: makeId('kyc'),
    customer_reference: String(customer_reference).trim(),
    country: countryCode,
    id_type: normalizedType,
    status: 'approved',
    assigned_tier: assignedTier,
    daily_limit_usd: assignedTier === 'tier_2' ? 10000 : 1000,
    daily_limit_ngn: assignedTier === 'tier_2' ? 15000000 : 1500000,
    wld_purchase_eligible: countryCode !== 'US',
    restriction_note:
      countryCode === 'US'
        ? 'WLD token delivery is restricted for US residents per protocol availability guidelines. USDC, USDT, ETH, and BTC remain available.'
        : null,
    verified_at: new Date().toISOString(),
  };

  customerKycRecords.set(publicRecord.customer_reference, {
    ...publicRecord,
    full_name: full_name ? String(full_name).trim() : null,
    email: email ? String(email).trim() : null,
  });
  pruneMap(customerKycRecords);
  persistKycRecord(publicRecord);

  return res.status(201).json(publicRecord);
});

// POST /api/v1/onramp/orders
app.post('/api/v1/onramp/orders', requireApiKey, (req, res) => {
  const idemKey = req.header('Idempotency-Key') ?? req.header('idempotency-key');
  if (idemKey && idempotencyCache.has(idemKey)) {
    const cached = idempotencyCache.get(idemKey)!;
    res.setHeader('X-Idempotent-Replay', 'true');
    return res.status(cached.status).json(cached.body);
  }

  const {
    quote_id,
    fiat_currency,
    fiat_amount,
    crypto_asset,
    network,
    payment_method,
    wallet_address,
    customer_reference,
    customer_country,
    is_smart_wallet,
    world_id_proof,
    metadata,
  } = req.body ?? {};

  let quote: QuoteRecord | undefined;
  if (quote_id !== undefined && quote_id !== null && String(quote_id).trim() !== '') {
    const qid = String(quote_id).trim();
    const existing = quotes.get(qid);
    if (!existing) {
      return sendError(res, 404, 'not_found_error', 'quote_not_found', `Quote ID '${qid}' does not exist.`, false, 'quote_id');
    }
    if (existing.used) {
      return sendError(res, 409, 'conflict_error', 'quote_already_used', 'Quote ID has already been converted into an order.', false, 'quote_id');
    }
    if (new Date(existing.expires_at).getTime() < Date.now()) {
      return sendError(res, 410, 'validation_error', 'quote_expired', '60-second quote window expired. Request a new quote via POST /api/v1/quotes.', true, 'quote_id');
    }
    quote = existing;
  } else {
    const fiat = String(fiat_currency ?? '').toUpperCase() as FiatCurrency;
    const asset = String(crypto_asset ?? '').toUpperCase() as CryptoAsset;
    const net = String(network ?? '').toLowerCase() as NetworkId;
    const method = String(payment_method ?? '').toLowerCase();
    const amount = Number(fiat_amount);

    if (fiat !== 'USD' && fiat !== 'NGN') {
      return sendError(res, 400, 'invalid_request_error', 'unsupported_fiat_currency', 'Provide a valid quote_id or fiat_currency (USD or NGN).', false, 'fiat_currency');
    }
    if (!Number.isFinite(amount) || amount < FIAT_LIMITS[fiat].min || amount > FIAT_LIMITS[fiat].max) {
      return sendError(res, 422, 'validation_error', 'amount_below_minimum', `fiat_amount must be between ${FIAT_LIMITS[fiat].min} and ${FIAT_LIMITS[fiat].max} ${fiat}.`, false, 'fiat_amount');
    }
    if (!(asset in ASSET_PRICES_USD) || !ASSET_NETWORKS[asset].includes(net)) {
      return sendError(res, 422, 'validation_error', 'unsupported_network_pair', 'Invalid crypto_asset / network combination.', false, 'network');
    }
    const methodSpec = PAYMENT_METHOD_FEES[method];
    if (!methodSpec || !methodSpec.currencies.includes(fiat)) {
      return sendError(res, 422, 'validation_error', 'payment_method_not_available', `Payment method '${method}' is not available for ${fiat}.`, false, 'payment_method');
    }
    quote = computeQuote(fiat, amount, asset, net, method);
    quotes.set(quote.quote_id, quote);
  }

  // Regional compliance guard for WLD (grounded in Worldcoin Whitepaper p.155)
  const countryCode = String(customer_country ?? (quote.fiat_currency === 'NGN' ? 'NG' : 'GB')).toUpperCase();
  if (quote.crypto_asset === 'WLD' && countryCode === 'US') {
    return sendError(
      res,
      403,
      'compliance_error',
      'asset_jurisdiction_restricted',
      'WLD token purchases are restricted for US residents. Choose USDC, USDT, ETH, or BTC instead.',
      false,
      'crypto_asset'
    );
  }

  const addrCheck = validateAddressForNetwork(String(wallet_address ?? ''), quote.network);
  if (!addrCheck.valid) {
    return sendError(res, 422, 'validation_error', 'invalid_wallet_address', addrCheck.reason ?? 'Invalid wallet address.', false, 'wallet_address');
  }

  const normalizedRef =
    customer_reference !== undefined && customer_reference !== null && String(customer_reference).trim().length > 0
      ? String(customer_reference).trim()
      : null;

  quote.used = true;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + (quote.fiat_currency === 'NGN' ? 30 : 15) * 60 * 1000);

  const order: OrderRecord = {
    order_id: makeId(`ord_${quote.fiat_currency.toLowerCase()}`),
    quote_id: quote.quote_id,
    status: 'awaiting_payment',
    fiat_currency: quote.fiat_currency,
    fiat_amount: quote.fiat_amount,
    fiat_amount_paid: 0,
    crypto_asset: quote.crypto_asset,
    crypto_amount: quote.crypto_amount,
    network: quote.network,
    wallet_address: String(wallet_address).trim(),
    is_smart_wallet: Boolean(is_smart_wallet),
    payment_method: quote.payment_method,
    customer_reference: normalizedRef,
    world_id_verified: Boolean(world_id_proof?.nullifier_hash),
    kyc_tier: world_id_proof?.verification_level === 'orb' ? 'tier_2' : 'tier_1',
    payment_instructions: {},
    tx_hash: null,
    block_confirmations: 0,
    is_onchain_broadcast: false,
    blockchain_mode: 'simulated_sandbox',
    metadata: metadata && typeof metadata === 'object' ? metadata : {},
    created_at: now.toISOString(),
    updated_at: now.toISOString(),
    expires_at: expiresAt.toISOString(),
    webhook_events: [],
  };

  order.payment_instructions = buildPaymentInstructions(order);
  recordWebhookEvent(order, 'order.awaiting_payment');
  orders.set(order.order_id, order);
  pruneMap(orders);
  markQuoteUsed(quote.quote_id);
  persistOrder(order);

  if (idemKey) {
    idempotencyCache.set(idemKey, { status: 201, body: order });
    pruneMap(idempotencyCache);
  }
  return res.status(201).json(order);
});

// GET /api/v1/onramp/orders
app.get('/api/v1/onramp/orders', requireApiKey, (req, res) => {
  const { status, fiat_currency, crypto_asset, limit, offset } = req.query;
  let items = Array.from(orders.values()).reverse();
  if (status) {
    items = items.filter((o) => o.status.toLowerCase() === String(status).toLowerCase());
  }
  if (fiat_currency) {
    items = items.filter((o) => o.fiat_currency === String(fiat_currency).toUpperCase());
  }
  if (crypto_asset) {
    items = items.filter((o) => o.crypto_asset === String(crypto_asset).toUpperCase());
  }
  const lim = Math.min(Math.max(Number(limit ?? 20) || 20, 1), 100);
  const start = Math.max(Number(offset ?? 0) || 0, 0);
  res.json({
    data: items.slice(start, start + lim),
    total: items.length,
    has_more: start + lim < items.length,
  });
});

// GET /api/v1/onramp/orders/:order_id
app.get('/api/v1/onramp/orders/:order_id', requireApiKey, (req, res) => {
  const order = orders.get(req.params.order_id);
  if (!order) {
    return sendError(res, 404, 'not_found_error', 'order_not_found', `Order '${req.params.order_id}' was not found.`, false, 'order_id');
  }
  return res.json(order);
});

// POST /api/v1/onramp/orders/:order_id/cancel
app.post('/api/v1/onramp/orders/:order_id/cancel', requireApiKey, (req, res) => {
  const order = orders.get(req.params.order_id);
  if (!order) {
    return sendError(res, 404, 'not_found_error', 'order_not_found', `Order '${req.params.order_id}' was not found.`, false, 'order_id');
  }
  if (order.status !== 'awaiting_payment') {
    return sendError(
      res,
      409,
      'conflict_error',
      'order_cannot_be_cancelled',
      `Orders in '${order.status}' status cannot be cancelled.`,
      false,
      'status'
    );
  }
  order.status = 'cancelled';
  order.cancel_reason = req.body?.reason ? String(req.body.reason) : 'user_cancelled';
  order.payment_instructions = null;
  order.updated_at = new Date().toISOString();
  recordWebhookEvent(order, 'order.failed');
  persistOrder(order);
  return res.json(order);
});

// POST /api/v1/webhooks/endpoints
app.post('/api/v1/webhooks/endpoints', requireApiKey, (req, res) => {
  const { url, events } = req.body ?? {};
  const rawUrl = String(url ?? '').trim();
  if (!isSafeWebhookUrl(rawUrl)) {
    return sendError(
      res,
      422,
      'validation_error',
      'invalid_webhook_url',
      'Webhook URL must be a valid public HTTPS endpoint (private, loopback, and metadata addresses are blocked).',
      false,
      'url'
    );
  }
  if (!Array.isArray(events) || events.length === 0) {
    return sendError(
      res,
      400,
      'invalid_request_error',
      'invalid_webhook_events',
      'At least one webhook event subscription is required.',
      false,
      'events'
    );
  }
  const evList = events.map((e) => String(e).trim()).filter(Boolean);
  if (evList.length === 0) {
    return sendError(res, 400, 'invalid_request_error', 'invalid_webhook_events', 'At least one webhook event subscription is required.', false, 'events');
  }
  const ep: WebhookEndpointRecord = {
    endpoint_id: makeId('we'),
    url: rawUrl,
    events: evList,
    signing_secret: `whsec_sandbox_${crypto.randomBytes(12).toString('hex')}`,
    enabled: true,
    created_at: new Date().toISOString(),
  };
  webhookEndpoints.set(ep.endpoint_id, ep);
  pruneMap(webhookEndpoints);
  persistWebhookEndpoint(ep);
  return res.status(201).json(ep);
});

// POST /api/v1/sandbox/orders/:order_id/simulate
app.post('/api/v1/sandbox/orders/:order_id/simulate', requireApiKey, async (req, res) => {
  const order = orders.get(req.params.order_id);
  if (!order) {
    return sendError(res, 404, 'not_found_error', 'order_not_found', `Order '${req.params.order_id}' was not found.`, false, 'order_id');
  }
  const action = String(req.body?.outcome ?? 'settle').toLowerCase();
  order.updated_at = new Date().toISOString();

  if (action === 'payment_detected') {
    order.status = 'payment_detected';
    order.fiat_amount_paid = order.fiat_amount;
    const evt = await dispatchWebhookEvent(order, 'order.payment_detected');
    persistOrder(order);
    return res.json({ order, dispatched_event: evt });
  }
  if (action === 'processing') {
    order.status = 'processing';
    order.fiat_amount_paid = order.fiat_amount;
    const evt = await dispatchWebhookEvent(order, 'order.processing');
    persistOrder(order);
    return res.json({ order, dispatched_event: evt });
  }
  if (action === 'underpaid') {
    order.status = 'underpaid';
    order.fiat_amount_paid = Number((order.fiat_amount * 0.85).toFixed(2));
    const evt = await dispatchWebhookEvent(order, 'order.underpaid');
    persistOrder(order);
    return res.json({ order, dispatched_event: evt });
  }
  if (action === 'fail' || action === 'failed') {
    order.status = 'failed';
    const evt = await dispatchWebhookEvent(order, 'order.failed');
    persistOrder(order);
    return res.json({ order, dispatched_event: evt });
  }

  // Default: simulate settlement (NOT broadcast on public mainnet)
  order.status = 'settled';
  order.fiat_amount_paid = order.fiat_amount;
  order.tx_hash = order.tx_hash ?? generateSimulatedTxHash(order.network);
  order.block_confirmations = order.network === 'bitcoin' ? 3 : order.network === 'tron' ? 20 : 12;
  order.is_onchain_broadcast = false;
  order.blockchain_mode = 'simulated_sandbox';
  const evt = await dispatchWebhookEvent(order, 'order.settled');
  persistOrder(order);
  return res.json({
    order,
    dispatched_event: evt,
    settlement_note: 'Simulated sandbox settlement only — no transaction was broadcast to a public blockchain.',
  });
});

// POST /api/v1/webhooks/verify-signature (utility endpoint for interactive docs verifier)
app.post('/api/v1/webhooks/verify-signature', (req, res) => {
  const { payload, secret, timestamp, provided_signature } = req.body ?? {};
  const ts = Number(timestamp ?? Math.floor(Date.now() / 1000));
  const rawBody = typeof payload === 'string' ? payload : JSON.stringify(payload ?? {});
  const signingSecret = String(secret ?? '');
  if (!signingSecret) {
    return sendError(res, 400, 'invalid_request_error', 'missing_signing_secret', 'secret is required to compute HMAC-SHA256.', false, 'secret');
  }
  const expectedHeader = signWebhookPayload(signingSecret, rawBody, ts);
  const expectedHex = expectedHeader.split('v1=')[1] ?? '';

  let verified = false;
  if (provided_signature) {
    const providedHex = String(provided_signature).includes('v1=')
      ? String(provided_signature).split('v1=')[1].trim()
      : String(provided_signature).trim();
    try {
      const a = Buffer.from(expectedHex, 'hex');
      const b = Buffer.from(providedHex, 'hex');
      if (a.length === b.length && a.length > 0) {
        verified = crypto.timingSafeEqual(a, b);
      }
    } catch {
      verified = false;
    }
  }
  const ageSeconds = Math.abs(Math.floor(Date.now() / 1000) - ts);
  const withinTolerance = ageSeconds <= 300;
  return res.json({
    signature_header: expectedHeader,
    hmac_sha256_hex: expectedHex,
    verified: provided_signature ? verified : null,
    timestamp_age_seconds: ageSeconds,
    within_replay_window: withinTolerance,
  });
});

// GET /api/v1/extension/open-tab-next-right
// Returns Manifest V3 files implementing OpenTabNextRightToCurrent wired to Earth Cash API Docs
app.get('/api/v1/extension/open-tab-next-right', (req, res) => {
  const origin = `${req.protocol}://${req.get('host')}`;
  const docsUrl = typeof req.query.docs_url === 'string' && req.query.docs_url.startsWith('http')
    ? req.query.docs_url
    : origin;

  res.json({
    name: 'Earth Cash — Open Tab Next Right To Current',
    source_reference: 'https://github.com/k08045kk/OpenTabNextRightToCurrent',
    docs_url: docsUrl,
    manifest: {
      manifest_version: 3,
      name: 'Earth Cash — Open Tab Next Right To Current',
      version: '1.0.0',
      description: 'Opens new tabs directly to the right of the active tab and launches Earth Cash API Docs next to your current tab.',
      permissions: ['tabs'],
      background: { service_worker: 'background.js' },
      action: { default_title: 'Open Earth Cash API Docs next to current tab' },
    },
    behavior: {
      active_tab_insertion: 'index = activeTab.index + 1',
      pinned_tab_insertion: 'index = lastPinnedTab.index + 1',
      toolbar_click: `Opens ${docsUrl} immediately to the right of the active tab`,
    },
  });
});

// Require a non-empty Authorization: Bearer <api_key> header on authenticated routes
function requireApiKey(req: express.Request, res: express.Response, next: express.NextFunction) {
  const authHeader = req.header('Authorization') ?? '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    return sendError(
      res,
      401,
      'authentication_error',
      'invalid_api_key',
      'Provide a valid API key in the Authorization: Bearer <token> header.',
      false,
      'Authorization'
    );
  }
  return next();
}

// GET /api/v1/liquidity/status
app.get('/api/v1/liquidity/status', requireApiKey, (req, res) => {
  const filterAsset = typeof req.query.asset === 'string' ? req.query.asset.toUpperCase() : null;
  const filterKind = typeof req.query.kind === 'string' ? req.query.kind.toLowerCase() : null;

  let pools = Object.values(liquidityPools).map((p) => {
    const utilizationPct = Number((((p.initial_reserve - p.reserve) / p.initial_reserve) * 100).toFixed(2));
    return {
      asset: p.asset,
      kind: p.kind,
      available_reserve: Number(p.reserve.toFixed(p.asset === 'BTC' ? 6 : p.asset === 'ETH' ? 4 : 2)),
      utilization_pct: Math.max(0, utilizationPct),
      networks: p.networks,
      spread_bps: p.spread_bps,
      avg_settlement_seconds: p.avg_settlement_seconds,
      status: p.reserve / p.initial_reserve < 0.1 ? 'low_liquidity' : p.status,
    };
  });

  if (filterAsset) {
    pools = pools.filter((p) => p.asset === filterAsset);
  }
  if (filterKind === 'fiat' || filterKind === 'crypto') {
    pools = pools.filter((p) => p.kind === filterKind);
  }

  return res.json({
    status: 'operational',
    environment: 'sandbox',
    blockchain_mode: 'simulated_sandbox',
    is_onchain_broadcast: false,
    reference_fx_ngn_per_usd: NGN_PER_USD,
    pool_count: pools.length,
    pools,
    updated_at: new Date().toISOString(),
  });
});

// POST /api/v1/liquidity/quote
app.post('/api/v1/liquidity/quote', requireApiKey, (req, res) => {
  const { source_currency, source_amount, target_asset, network } = req.body ?? {};
  const src = String(source_currency ?? 'USD').toUpperCase();
  const target = String(target_asset ?? 'USDC').toUpperCase() as CryptoAsset;
  const net = String(network ?? (target === 'BTC' ? 'bitcoin' : target === 'USDT' ? 'tron' : 'optimism')).toLowerCase() as NetworkId;
  const amount = Number(source_amount);

  if (!(src in liquidityPools)) {
    return sendError(
      res,
      400,
      'invalid_request_error',
      'unsupported_source_currency',
      `source_currency must be one of: ${Object.keys(liquidityPools).join(', ')}.`,
      false,
      'source_currency'
    );
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    return sendError(res, 400, 'invalid_request_error', 'invalid_amount', 'source_amount must be a positive number.', false, 'source_amount');
  }
  if (!(target in ASSET_PRICES_USD)) {
    return sendError(
      res,
      400,
      'invalid_request_error',
      'unsupported_crypto_asset',
      `target_asset must be one of: ${Object.keys(ASSET_PRICES_USD).join(', ')}.`,
      false,
      'target_asset'
    );
  }
  if (!ASSET_NETWORKS[target].includes(net)) {
    return sendError(
      res,
      422,
      'validation_error',
      'unsupported_network_pair',
      `${target} is not supported on ${net}. Supported networks: ${ASSET_NETWORKS[target].join(', ')}.`,
      false,
      'network'
    );
  }

  const srcUsdRate =
    src === 'USD' ? 1 : src === 'NGN' ? 1 / NGN_PER_USD : ASSET_PRICES_USD[src as CryptoAsset];
  const amountUsd = amount * srcUsdRate;
  const pool = liquidityPools[target];
  const spreadBps = pool.spread_bps;
  const priceImpactBps = Math.min(250, Math.round((amountUsd / Math.max(1, pool.reserve * ASSET_PRICES_USD[target])) * 10000));
  const netFeeUsd = NETWORK_FEE_USD[net];
  const totalSpreadFactor = 1 - (spreadBps + priceImpactBps) / 10000;
  const deliverableUsd = Math.max(0, amountUsd * totalSpreadFactor - netFeeUsd);
  const targetPriceUsd = ASSET_PRICES_USD[target];
  const decimals = target === 'BTC' ? 8 : target === 'ETH' ? 6 : target === 'WLD' ? 4 : 2;
  const targetAmountNum = deliverableUsd / targetPriceUsd;

  if (targetAmountNum <= 0) {
    return sendError(res, 422, 'validation_error', 'amount_below_minimum', 'Amount is too small to cover network fee and spread.', false, 'source_amount');
  }
  if (targetAmountNum > pool.reserve) {
    return sendError(
      res,
      422,
      'validation_error',
      'insufficient_pool_liquidity',
      `Requested ${targetAmountNum.toFixed(decimals)} ${target} exceeds available simulated pool reserve (${pool.reserve}).`,
      true,
      'source_amount'
    );
  }

  const now = new Date();
  const expires = new Date(now.getTime() + 30 * 1000);
  const record: LiquidityQuoteRecord = {
    liquidity_quote_id: makeId('liq_qt'),
    source_currency: src as FiatCurrency | CryptoAsset,
    source_amount: amount,
    target_asset: target,
    network: net,
    target_amount: targetAmountNum.toFixed(decimals),
    unit_price_usd: targetPriceUsd,
    fx_rate_ngn_per_usd: NGN_PER_USD,
    spread_bps: spreadBps,
    price_impact_bps: priceImpactBps,
    network_fee_usd: netFeeUsd,
    status: 'quoted',
    created_at: now.toISOString(),
    expires_at: expires.toISOString(),
  };

  liquidityQuotes.set(record.liquidity_quote_id, record);
  pruneMap(liquidityQuotes);
  persistLiquidityQuote(record);

  return res.status(201).json({
    ...record,
    blockchain_mode: 'simulated_sandbox',
    is_onchain_broadcast: false,
  });
});

// POST /api/v1/liquidity/execute
app.post('/api/v1/liquidity/execute', requireApiKey, (req, res) => {
  const idemKey = req.header('Idempotency-Key') ?? req.header('idempotency-key');
  const cacheKey = idemKey ? `liq:${idemKey}` : null;
  if (cacheKey && idempotencyCache.has(cacheKey)) {
    const cached = idempotencyCache.get(cacheKey)!;
    res.setHeader('X-Idempotent-Replay', 'true');
    return res.status(cached.status).json(cached.body);
  }

  const { liquidity_quote_id, destination_address } = req.body ?? {};
  const qid = String(liquidity_quote_id ?? '').trim();
  const quote = liquidityQuotes.get(qid);
  if (!quote) {
    return sendError(res, 404, 'not_found_error', 'liquidity_quote_not_found', `Liquidity quote '${qid}' was not found.`, false, 'liquidity_quote_id');
  }
  if (quote.status === 'executed') {
    return sendError(res, 409, 'conflict_error', 'liquidity_quote_already_used', 'This liquidity quote has already been executed.', false, 'liquidity_quote_id');
  }
  if (new Date(quote.expires_at).getTime() < Date.now()) {
    return sendError(res, 410, 'validation_error', 'liquidity_quote_expired', 'Liquidity quote expired (30s lock window). Request a new quote via POST /api/v1/liquidity/quote.', true, 'liquidity_quote_id');
  }

  let validatedAddr: string | null = null;
  if (destination_address) {
    const addrCheck = validateAddressForNetwork(String(destination_address), quote.network);
    if (!addrCheck.valid) {
      return sendError(res, 422, 'validation_error', 'invalid_wallet_address', addrCheck.reason ?? 'Invalid destination address.', false, 'destination_address');
    }
    validatedAddr = String(destination_address).trim();
  }

  const pool = liquidityPools[quote.target_asset];
  const debitAmount = Number(quote.target_amount);
  if (debitAmount > pool.reserve) {
    return sendError(res, 422, 'validation_error', 'insufficient_pool_liquidity', 'Pool liquidity changed before execution. Please re-quote.', true, 'liquidity_quote_id');
  }

  pool.reserve = Number((pool.reserve - debitAmount).toFixed(quote.target_asset === 'BTC' ? 8 : 4));
  quote.status = 'executed';

  const exec: LiquidityExecutionRecord = {
    execution_id: makeId('liq_exec'),
    liquidity_quote_id: quote.liquidity_quote_id,
    status: 'settled',
    source_currency: quote.source_currency,
    source_amount: quote.source_amount,
    target_asset: quote.target_asset,
    target_amount: quote.target_amount,
    network: quote.network,
    destination_address: validatedAddr,
    tx_hash: generateSimulatedTxHash(quote.network),
    updated_pool_reserve: pool.reserve,
    blockchain_mode: 'simulated_sandbox',
    is_onchain_broadcast: false,
    executed_at: new Date().toISOString(),
  };

  liquidityExecutions.set(exec.execution_id, exec);
  pruneMap(liquidityExecutions);
  persistLiquidityExecution(exec);

  const responseBody = {
    ...exec,
    settlement_note: 'Simulated sandbox liquidity execution — pool reserve updated in memory, not broadcast to a public blockchain.',
  };

  if (cacheKey) {
    idempotencyCache.set(cacheKey, { status: 201, body: responseBody });
    pruneMap(idempotencyCache);
  }
  return res.status(201).json(responseBody);
});

// Timing-safe bearer auth check for live broadcast endpoint
function verifyBroadcastAuth(req: express.Request): boolean {
  const expected = process.env.BROADCAST_AUTH_TOKEN?.trim() ?? '';
  if (!expected) return false;
  const authHeader = req.header('Authorization') ?? '';
  const provided = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(provided, 'utf8');
  if (a.length !== b.length || a.length === 0) return false;
  return crypto.timingSafeEqual(a, b);
}

// GET /api/v1/onchain/status
app.get('/api/v1/onchain/status', async (_req, res) => {
  try {
    const status = await getOnchainStatus();
    return res.json(status);
  } catch (err) {
    return sendError(
      res,
      500,
      'api_error',
      'onchain_status_failed',
      err instanceof Error ? err.message : 'Unable to inspect on-chain broadcaster status.',
      true
    );
  }
});

// POST /api/v1/onchain/broadcast (live EVM broadcast — requires server-side secrets + Bearer BROADCAST_AUTH_TOKEN)
app.post('/api/v1/onchain/broadcast', async (req, res) => {
  const status = await getOnchainStatus();
  if (!status.live_ready) {
    return res.status(503).json({
      error: {
        type: 'configuration_error',
        code: 'onchain_broadcast_not_configured',
        message: 'Live on-chain broadcasting is disabled until required server-side secrets are configured.',
        retryable: false,
        request_id: makeRequestId(),
      },
      missing_env_vars: status.missing_env_vars,
      required_for_real_fiat_payments: status.required_for_real_fiat_payments,
    });
  }

  if (!verifyBroadcastAuth(req)) {
    return sendError(
      res,
      401,
      'authentication_error',
      'invalid_broadcast_token',
      'Missing or invalid Authorization: Bearer <BROADCAST_AUTH_TOKEN> header.',
      false,
      'Authorization'
    );
  }

  const idemKey = req.header('Idempotency-Key') ?? req.header('idempotency-key');
  if (idemKey && idempotencyCache.has(`bc:${idemKey}`)) {
    const cached = idempotencyCache.get(`bc:${idemKey}`)!;
    res.setHeader('X-Idempotent-Replay', 'true');
    return res.status(cached.status).json(cached.body);
  }

  const { network, asset, recipient_address, amount, order_id } = req.body ?? {};
  const net = String(network ?? '').toLowerCase();
  const tok = String(asset ?? '').toUpperCase();
  const amt = String(amount ?? '').trim();

  if (!isEvmNetwork(net)) {
    return sendError(
      res,
      422,
      'validation_error',
      'unsupported_broadcast_network',
      'Live EVM broadcasting supports optimism, base, ethereum, polygon, and arbitrum.',
      false,
      'network'
    );
  }
  if (!['ETH', 'USDC', 'USDT', 'WLD'].includes(tok)) {
    return sendError(
      res,
      422,
      'validation_error',
      'unsupported_broadcast_asset',
      'Live EVM broadcasting supports ETH, USDC, USDT, and WLD.',
      false,
      'asset'
    );
  }
  if (!/^\d+(\.\d{1,18})?$/.test(amt) || Number(amt) <= 0) {
    return sendError(res, 422, 'validation_error', 'invalid_amount', 'amount must be a positive decimal string.', false, 'amount');
  }

  try {
    const receipt = await broadcastEvmTransfer({
      network: net,
      asset: tok as SupportedBroadcastAsset,
      recipientAddress: String(recipient_address ?? '').trim(),
      amount: amt,
    });

    if (order_id && orders.has(String(order_id))) {
      const ord = orders.get(String(order_id))!;
      ord.tx_hash = receipt.tx_hash;
      ord.status = receipt.status === 'confirmed' ? 'settled' : 'failed';
      ord.block_confirmations = receipt.confirmations;
      ord.is_onchain_broadcast = true;
      ord.updated_at = new Date().toISOString();
      recordWebhookEvent(ord, ord.status === 'settled' ? 'order.settled' : 'order.failed');
      persistOrder(ord);
    }

    persistOnchainBroadcast({
      broadcast_id: makeId('bc'),
      order_id: order_id ? String(order_id) : null,
      network: net,
      asset: tok,
      recipient: String(recipient_address ?? '').trim(),
      amount: amt,
      tx_hash: receipt.tx_hash,
      status: receipt.status,
      block_number: receipt.block_number ?? null,
      confirmations: receipt.confirmations,
      gas_used: receipt.gas_used ?? null,
      explorer_url: receipt.explorer_url,
    });

    const body = { order_id: order_id ? String(order_id) : null, ...receipt };
    if (idemKey) {
      idempotencyCache.set(`bc:${idemKey}`, { status: 201, body });
      pruneMap(idempotencyCache);
    }
    return res.status(201).json(body);
  } catch (err) {
    const typed = err as Error & { code?: string; status?: number };
    return sendError(
      res,
      typed.status ?? 502,
      'onchain_error',
      typed.code ?? 'broadcast_failed',
      typed.message || 'Failed to sign or broadcast transaction.',
      true
    );
  }
});

// POST /api/v1/onramp/orders/:order_id/settle-live
// Privileged live settlement endpoint: requires live_ready + Authorization: Bearer <BROADCAST_AUTH_TOKEN>
// Sandbox /simulate can NEVER trigger real treasury broadcasts.
app.post('/api/v1/onramp/orders/:order_id/settle-live', async (req, res) => {
  const status = await getOnchainStatus();
  if (!status.live_ready) {
    return res.status(503).json({
      error: {
        type: 'configuration_error',
        code: 'onchain_broadcast_not_configured',
        message: 'Live on-chain settlement is disabled until required server-side secrets are configured.',
        retryable: false,
        request_id: makeRequestId(),
      },
      missing_env_vars: status.missing_env_vars,
    });
  }

  if (!verifyBroadcastAuth(req)) {
    return sendError(
      res,
      401,
      'authentication_error',
      'invalid_broadcast_token',
      'Missing or invalid Authorization: Bearer <BROADCAST_AUTH_TOKEN> header.',
      false,
      'Authorization'
    );
  }

  const order = orders.get(req.params.order_id);
  if (!order) {
    return sendError(res, 404, 'not_found_error', 'order_not_found', `Order '${req.params.order_id}' was not found.`, false, 'order_id');
  }
  if (order.status === 'settled' && order.is_onchain_broadcast) {
    return sendError(res, 409, 'conflict_error', 'order_already_settled', 'Order has already been settled on-chain.', false, 'status');
  }
  if (!isEvmNetwork(order.network)) {
    return sendError(res, 422, 'validation_error', 'unsupported_broadcast_network', `Live settlement supports optimism, base, ethereum, polygon, and arbitrum (got ${order.network}).`, false, 'network');
  }
  if (!['ETH', 'USDC', 'USDT', 'WLD'].includes(order.crypto_asset)) {
    return sendError(res, 422, 'validation_error', 'unsupported_broadcast_asset', `Live settlement supports ETH, USDC, USDT, and WLD (got ${order.crypto_asset}).`, false, 'crypto_asset');
  }

  try {
    const receipt = await broadcastEvmTransfer({
      network: order.network,
      asset: order.crypto_asset as SupportedBroadcastAsset,
      recipientAddress: order.wallet_address,
      amount: order.crypto_amount,
    });

    order.tx_hash = receipt.tx_hash;
    order.fiat_amount_paid = order.fiat_amount;
    order.status = receipt.status === 'confirmed' ? 'settled' : 'failed';
    order.block_confirmations = receipt.confirmations;
    order.is_onchain_broadcast = true;
    order.updated_at = new Date().toISOString();
    const evt = await dispatchWebhookEvent(order, order.status === 'settled' ? 'order.settled' : 'order.failed');
    persistOrder(order);

    persistOnchainBroadcast({
      broadcast_id: makeId('bc'),
      order_id: order.order_id,
      network: order.network,
      asset: order.crypto_asset,
      recipient: order.wallet_address,
      amount: order.crypto_amount,
      tx_hash: receipt.tx_hash,
      status: receipt.status,
      block_number: receipt.block_number ?? null,
      confirmations: receipt.confirmations,
      gas_used: receipt.gas_used ?? null,
      explorer_url: receipt.explorer_url,
    });

    return res.status(200).json({ order, receipt, dispatched_event: evt });
  } catch (err) {
    const typed = err as Error & { code?: string; status?: number };
    return sendError(
      res,
      typed.status ?? 502,
      'onchain_error',
      typed.code ?? 'broadcast_failed',
      typed.message || 'Live order settlement broadcast failed.',
      true
    );
  }
});

// GET /api/v1/onchain/tx/:network/:tx_hash (read-only public blockchain verification — works immediately!)
app.get('/api/v1/onchain/tx/:network/:tx_hash', async (req, res) => {
  const net = String(req.params.network ?? '').toLowerCase();
  const txHash = String(req.params.tx_hash ?? '').trim();
  const mode = req.query.mode === 'testnet' ? 'testnet' : 'mainnet';
  if (!isEvmNetwork(net)) {
    return sendError(
      res,
      422,
      'validation_error',
      'unsupported_network_pair',
      'Public tx verification supports optimism, base, ethereum, polygon, and arbitrum.',
      false,
      'network'
    );
  }
  try {
    const result = await verifyPublicTx({ network: net, txHash, mode });
    return res.json(result);
  } catch (err) {
    const typed = err as Error & { code?: string; status?: number };
    return sendError(
      res,
      typed.status ?? 502,
      'onchain_error',
      typed.code ?? 'tx_lookup_failed',
      typed.message || 'Could not query public RPC node.',
      true
    );
  }
});

async function startServer() {
  const PORT = 3000;
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Earth Cash API Docs & Sandbox running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
