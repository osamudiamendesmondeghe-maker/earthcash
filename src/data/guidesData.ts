export interface FiatRailSpec {
  currency: 'USD' | 'NGN';
  method: string;
  label: string;
  min: string;
  max: string;
  fee: string;
  settlement: string;
  notes: string;
}

export const FIAT_RAILS: FiatRailSpec[] = [
  {
    currency: 'USD',
    method: 'ach_pull',
    label: 'ACH Pull (Bank Link)',
    min: '$10.00',
    max: '$10,000.00',
    fee: '0.90% + $0.50',
    settlement: '1–3 business days (Instant up to $1,000 for Tier 2)',
    notes: 'Lowest fee for US checking accounts. Guard against R01/R02 returns.',
  },
  {
    currency: 'USD',
    method: 'fednow',
    label: 'FedNow / RTP',
    min: '$10.00',
    max: '$25,000.00',
    fee: '1.10% + $0.35',
    settlement: '10–60 seconds',
    notes: 'Irrevocable instant US bank transfer available 24/7/365.',
  },
  {
    currency: 'USD',
    method: 'debit_card',
    label: 'US Debit Card (3DS)',
    min: '$10.00',
    max: '$5,000.00',
    fee: '2.90% + $0.30',
    settlement: 'Instant (under 30 seconds)',
    notes: 'Requires 3D Secure 2.2 challenge URL redirect or embedded iframe.',
  },
  {
    currency: 'USD',
    method: 'wire_transfer',
    label: 'Domestic Wire',
    min: '$1,000.00',
    max: '$25,000.00',
    fee: '0.50% + $10.00',
    settlement: 'Same business day (before 4 PM ET)',
    notes: 'Best for high-value treasury purchases; unique reference memo required.',
  },
  {
    currency: 'NGN',
    method: 'nip_bank_transfer',
    label: 'NIP Instant Transfer',
    min: '₦5,000',
    max: '₦25,000,000',
    fee: '1.00% + ₦100',
    settlement: '10–90 seconds',
    notes: 'Issues a dedicated single-use Providus Bank virtual account (30 min TTL).',
  },
  {
    currency: 'NGN',
    method: 'ngn_virtual_account',
    label: 'Pay with Dedicated Account',
    min: '₦5,000',
    max: '₦10,000,000',
    fee: '0.85% + ₦80',
    settlement: '15–120 seconds',
    notes: 'Ideal for repeat buyers. Reconciles exact amount via NIP session ID.',
  },
  {
    currency: 'NGN',
    method: 'ngn_card',
    label: 'Verve / Mastercard / Visa (NGN)',
    min: '₦5,000',
    max: '₦2,500,000',
    fee: '2.20% + ₦100',
    settlement: 'Instant (under 45 seconds)',
    notes: 'OTP + 3DS redirect flow supported across all major Nigerian issuers.',
  },
  {
    currency: 'NGN',
    method: 'ussd',
    label: 'USSD Code (*737# / *919#)',
    min: '₦5,000',
    max: '₦500,000',
    fee: '1.50% + ₦65',
    settlement: '30–180 seconds',
    notes: 'Works without internet banking apps; returns dialable short string.',
  },
];

export interface SupportedAssetSpec {
  symbol: string;
  name: string;
  networks: string[];
  contractNote: string;
  gaslessRelay: string;
  jurisdictionNote: string;
}

export const SUPPORTED_ASSETS: SupportedAssetSpec[] = [
  {
    symbol: 'USDC',
    name: 'USD Coin',
    networks: ['Base', 'Optimism', 'Ethereum', 'Polygon', 'Arbitrum'],
    contractNote: 'Native Circle ERC-20 deployments',
    gaslessRelay: 'Optimism, Base',
    jurisdictionNote: 'Global (USD & NGN)',
  },
  {
    symbol: 'USDT',
    name: 'Tether USD',
    networks: ['Tron (TRC-20)', 'Optimism', 'Ethereum', 'Polygon'],
    contractNote: 'TRC-20 & ERC-20 native pools',
    gaslessRelay: 'Optimism',
    jurisdictionNote: 'Global (USD & NGN)',
  },
  {
    symbol: 'WLD',
    name: 'Worldcoin Token',
    networks: ['Optimism Mainnet', 'Ethereum Mainnet'],
    contractNote: 'Optimism: 0xdc6ff44d5d932cbd77b52e5612ba0529dc6226f1 · Ethereum: 0x163f8c2467924be0ae7b5347228cabf260318753',
    gaslessRelay: 'Optimism (primary venue)',
    jurisdictionNote: 'Not available to US residents per whitepaper guidelines',
  },
  {
    symbol: 'ETH',
    name: 'Ether',
    networks: ['Optimism', 'Base', 'Ethereum'],
    contractNote: 'Native gas currency',
    gaslessRelay: 'Optimism, Base',
    jurisdictionNote: 'Global (USD & NGN)',
  },
  {
    symbol: 'BTC',
    name: 'Bitcoin',
    networks: ['Bitcoin Mainnet (SegWit / Taproot)'],
    contractNote: 'Supports bc1q, bc1p, 1..., 3...',
    gaslessRelay: 'Not applicable',
    jurisdictionNote: 'Global (USD & NGN)',
  },
];

export interface CheckoutStep {
  number: string;
  title: string;
  userAction: string;
  systemAction: string;
  endpoint: string;
  usdDetail: string;
  ngnDetail: string;
}

export const CHECKOUT_STEPS: CheckoutStep[] = [
  {
    number: '01',
    title: 'Select Currency, Amount & Target Token',
    userAction: 'User enters fiat amount (e.g., $250 or ₦150,000), selects crypto token & network, and reviews the locked conversion rate and fee breakdown.',
    systemAction: 'Backend calls POST /v1/quotes and caches quote_id for 60 seconds. Show a subtle countdown before refreshing expired quotes automatically.',
    endpoint: 'POST /v1/quotes',
    usdDetail: 'Supports ACH Pull, FedNow / RTP, US Debit Card, and Domestic Wire with minimums starting at $10.',
    ngnDetail: 'Displays live NGN/USD conversion rate, NIP processing fee, and net crypto received with minimums from ₦5,000.',
  },
  {
    number: '02',
    title: 'Validate Destination Wallet & Account Abstraction',
    userAction: 'User pastes a self-custodial wallet address or auto-connects their ERC-4337 smart contract wallet (e.g., Safe / World App wallet).',
    systemAction: 'Call POST /v1/wallets/validate to confirm checksum accuracy, sanctions clearance, and whether bundled gasless delivery is supported on Optimism or Base.',
    endpoint: 'POST /v1/wallets/validate',
    usdDetail: 'Prevents misrouted Ethereum/Base ERC-20 transfers before debiting a US bank or card.',
    ngnDetail: 'Ensures TRC-20 (USDT) or Optimism (WLD/USDC) address formats match before generating a NIP bank account.',
  },
  {
    number: '03',
    title: 'KYC Screening & Optional World ID Verification',
    userAction: 'First-time buyers verify identity once. Returning or promo-eligible users can present a zero-knowledge World ID proof without sharing extra personal data.',
    systemAction: 'Submit regulated ID via POST /v1/customers/kyc (SSN last-4 or BVN/NIN). Optionally call POST /v1/identity/world-id/verify to prevent Sybil bonus abuse using nullifier_hash.',
    endpoint: 'POST /v1/identity/world-id/verify',
    usdDetail: 'US buyers submit SSN last-4 or driver’s license. WLD purchases are automatically gated for US residency.',
    ngnDetail: 'Nigerian buyers submit BVN or NIN for Tier 2 limits up to ₦15,000,000 daily and instant NIP reconciliation.',
  },
  {
    number: '04',
    title: 'Create Order with Idempotency Key',
    userAction: 'User clicks "Continue to Payment" once. Button disables while order initializes so double-taps never spawn duplicate orders.',
    systemAction: 'Call POST /v1/onramp/orders with a fresh UUID v4 Idempotency-Key header. Persist order_id, payment_instructions, and expires_at in your database.',
    endpoint: 'POST /v1/onramp/orders',
    usdDetail: 'Returns checkout_url (3DS card), link_token (ACH Plaid/Finicity), or bank routing + memo (FedNow/Wire).',
    ngnDetail: 'Returns dedicated Providus Bank NIP account number, narration code, exact amount in NGN, or dialable USSD string.',
  },
  {
    number: '05',
    title: 'User Completes Local Fiat Payment',
    userAction: 'User authorizes payment inside their banking app, card 3DS screen, or USSD dialer and sees a clear "Waiting for payment" tracker.',
    systemAction: 'Listen for order.payment_detected (and order.underpaid if an NGN transfer arrives short). Never trust client-side redirects as proof of payment.',
    endpoint: 'Webhook: order.payment_detected',
    usdDetail: 'Debit cards settle in under 30s after 3DS verification; ACH clears in 1–3 business days (or instant release for Tier 2).',
    ngnDetail: 'Show exact account number, copy button, and 30-minute timer. Advise transferring the exact NGN amount in a single transaction.',
  },
  {
    number: '06',
    title: 'Fiat Cleared & On-Chain Settlement',
    userAction: 'User sees "Sending crypto to your wallet..." with live chain indicator and receives instant confirmation once mined.',
    systemAction: 'Earth Cash transitions status from processing to settled, relays tokens (via ERC-4337 bundler/relayer for supported L2 smart wallets), and emits order.settled with tx_hash.',
    endpoint: 'Webhook: order.settled',
    usdDetail: 'Order locks final tx_hash and block confirmations; ACH return reserve monitors R01/R02 signals asynchronously.',
    ngnDetail: 'WLD or USDC arrives on Optimism Mainnet in seconds with minimal gas cost.',
  },
  {
    number: '07',
    title: 'Receipt, Reconciliation & Fallback Polling',
    userAction: 'User views a downloadable receipt with fiat amount paid, fees, exchange rate, and block explorer link for tx_hash.',
    systemAction: 'Respond HTTP 200 to webhooks quickly, deduplicate using event_id, and run a safety GET /v1/onramp/orders/{order_id} poll for orders stuck beyond SLA.',
    endpoint: 'GET /v1/onramp/orders/{order_id}',
    usdDetail: 'Store quote_id, order_id, and request_id for dispute resolution or chargeback audits.',
    ngnDetail: 'If status is order.underpaid, prompt the user to top up the delta or trigger an automatic NGN refund to their source bank.',
  },
];

export interface WebhookEventSpec {
  type: string;
  trigger: string;
  orderStatus: string;
  recommendedAction: string;
}

export const WEBHOOK_EVENTS: WebhookEventSpec[] = [
  {
    type: 'order.awaiting_payment',
    trigger: 'Order created and local payment instructions issued.',
    orderStatus: 'awaiting_payment',
    recommendedAction: 'Record order_id in your DB and render payment instructions with expires_at timer.',
  },
  {
    type: 'order.payment_detected',
    trigger: 'Inbound USD/NGN transfer or 3DS card authorization detected.',
    orderStatus: 'payment_detected',
    recommendedAction: 'Update UI from "Awaiting transfer" to "Payment received — confirming funds".',
  },
  {
    type: 'order.processing',
    trigger: 'Fiat cleared; liquidity converted and on-chain transaction queued.',
    orderStatus: 'processing',
    recommendedAction: 'Display settlement spinner and disable cancel button.',
  },
  {
    type: 'order.settled',
    trigger: 'Tokens broadcast and reached minimum block confirmations.',
    orderStatus: 'settled',
    recommendedAction: 'Mark order complete, notify user, and link tx_hash to block explorer.',
  },
  {
    type: 'order.underpaid',
    trigger: 'NGN NIP or USD Wire arrived with less than the exact fiat_amount.',
    orderStatus: 'underpaid',
    recommendedAction: 'Hold order for manual top-up delta or prompt refund via support flow.',
  },
  {
    type: 'order.expired',
    trigger: 'Payment window closed (30m NGN / 15m USD) with no funds received.',
    orderStatus: 'expired',
    recommendedAction: 'Close checkout screen and invite user to fetch a fresh quote.',
  },
  {
    type: 'order.failed',
    trigger: 'Card declined, 3DS abandoned, ACH return, or order cancelled.',
    orderStatus: 'failed / cancelled',
    recommendedAction: 'Show plain-language failure reason and offer alternate rail (e.g., NIP instead of card).',
  },
  {
    type: 'order.refunded',
    trigger: 'Fiat funds returned to sender bank account after cancellation or error.',
    orderStatus: 'refunded',
    recommendedAction: 'Send refund confirmation email with banking trace reference.',
  },
  {
    type: 'kyc.approved',
    trigger: 'Asynchronous BVN/NIN or US ID check completed successfully.',
    orderStatus: 'n/a',
    recommendedAction: 'Unlock upgraded tier limits and proceed to order creation.',
  },
  {
    type: 'kyc.rejected',
    trigger: 'Identity verification failed name match or document authenticity.',
    orderStatus: 'n/a',
    recommendedAction: 'Guide user to re-submit matching legal name and valid government ID.',
  },
];

export interface ErrorCodeSpec {
  code: string;
  http: number;
  category: 'Authentication' | 'Quotes & FX' | 'USD Rails' | 'NGN Rails' | 'Identity & Compliance' | 'Wallets & Chain' | 'Rate Limits';
  retryable: boolean;
  message: string;
  resolution: string;
}

export const ERROR_CODES: ErrorCodeSpec[] = [
  {
    code: 'invalid_api_key',
    http: 401,
    category: 'Authentication',
    retryable: false,
    message: 'Bearer API key is missing, revoked, or belongs to the wrong environment.',
    resolution: 'Verify sk_test_... is sent to sandbox and sk_live_... to production. Never expose secret keys in client JS.',
  },
  {
    code: 'idempotency_conflict',
    http: 409,
    category: 'Authentication',
    retryable: false,
    message: 'The same Idempotency-Key was reused with a different request payload.',
    resolution: 'Generate a fresh UUID v4 for every distinct checkout attempt; only reuse a key when retrying an identical POST body.',
  },
  {
    code: 'quote_expired',
    http: 422,
    category: 'Quotes & FX',
    retryable: true,
    message: 'The locked 60-second FX quote has passed expires_at.',
    resolution: 'Call POST /v1/quotes again, display any rate change clearly to the user, and resubmit the order.',
  },
  {
    code: 'amount_below_minimum',
    http: 422,
    category: 'Quotes & FX',
    retryable: false,
    message: 'fiat_amount is below the minimum supported rail threshold.',
    resolution: 'Validate client-side before submission: minimum $10.00 USD or ₦5,000 NGN.',
  },
  {
    code: 'amount_above_maximum',
    http: 422,
    category: 'Quotes & FX',
    retryable: false,
    message: 'fiat_amount exceeds the single-order rail cap or customer daily KYC tier.',
    resolution: 'Split the purchase or prompt the user to upgrade from Tier 1 to Tier 2 KYC.',
  },
  {
    code: 'ach_return_r01',
    http: 402,
    category: 'USD Rails',
    retryable: false,
    message: 'Insufficient funds returned by the US originating bank on ACH Pull.',
    resolution: 'Offer instant retry via US Debit Card or FedNow, and pause instant ACH release for this account.',
  },
  {
    code: 'card_3ds_failed',
    http: 402,
    category: 'USD Rails',
    retryable: true,
    message: 'Cardholder failed or abandoned the 3D Secure 2.2 issuer challenge.',
    resolution: 'Re-open checkout with a new order or suggest ACH Pull / FedNow bank transfer.',
  },
  {
    code: 'nip_name_mismatch',
    http: 422,
    category: 'NGN Rails',
    retryable: false,
    message: 'Inbound Nigerian bank transfer sender name does not match the verified BVN name.',
    resolution: 'Require transfer from an account owned by the verified user. Unmatched deposits auto-refund within 24 hours.',
  },
  {
    code: 'nip_underpayment_detected',
    http: 422,
    category: 'NGN Rails',
    retryable: false,
    message: 'Received NGN amount is lower than amount_exact_ngn quoted on the order.',
    resolution: 'Listen for order.underpaid webhook; either display remaining delta or trigger automatic refund.',
  },
  {
    code: 'ussd_session_timeout',
    http: 408,
    category: 'NGN Rails',
    retryable: true,
    message: 'User did not complete the bank USSD PIN prompt before the bank session expired.',
    resolution: 'Suggest retrying with NIP Instant Bank Transfer to the Providus virtual account.',
  },
  {
    code: 'asset_jurisdiction_restricted',
    http: 403,
    category: 'Identity & Compliance',
    retryable: false,
    message: 'Requested crypto asset (e.g., WLD) is restricted in the customer country.',
    resolution: 'Per Worldcoin Whitepaper eligibility rules, offer USDC, USDT, ETH, or BTC for US residents instead of WLD.',
  },
  {
    code: 'nullifier_already_used',
    http: 409,
    category: 'Identity & Compliance',
    retryable: false,
    message: 'World ID nullifier_hash was already redeemed for this scoped action context.',
    resolution: 'Enforce one-per-human reward rules gracefully and continue standard checkout without the promo discount.',
  },
  {
    code: 'invalid_id_type',
    http: 422,
    category: 'Identity & Compliance',
    retryable: false,
    message: 'Submitted id_type is not accepted for the specified country.',
    resolution: 'Use bvn/nin/passport/drivers_license for NG, and ssn_last4/drivers_license/passport for US.',
  },
  {
    code: 'invalid_wallet_address',
    http: 422,
    category: 'Wallets & Chain',
    retryable: false,
    message: 'Destination address does not match the expected format for the chosen network.',
    resolution: 'Pre-validate with POST /v1/wallets/validate before rendering payment instructions.',
  },
  {
    code: 'unsupported_network_pair',
    http: 422,
    category: 'Wallets & Chain',
    retryable: false,
    message: 'Requested crypto_asset is not deployed on the specified blockchain network.',
    resolution: 'Ensure WLD only targets optimism or ethereum; BTC targets bitcoin; USDT TRC-20 targets tron.',
  },
  {
    code: 'rate_limit_exceeded',
    http: 429,
    category: 'Rate Limits',
    retryable: true,
    message: 'Exceeded 120 requests/minute per API key.',
    resolution: 'Honor the Retry-After header and apply exponential backoff with random jitter (250ms -> 8s).',
  },
  {
    code: 'upstream_rail_unavailable',
    http: 503,
    category: 'Rate Limits',
    retryable: true,
    message: 'Temporary outage from a downstream banking switch (e.g., NIBSS NIP or FedNow maintenance).',
    resolution: 'Retry safely with Idempotency-Key or gracefully fail over to card/alternate rail.',
  },
];

export const RETRY_SCHEDULE = [
  { attempt: 'Attempt 1', delay: 'Immediate (0s)', window: 'T + 0s' },
  { attempt: 'Attempt 2', delay: '30 seconds', window: 'T + 30s' },
  { attempt: 'Attempt 3', delay: '5 minutes', window: 'T + 5m' },
  { attempt: 'Attempt 4', delay: '30 minutes', window: 'T + 35m' },
  { attempt: 'Attempt 5', delay: '2 hours', window: 'T + 2h 35m' },
  { attempt: 'Attempt 6', delay: '12 hours', window: 'T + 14h 35m' },
  { attempt: 'Attempt 7 (Final)', delay: '24 hours', window: 'T + 38h 35m' },
];
