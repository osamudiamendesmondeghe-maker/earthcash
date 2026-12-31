export type HttpMethod = 'POST' | 'GET';

export interface ParamField {
  name: string;
  type: string;
  required: boolean;
  description: string;
  example?: string;
}

export interface EndpointDoc {
  id: string;
  method: HttpMethod;
  path: string;
  sandboxPath: string;
  title: string;
  group: 'Quotes & Orders' | 'Liquidity' | 'On-Chain Settlement' | 'Wallets & Identity' | 'Webhooks & Sandbox';
  summary: string;
  description: string;
  idempotent?: boolean;
  headers: ParamField[];
  requestParams: ParamField[];
  responseParams: ParamField[];
  defaultBodies: {
    USD: Record<string, unknown>;
    NGN: Record<string, unknown>;
  };
  sampleResponse: Record<string, unknown>;
  possibleErrors: { status: number; code: string; summary: string }[];
}

export const API_ENDPOINTS: EndpointDoc[] = [
  {
    id: 'create-quote',
    method: 'POST',
    path: '/v1/quotes',
    sandboxPath: '/api/v1/quotes',
    title: 'Create Quote',
    group: 'Quotes & Orders',
    summary: 'Lock a guaranteed fiat-to-crypto FX rate for 60 seconds.',
    description:
      'Returns an immutable quote with live FX conversion, processing fee breakdown, estimated on-chain network gas fee, and the exact net crypto output the user will receive. Pass the returned quote_id into POST /v1/onramp/orders before expires_at to protect users from market slippage.',
    headers: [
      {
        name: 'Authorization',
        type: 'string',
        required: true,
        description: 'Bearer secret key (sk_test_... for sandbox, sk_live_... for production).',
        example: 'Bearer sk_test_earthcash_sandbox_key',
      },
      {
        name: 'Content-Type',
        type: 'string',
        required: true,
        description: 'Must be application/json.',
        example: 'application/json',
      },
    ],
    requestParams: [
      { name: 'fiat_currency', type: "'USD' | 'NGN'", required: true, description: 'Source fiat currency ISO-4217 code.', example: 'NGN' },
      { name: 'fiat_amount', type: 'number', required: true, description: 'Gross fiat amount the user pays (USD: 10–25,000; NGN: 5,000–25,000,000).', example: '150000' },
      { name: 'crypto_asset', type: "'USDC' | 'USDT' | 'ETH' | 'BTC' | 'WLD'", required: true, description: 'Destination digital asset ticker.', example: 'USDC' },
      { name: 'network', type: 'string', required: true, description: 'Settlement blockchain network (optimism, base, ethereum, polygon, arbitrum, tron, bitcoin).', example: 'optimism' },
      { name: 'payment_method', type: 'string', required: true, description: 'USD: ach_pull, fednow, debit_card, wire_transfer. NGN: nip_bank_transfer, ngn_virtual_account, ngn_card, ussd.', example: 'nip_bank_transfer' },
    ],
    responseParams: [
      { name: 'quote_id', type: 'string', required: true, description: 'Unique locked quote identifier (valid for 60 seconds).' },
      { name: 'fx_rate_ngn_per_usd', type: 'number', required: true, description: 'Reference NGN/USD conversion rate used for the calculation.' },
      { name: 'exchange_rate', type: 'number', required: true, description: 'Effective price of 1 unit of crypto_asset in fiat_currency.' },
      { name: 'processing_fee_fiat', type: 'number', required: true, description: 'Earth Cash & local banking rail fee denominated in fiat_currency.' },
      { name: 'network_fee_fiat', type: 'number', required: true, description: 'Estimated blockchain gas or relayer fee denominated in fiat_currency.' },
      { name: 'crypto_amount', type: 'string', required: true, description: 'Exact string-formatted token amount delivered upon fiat settlement.' },
      { name: 'token_contract', type: 'string | null', required: false, description: 'Contract address when quoting WLD on Optimism or Ethereum.' },
      { name: 'expires_at', type: 'string (ISO 8601)', required: true, description: 'UTC timestamp when the locked rate expires.' },
    ],
    defaultBodies: {
      USD: {
        fiat_currency: 'USD',
        fiat_amount: 250,
        crypto_asset: 'USDC',
        network: 'optimism',
        payment_method: 'debit_card',
      },
      NGN: {
        fiat_currency: 'NGN',
        fiat_amount: 150000,
        crypto_asset: 'WLD',
        network: 'optimism',
        payment_method: 'nip_bank_transfer',
      },
    },
    sampleResponse: {
      quote_id: 'qt_8f2c4a91d3b7e024',
      fiat_currency: 'NGN',
      fiat_amount: 150000,
      crypto_asset: 'WLD',
      network: 'optimism',
      payment_method: 'nip_bank_transfer',
      fx_rate_ngn_per_usd: 1585,
      asset_price_usd: 2.38,
      exchange_rate: 3772.3,
      processing_fee_fiat: 1595.1,
      network_fee_fiat: 63.4,
      net_fiat_amount: 148341.5,
      crypto_amount: '39.3239',
      token_contract: '0xdc6ff44d5d932cbd77b52e5612ba0529dc6226f1',
      created_at: '2026-12-31T10:15:00.000Z',
      expires_at: '2026-12-31T10:16:00.000Z',
    },
    possibleErrors: [
      { status: 400, code: 'unsupported_fiat_currency', summary: 'Currency must be USD or NGN.' },
      { status: 422, code: 'amount_below_minimum', summary: 'Order is below the rail minimum ($10 or ₦5,000).' },
      { status: 422, code: 'unsupported_network_pair', summary: 'Asset is not deployed on the requested network.' },
    ],
  },
  {
    id: 'create-order',
    method: 'POST',
    path: '/v1/onramp/orders',
    sandboxPath: '/api/v1/onramp/orders',
    title: 'Create On-Ramp Order',
    group: 'Quotes & Orders',
    summary: 'Initiate a USD or NGN purchase and return local payment instructions.',
    description:
      'Creates a fiat-to-crypto purchase order, reserves liquidity against a quote (or creates an instant spot quote when quote_id is omitted), and returns rail-specific payment instructions — such as a dedicated Providus NIP bank account for NGN transfers, a USSD dial string, a 3DS card checkout URL, or an ACH link token for USD.',
    idempotent: true,
    headers: [
      { name: 'Authorization', type: 'string', required: true, description: 'Bearer secret key.' },
      { name: 'Idempotency-Key', type: 'string', required: true, description: 'UUID v4 generated per checkout attempt. Prevents duplicate orders on network retries.', example: 'c4f3d2a1-98b7-4e6a-8c2d-1f4e5a6b7c8d' },
      { name: 'Content-Type', type: 'string', required: true, description: 'Must be application/json.' },
    ],
    requestParams: [
      { name: 'quote_id', type: 'string', required: false, description: 'Optional locked quote_id from POST /v1/quotes. If omitted, pass fiat_currency, fiat_amount, crypto_asset, network, and payment_method.' },
      { name: 'fiat_currency', type: "'USD' | 'NGN'", required: true, description: 'Source fiat currency.' },
      { name: 'fiat_amount', type: 'number', required: true, description: 'Amount to charge in source fiat currency.' },
      { name: 'crypto_asset', type: "'USDC' | 'USDT' | 'ETH' | 'BTC' | 'WLD'", required: true, description: 'Target crypto asset ticker.' },
      { name: 'network', type: 'string', required: true, description: 'Destination blockchain network.' },
      { name: 'payment_method', type: 'string', required: true, description: 'Payment rail identifier valid for the chosen fiat_currency.' },
      { name: 'wallet_address', type: 'string', required: true, description: 'User self-custodial or ERC-4337 smart wallet address on the target network.' },
      { name: 'customer_reference', type: 'string', required: true, description: 'Your internal user ID used for compliance tracking and account narration.' },
      { name: 'customer_country', type: 'string', required: false, description: 'ISO-3166 alpha-2 residency code (e.g., NG, US, GB). Required to enforce WLD regional eligibility.' },
      { name: 'is_smart_wallet', type: 'boolean', required: false, description: 'Set true for ERC-4337 / Safe smart contract accounts eligible for bundled gasless delivery.' },
      { name: 'world_id_proof', type: 'object', required: false, description: 'Optional Semaphore Groth16 proof ({ merkle_root, nullifier_hash, proof, verification_level }) for Sybil-resistant fee waivers or instant limits.' },
      { name: 'metadata', type: 'object', required: false, description: 'Arbitrary key-value pairs echoed back on webhooks.' },
    ],
    responseParams: [
      { name: 'order_id', type: 'string', required: true, description: 'Unique Earth Cash order identifier.' },
      { name: 'status', type: 'OrderStatus', required: true, description: 'Starts in awaiting_payment until funds arrive.' },
      { name: 'payment_instructions', type: 'object', required: true, description: 'Rail-specific details (NIP account number, USSD string, 3DS URL, ACH token, or wire memo).' },
      { name: 'world_id_verified', type: 'boolean', required: true, description: 'Whether a valid World ID proof was attached to this order.' },
      { name: 'expires_at', type: 'string (ISO 8601)', required: true, description: 'Payment window deadline (30 min for NGN NIP; 15 min for USD Card/FedNow).' },
      { name: 'tx_hash', type: 'string | null', required: true, description: 'Populated once tokens are broadcast on-chain.' },
    ],
    defaultBodies: {
      USD: {
        fiat_currency: 'USD',
        fiat_amount: 150,
        crypto_asset: 'USDC',
        network: 'base',
        payment_method: 'ach_pull',
        wallet_address: '0x71C7656EC7ab88b098defB751B7401B5f6d8976F',
        customer_reference: 'usr_maya_patel',
        customer_country: 'US',
        is_smart_wallet: true,
        metadata: { checkout_session: 'cs_live_104' },
      },
      NGN: {
        fiat_currency: 'NGN',
        fiat_amount: 100000,
        crypto_asset: 'WLD',
        network: 'optimism',
        payment_method: 'nip_bank_transfer',
        wallet_address: '0x3fC91A3afd70395Cd496C647d5a6CC9D4B2b7FAD',
        customer_reference: 'usr_chidi_okafor',
        customer_country: 'NG',
        is_smart_wallet: true,
        world_id_proof: {
          verification_level: 'orb',
          merkle_root: '0x1e4a9b2c8d3f0a1b2c3d4e5f6a7b8c9d',
          nullifier_hash: '0x2a7f91c4e8b031d67f890abc1234',
          proof: '0x0918273645...',
        },
        metadata: { city: 'Lagos', source: 'mobile_wallet' },
      },
    },
    sampleResponse: {
      order_id: 'ord_7c3a9f1b2e4d8052',
      quote_id: 'qt_8f2c4a91d3b7e024',
      status: 'awaiting_payment',
      fiat_currency: 'NGN',
      fiat_amount: 100000,
      fiat_amount_paid: 0,
      crypto_asset: 'WLD',
      crypto_amount: '26.2158',
      network: 'optimism',
      wallet_address: '0x3fC91A3afd70395Cd496C647d5a6CC9D4B2b7FAD',
      is_smart_wallet: true,
      payment_method: 'nip_bank_transfer',
      customer_reference: 'usr_chidi_okafor',
      world_id_verified: true,
      kyc_tier: 'tier_2',
      payment_instructions: {
        rail: 'NIP_INSTANT_TRANSFER',
        bank_name: 'Providus Bank (Earth Cash Settlement)',
        account_number: '9948271654',
        account_name: 'EARTH CASH / USR_CHIDI_OKAFOR',
        narration: 'EC-2E4D8052',
        amount_exact_ngn: 100000,
        settlement_sla: 'Instant (10–90 seconds)',
      },
      tx_hash: null,
      block_confirmations: 0,
      expires_at: '2026-12-31T10:45:00.000Z',
    },
    possibleErrors: [
      { status: 403, code: 'asset_jurisdiction_restricted', summary: 'WLD token delivery is restricted in the user country (e.g., US).' },
      { status: 422, code: 'invalid_wallet_address', summary: 'Wallet address fails checksum or network format validation.' },
      { status: 422, code: 'payment_method_not_available', summary: 'Requested rail does not support the chosen fiat currency.' },
    ],
  },
  {
    id: 'get-order',
    method: 'GET',
    path: '/v1/onramp/orders/{order_id}',
    sandboxPath: '/api/v1/onramp/orders/ord_ngn_demo_4b8e71',
    title: 'Get Order Status',
    group: 'Quotes & Orders',
    summary: 'Retrieve current state, payment details, on-chain hash, and webhook log.',
    description:
      'Use this endpoint for reconciliation polling when a webhook delivery is delayed, or to display live settlement progress inside your checkout receipt screen.',
    headers: [{ name: 'Authorization', type: 'string', required: true, description: 'Bearer secret key.' }],
    requestParams: [
      { name: 'order_id', type: 'string (path)', required: true, description: 'Identifier returned by POST /v1/onramp/orders.', example: 'ord_ngn_demo_4b8e71' },
    ],
    responseParams: [
      { name: 'status', type: 'OrderStatus', required: true, description: 'awaiting_payment, payment_detected, processing, settled, underpaid, expired, failed, or cancelled.' },
      { name: 'fiat_amount_paid', type: 'number', required: true, description: 'Actual fiat received (compare with fiat_amount to handle NGN NIP partial transfers).' },
      { name: 'tx_hash', type: 'string | null', required: true, description: 'On-chain settlement transaction hash.' },
      { name: 'block_confirmations', type: 'number', required: true, description: 'Confirmed blocks since broadcast.' },
      { name: 'webhook_events', type: 'array', required: true, description: 'Audit history of emitted events and signature headers.' },
    ],
    defaultBodies: { USD: {}, NGN: {} },
    sampleResponse: {
      order_id: 'ord_usd_demo_9a1f2c',
      status: 'settled',
      fiat_currency: 'USD',
      fiat_amount: 250,
      fiat_amount_paid: 250,
      crypto_asset: 'USDC',
      crypto_amount: '241.91',
      network: 'optimism',
      tx_hash: '0x94c2e1f84b7a3d0e6c5a1f2d8e4b7c9a0d3e5f1a2b4c6d8e0f1a3b5c7d9e2f4a',
      block_confirmations: 24,
    },
    possibleErrors: [{ status: 404, code: 'order_not_found', summary: 'Order ID does not exist in this environment.' }],
  },
  {
    id: 'list-orders',
    method: 'GET',
    path: '/v1/onramp/orders',
    sandboxPath: '/api/v1/onramp/orders?limit=10',
    title: 'List Orders',
    group: 'Quotes & Orders',
    summary: 'List recent on-ramp orders with optional currency and status filters.',
    description: 'Returns paginated orders newest-first. Filter by status, fiat_currency (USD/NGN), or crypto_asset.',
    headers: [{ name: 'Authorization', type: 'string', required: true, description: 'Bearer secret key.' }],
    requestParams: [
      { name: 'status', type: 'string (query)', required: false, description: 'Filter by order status.' },
      { name: 'fiat_currency', type: 'string (query)', required: false, description: 'USD or NGN.' },
      { name: 'crypto_asset', type: 'string (query)', required: false, description: 'USDC, USDT, ETH, BTC, or WLD.' },
      { name: 'limit', type: 'number (query)', required: false, description: 'Max records returned (1–100, default 20).' },
    ],
    responseParams: [
      { name: 'data', type: 'Order[]', required: true, description: 'Array of matching order records.' },
      { name: 'total', type: 'number', required: true, description: 'Total matching orders.' },
      { name: 'has_more', type: 'boolean', required: true, description: 'True if additional pages exist.' },
    ],
    defaultBodies: { USD: {}, NGN: {} },
    sampleResponse: { data: [], total: 2, has_more: false },
    possibleErrors: [{ status: 401, code: 'invalid_api_key', summary: 'Missing or expired API key.' }],
  },
  {
    id: 'cancel-order',
    method: 'POST',
    path: '/v1/onramp/orders/{order_id}/cancel',
    sandboxPath: '/api/v1/onramp/orders/ord_ngn_demo_4b8e71/cancel',
    title: 'Cancel Order',
    group: 'Quotes & Orders',
    summary: 'Cancel an unpaid order before the user transfers funds.',
    description: 'Transitions an awaiting_payment order to cancelled and invalidates its temporary NIP virtual account or checkout URL. Once fiat arrives, orders cannot be cancelled.',
    headers: [{ name: 'Authorization', type: 'string', required: true, description: 'Bearer secret key.' }],
    requestParams: [{ name: 'reason', type: 'string', required: false, description: 'Optional cancellation reason for audit logs.' }],
    responseParams: [{ name: 'status', type: 'string', required: true, description: 'Updated to cancelled.' }],
    defaultBodies: { USD: { reason: 'user_abandoned_checkout' }, NGN: { reason: 'user_changed_bank_rail' } },
    sampleResponse: { order_id: 'ord_ngn_demo_4b8e71', status: 'cancelled' },
    possibleErrors: [
      { status: 404, code: 'order_not_found', summary: 'Order ID does not exist.' },
      { status: 409, code: 'order_cannot_be_cancelled', summary: 'Order already received payment or settled.' },
    ],
  },
  {
    id: 'validate-wallet',
    method: 'POST',
    path: '/v1/wallets/validate',
    sandboxPath: '/api/v1/wallets/validate',
    title: 'Validate Wallet Address',
    group: 'Wallets & Identity',
    summary: 'Check format, ERC-4337 compatibility, and sanctions screening.',
    description:
      'Call prior to order creation to prevent irreversible transfers to malformed addresses. Also reports whether the target chain supports ERC-4337 account abstraction and gasless bundled delivery (Optimism & Base).',
    headers: [{ name: 'Authorization', type: 'string', required: true, description: 'Bearer secret key.' }],
    requestParams: [
      { name: 'wallet_address', type: 'string', required: true, description: 'Destination EVM, TRON, or Bitcoin address.' },
      { name: 'network', type: 'string', required: true, description: 'Target blockchain network.' },
      { name: 'crypto_asset', type: 'string', required: false, description: 'Asset ticker for compatibility check.' },
    ],
    responseParams: [
      { name: 'valid', type: 'boolean', required: true, description: 'True when format and checksum are valid.' },
      { name: 'is_erc4337_compatible', type: 'boolean', required: true, description: 'True for supported EVM chains.' },
      { name: 'supports_gasless_relay', type: 'boolean', required: true, description: 'True when relayer sponsorship is enabled.' },
      { name: 'risk_screening', type: 'string', required: true, description: 'Sanctions/OFAC screening outcome (clear or flagged).' },
    ],
    defaultBodies: {
      USD: {
        wallet_address: '0x71C7656EC7ab88b098defB751B7401B5f6d8976F',
        network: 'optimism',
        crypto_asset: 'USDC',
      },
      NGN: {
        wallet_address: '0x3fC91A3afd70395Cd496C647d5a6CC9D4B2b7FAD',
        network: 'optimism',
        crypto_asset: 'WLD',
      },
    },
    sampleResponse: {
      valid: true,
      wallet_address: '0x3fC91A3afd70395Cd496C647d5a6CC9D4B2b7FAD',
      network: 'optimism',
      crypto_asset: 'WLD',
      is_erc4337_compatible: true,
      supports_gasless_relay: true,
      risk_screening: 'clear',
      sanctions_checked: true,
    },
    possibleErrors: [{ status: 422, code: 'invalid_wallet_address', summary: 'Address does not match network format.' }],
  },
  {
    id: 'verify-world-id',
    method: 'POST',
    path: '/v1/identity/world-id/verify',
    sandboxPath: '/api/v1/identity/world-id/verify',
    title: 'Verify World ID Proof',
    group: 'Wallets & Identity',
    summary: 'Verify a Semaphore Groth16 zero-knowledge Proof of Personhood.',
    description:
      'Validates a privacy-preserving World ID proof generated inside the user wallet (Orb or Device level) against the BN254 Merkle root and tracks the action-scoped nullifier_hash to prevent Sybil abuse of zero-fee on-ramp promotions without exposing biometric data.',
    headers: [{ name: 'Authorization', type: 'string', required: true, description: 'Bearer secret key.' }],
    requestParams: [
      { name: 'merkle_root', type: 'string', required: true, description: 'Current or recent on-chain Semaphore identity set root.' },
      { name: 'nullifier_hash', type: 'string', required: true, description: 'Unique hex hash derived from user private key + external nullifier (action).' },
      { name: 'proof', type: 'string', required: true, description: 'ABI-encoded Groth16 zero-knowledge proof string.' },
      { name: 'action', type: 'string', required: true, description: 'Scoped action identifier (e.g., onramp_first_purchase_bonus).' },
      { name: 'signal', type: 'string', required: false, description: 'Optional committed message such as the destination wallet address.' },
      { name: 'verification_level', type: "'orb' | 'device'", required: false, description: 'Biometric Orb credential (high assurance) or phone credential.' },
    ],
    responseParams: [
      { name: 'verified', type: 'boolean', required: true, description: 'True if proof passed verification.' },
      { name: 'sybil_resistant', type: 'boolean', required: true, description: 'True for Orb-verified unique human credentials.' },
      { name: 'replayed_nullifier', type: 'boolean', required: true, description: 'True if this nullifier was seen previously for the action.' },
      { name: 'recommended_bonus_tier', type: 'string', required: true, description: 'Suggested fee/limit tier unlocked for the user.' },
    ],
    defaultBodies: {
      USD: {
        merkle_root: '0x1e4a9b2c8d3f0a1b2c3d4e5f6a7b8c9d',
        nullifier_hash: '0x99ab12cd34ef56789012abcd34ef',
        proof: '0x0918273645abcdef...',
        action: 'earthcash_onramp_instant_usd',
        signal: '0x71C7656EC7ab88b098defB751B7401B5f6d8976F',
        verification_level: 'orb',
      },
      NGN: {
        merkle_root: '0x1e4a9b2c8d3f0a1b2c3d4e5f6a7b8c9d',
        nullifier_hash: '0x44fe8812ab9900cd56ef78123456',
        proof: '0x0918273645abcdef...',
        action: 'earthcash_onramp_ngn_tier2',
        signal: '0x3fC91A3afd70395Cd496C647d5a6CC9D4B2b7FAD',
        verification_level: 'orb',
      },
    },
    sampleResponse: {
      verified: true,
      protocol: 'semaphore_groth16_bn254',
      verification_level: 'orb',
      action: 'earthcash_onramp_ngn_tier2',
      nullifier_hash: '0x44fe8812ab9900cd56ef78123456',
      sybil_resistant: true,
      replayed_nullifier: false,
      recommended_bonus_tier: 'tier_2_instant_release',
    },
    possibleErrors: [
      { status: 400, code: 'missing_zkp_field', summary: 'Required proof parameter missing.' },
      { status: 409, code: 'nullifier_already_used', summary: 'User already redeemed this scoped action.' },
    ],
  },
  {
    id: 'submit-kyc',
    method: 'POST',
    path: '/v1/customers/kyc',
    sandboxPath: '/api/v1/customers/kyc',
    title: 'Submit Customer KYC',
    group: 'Wallets & Identity',
    summary: 'Verify US (SSN/ID) or Nigerian (BVN/NIN) identity for fiat limits.',
    description:
      'Runs regulated identity screening required for USD ACH/Wire and NGN NIP purchases above base limits. Returns assigned daily limits and flags WLD regional eligibility automatically.',
    headers: [{ name: 'Authorization', type: 'string', required: true, description: 'Bearer secret key.' }],
    requestParams: [
      { name: 'customer_reference', type: 'string', required: true, description: 'Your internal user identifier.' },
      { name: 'country', type: 'string', required: true, description: 'ISO-3166 alpha-2 country code (US, NG, GB, etc.).' },
      { name: 'id_type', type: 'string', required: true, description: 'NG: bvn, nin, passport, drivers_license. US: ssn_last4, drivers_license, passport.' },
      { name: 'id_number', type: 'string', required: true, description: 'Identity document number (encrypted at rest; never logged).' },
      { name: 'full_name', type: 'string', required: false, description: 'Legal full name matching bank account.' },
      { name: 'email', type: 'string', required: false, description: 'Email for receipt and compliance notices.' },
    ],
    responseParams: [
      { name: 'assigned_tier', type: "'tier_1' | 'tier_2' | 'tier_3'", required: true, description: 'Approved verification tier.' },
      { name: 'daily_limit_usd', type: 'number', required: true, description: 'Daily USD purchase cap.' },
      { name: 'daily_limit_ngn', type: 'number', required: true, description: 'Daily NGN purchase cap.' },
      { name: 'wld_purchase_eligible', type: 'boolean', required: true, description: 'False for restricted jurisdictions such as US.' },
    ],
    defaultBodies: {
      USD: {
        customer_reference: 'usr_maya_patel',
        country: 'US',
        id_type: 'ssn_last4',
        id_number: '4821',
        full_name: 'Maya Patel',
        email: 'maya@example.com',
      },
      NGN: {
        customer_reference: 'usr_chidi_okafor',
        country: 'NG',
        id_type: 'bvn',
        id_number: '22190845612',
        full_name: 'Chidi Okafor',
        email: 'chidi@example.ng',
      },
    },
    sampleResponse: {
      kyc_id: 'kyc_5e2a91bc04d1f23e',
      customer_reference: 'usr_chidi_okafor',
      country: 'NG',
      id_type: 'bvn',
      status: 'approved',
      assigned_tier: 'tier_2',
      daily_limit_usd: 10000,
      daily_limit_ngn: 15000000,
      wld_purchase_eligible: true,
    },
    possibleErrors: [
      { status: 422, code: 'invalid_id_type', summary: 'ID type is unsupported for the submitted country.' },
    ],
  },
  {
    id: 'register-webhook',
    method: 'POST',
    path: '/v1/webhooks/endpoints',
    sandboxPath: '/api/v1/webhooks/endpoints',
    title: 'Register Webhook Endpoint',
    group: 'Webhooks & Sandbox',
    summary: 'Register an HTTPS URL to receive HMAC-signed payment & settlement events.',
    description: 'Returns a unique signing_secret (whsec_...) that must be stored securely in server environment variables to verify the EarthCash-Signature header.',
    headers: [{ name: 'Authorization', type: 'string', required: true, description: 'Bearer secret key.' }],
    requestParams: [
      { name: 'url', type: 'string (https)', required: true, description: 'Public HTTPS endpoint accepting POST requests.' },
      { name: 'events', type: 'string[]', required: false, description: 'Event types to subscribe to (defaults to core order lifecycle events).' },
    ],
    responseParams: [
      { name: 'endpoint_id', type: 'string', required: true, description: 'Webhook subscription ID.' },
      { name: 'signing_secret', type: 'string', required: true, description: 'HMAC-SHA256 secret used for signature verification.' },
    ],
    defaultBodies: {
      USD: {
        url: 'https://api.yourapp.com/webhooks/earthcash',
        events: ['order.awaiting_payment', 'order.payment_detected', 'order.settled', 'order.failed'],
      },
      NGN: {
        url: 'https://api.yourapp.ng/webhooks/earthcash-ngn',
        events: ['order.payment_detected', 'order.underpaid', 'order.settled', 'order.expired'],
      },
    },
    sampleResponse: {
      endpoint_id: 'we_94a1bc3e2d8f0123',
      url: 'https://api.yourapp.ng/webhooks/earthcash-ngn',
      events: ['order.payment_detected', 'order.underpaid', 'order.settled', 'order.expired'],
      signing_secret: 'whsec_sandbox_c1f9a2d3e4b5678901234567',
      enabled: true,
    },
    possibleErrors: [{ status: 422, code: 'invalid_webhook_url', summary: 'Endpoint URL must use HTTPS.' }],
  },
  {
    id: 'simulate-order',
    method: 'POST',
    path: '/v1/sandbox/orders/{order_id}/simulate',
    sandboxPath: '/api/v1/sandbox/orders/ord_ngn_demo_4b8e71/simulate',
    title: 'Simulate Order Settlement',
    group: 'Webhooks & Sandbox',
    summary: 'Sandbox only: trigger payment_detected, underpaid, settled, or failed.',
    description:
      'Advances a sandbox order without moving real USD or NGN funds and generates the exact signed webhook event payload with its EarthCash-Signature header.',
    headers: [{ name: 'Authorization', type: 'string', required: true, description: 'Bearer sandbox secret key.' }],
    requestParams: [
      { name: 'outcome', type: "'payment_detected' | 'processing' | 'settle' | 'underpaid' | 'fail'", required: true, description: 'Lifecycle state to simulate.' },
    ],
    responseParams: [
      { name: 'order', type: 'Order', required: true, description: 'Updated order state.' },
      { name: 'dispatched_event', type: 'WebhookEvent', required: true, description: 'Signed event payload ready to test against your webhook handler.' },
    ],
    defaultBodies: {
      USD: { outcome: 'settle' },
      NGN: { outcome: 'underpaid' },
    },
    sampleResponse: {
      order: { order_id: 'ord_ngn_demo_4b8e71', status: 'settled' },
      dispatched_event: { event_id: 'evt_a1b2c3d4e5f6', type: 'order.settled' },
    },
    possibleErrors: [{ status: 404, code: 'order_not_found', summary: 'Sandbox order not found.' }],
  },
  {
    id: 'liquidity-status',
    method: 'GET',
    path: '/v1/liquidity/status',
    sandboxPath: '/api/v1/liquidity/status',
    title: 'Get Liquidity Status',
    group: 'Liquidity',
    summary: 'Inspect available fiat & crypto settlement reserves, spreads, and latency SLAs.',
    description:
      'Returns live reserve depth, utilization percentage, spread (bps), supported rails/networks, and operational health for USD, NGN, USDC, USDT, WLD, ETH, and BTC pools. Optionally filter by ?asset=WLD or ?kind=crypto.',
    headers: [{ name: 'Authorization', type: 'string', required: true, description: 'Bearer secret key.' }],
    requestParams: [
      { name: 'asset', type: 'string (query)', required: false, description: 'Optional filter: USD, NGN, USDC, USDT, WLD, ETH, or BTC.' },
      { name: 'kind', type: "'fiat' | 'crypto' (query)", required: false, description: 'Optional filter by pool category.' },
    ],
    responseParams: [
      { name: 'status', type: 'string', required: true, description: 'Overall liquidity engine status.' },
      { name: 'reference_fx_ngn_per_usd', type: 'number', required: true, description: 'Current reference NGN/USD conversion rate.' },
      { name: 'pools', type: 'LiquidityPool[]', required: true, description: 'Per-asset reserve depth, utilization, and spread metrics.' },
    ],
    defaultBodies: { USD: {}, NGN: {} },
    sampleResponse: {
      status: 'operational',
      environment: 'sandbox',
      blockchain_mode: 'simulated_sandbox',
      is_onchain_broadcast: false,
      reference_fx_ngn_per_usd: 1585,
      pool_count: 7,
      pools: [
        { asset: 'WLD', kind: 'crypto', available_reserve: 850000, utilization_pct: 15, networks: ['optimism', 'ethereum'], spread_bps: 42, avg_settlement_seconds: 9, status: 'operational' },
        { asset: 'NGN', kind: 'fiat', available_reserve: 2850000000, utilization_pct: 18.57, networks: ['nip_bank_transfer', 'ngn_virtual_account', 'ngn_card', 'ussd'], spread_bps: 35, avg_settlement_seconds: 28, status: 'operational' },
      ],
    },
    possibleErrors: [{ status: 401, code: 'invalid_api_key', summary: 'Missing or invalid bearer API key.' }],
  },
  {
    id: 'liquidity-quote',
    method: 'POST',
    path: '/v1/liquidity/quote',
    sandboxPath: '/api/v1/liquidity/quote',
    title: 'Create Liquidity Quote',
    group: 'Liquidity',
    summary: 'Lock a 30-second executable liquidity quote with spread & price impact.',
    description:
      'Calculates deliverable crypto output from USD, NGN, or another crypto reserve with pool-depth verification, spread in bps, estimated price impact, and network gas fee. Pass the returned liquidity_quote_id to POST /api/v1/liquidity/execute before expires_at.',
    headers: [{ name: 'Authorization', type: 'string', required: true, description: 'Bearer secret key.' }],
    requestParams: [
      { name: 'source_currency', type: 'string', required: true, description: 'Source pool currency: USD, NGN, USDC, USDT, WLD, ETH, or BTC.' },
      { name: 'source_amount', type: 'number', required: true, description: 'Amount to convert from the source currency.' },
      { name: 'target_asset', type: 'string', required: true, description: 'Target crypto asset: USDC, USDT, WLD, ETH, or BTC.' },
      { name: 'network', type: 'string', required: true, description: 'Target settlement network (e.g., optimism, base, tron, bitcoin).' },
    ],
    responseParams: [
      { name: 'liquidity_quote_id', type: 'string', required: true, description: 'Short-lived execution quote ID (30s TTL).' },
      { name: 'target_amount', type: 'string', required: true, description: 'Exact net crypto deliverable after spread, impact, and gas.' },
      { name: 'spread_bps', type: 'number', required: true, description: 'Liquidity spread in basis points.' },
      { name: 'price_impact_bps', type: 'number', required: true, description: 'Estimated slippage/impact against pool reserve depth.' },
      { name: 'expires_at', type: 'string (ISO-8601)', required: true, description: 'Quote expiry timestamp.' },
    ],
    defaultBodies: {
      USD: { source_currency: 'USD', source_amount: 5000, target_asset: 'USDC', network: 'base' },
      NGN: { source_currency: 'NGN', source_amount: 2500000, target_asset: 'WLD', network: 'optimism' },
    },
    sampleResponse: {
      liquidity_quote_id: 'liq_qt_8a1b2c3d4e5f6789',
      source_currency: 'NGN',
      source_amount: 2500000,
      target_asset: 'WLD',
      network: 'optimism',
      target_amount: '659.9142',
      unit_price_usd: 2.38,
      fx_rate_ngn_per_usd: 1585,
      spread_bps: 42,
      price_impact_bps: 8,
      network_fee_usd: 0.04,
      status: 'quoted',
      blockchain_mode: 'simulated_sandbox',
      is_onchain_broadcast: false,
    },
    possibleErrors: [
      { status: 422, code: 'insufficient_pool_liquidity', summary: 'Requested size exceeds available pool reserve.' },
      { status: 422, code: 'unsupported_network_pair', summary: 'Asset is not supported on the specified network.' },
    ],
  },
  {
    id: 'liquidity-execute',
    method: 'POST',
    path: '/v1/liquidity/execute',
    sandboxPath: '/api/v1/liquidity/execute',
    title: 'Execute Liquidity Quote',
    group: 'Liquidity',
    summary: 'Atomically execute an unexpired liquidity quote with idempotency protection.',
    description:
      'Executes a previously locked liquidity_quote_id, debits the simulated pool reserve, validates the optional destination wallet address, and returns a settlement record with a simulated transaction hash. Always send a unique Idempotency-Key header to prevent double execution on retries.',
    idempotent: true,
    headers: [
      { name: 'Authorization', type: 'string', required: true, description: 'Bearer secret key.' },
      { name: 'Idempotency-Key', type: 'string (UUID)', required: true, description: 'Unique key preventing duplicate execution.' },
    ],
    requestParams: [
      { name: 'liquidity_quote_id', type: 'string', required: true, description: 'Unexpired quote ID returned by POST /api/v1/liquidity/quote.' },
      { name: 'destination_address', type: 'string', required: false, description: 'Optional wallet address validated against the quote network.' },
    ],
    responseParams: [
      { name: 'execution_id', type: 'string', required: true, description: 'Unique execution receipt ID.' },
      { name: 'status', type: 'string', required: true, description: 'Execution status (settled).' },
      { name: 'tx_hash', type: 'string', required: true, description: 'Simulated transaction hash matching the target network format.' },
      { name: 'updated_pool_reserve', type: 'number', required: true, description: 'Remaining simulated reserve after execution.' },
    ],
    defaultBodies: {
      USD: {
        liquidity_quote_id: 'liq_qt_replace_with_real_quote_id',
        destination_address: '0x71C7656EC7ab88b098defB751B7401B5f6d8976F',
      },
      NGN: {
        liquidity_quote_id: 'liq_qt_replace_with_real_quote_id',
        destination_address: '0x3fC91A3afd70395Cd496C647d5a6CC9D4B2b7FAD',
      },
    },
    sampleResponse: {
      execution_id: 'liq_exec_1f2e3d4c5b6a7890',
      liquidity_quote_id: 'liq_qt_8a1b2c3d4e5f6789',
      status: 'settled',
      source_currency: 'NGN',
      source_amount: 2500000,
      target_asset: 'WLD',
      target_amount: '659.9142',
      network: 'optimism',
      destination_address: '0x3fC91A3afd70395Cd496C647d5a6CC9D4B2b7FAD',
      tx_hash: '0x6a9d2f4e8b1c0a3d5e7f9b2c4d6e8f0a1b3c5d7e9f0a2b4c6d8e0f1a3b5c7d9e',
      updated_pool_reserve: 849340.0858,
      blockchain_mode: 'simulated_sandbox',
      is_onchain_broadcast: false,
    },
    possibleErrors: [
      { status: 404, code: 'liquidity_quote_not_found', summary: 'Liquidity quote does not exist.' },
      { status: 409, code: 'liquidity_quote_already_used', summary: 'Quote was already executed.' },
      { status: 410, code: 'liquidity_quote_expired', summary: '30-second quote lock window expired.' },
    ],
  },
  {
    id: 'onchain-status',
    method: 'GET',
    path: '/v1/onchain/status',
    sandboxPath: '/api/v1/onchain/status',
    title: 'On-Chain Broadcaster Status',
    group: 'On-Chain Settlement',
    summary: 'Check if live EVM broadcasting is configured and inspect missing server secrets.',
    description:
      'Reports whether live EVM signing & broadcasting (Optimism, Base, Ethereum, Polygon, Arbitrum) is enabled via server environment variables, returns the public treasury address when configured (never the private key), and lists any missing setup requirements.',
    headers: [],
    requestParams: [],
    responseParams: [
      { name: 'live_ready', type: 'boolean', required: true, description: 'True only when all required server-side secrets are configured.' },
      { name: 'blockchain_mode', type: 'string', required: true, description: 'simulated_sandbox, live_evm_testnet, or live_evm_mainnet.' },
      { name: 'missing_env_vars', type: 'string[]', required: true, description: 'Server environment variables still needed before live broadcasting.' },
    ],
    defaultBodies: { USD: {}, NGN: {} },
    sampleResponse: {
      live_ready: false,
      blockchain_mode: 'simulated_sandbox',
      network_mode: 'testnet',
      supported_evm_networks: ['ethereum', 'optimism', 'base', 'polygon', 'arbitrum'],
      treasury_address: null,
      rpc_connected: false,
      missing_env_vars: ['ONCHAIN_BROADCAST_ENABLED=true', 'ONCHAIN_RPC_URL', 'TREASURY_PRIVATE_KEY', 'BROADCAST_AUTH_TOKEN'],
    },
    possibleErrors: [{ status: 500, code: 'onchain_status_failed', summary: 'Could not inspect broadcaster status.' }],
  },
  {
    id: 'onchain-broadcast',
    method: 'POST',
    path: '/v1/onchain/broadcast',
    sandboxPath: '/api/v1/onchain/broadcast',
    title: 'Broadcast Live EVM Transfer',
    group: 'On-Chain Settlement',
    summary: 'Sign and broadcast a real ETH, USDC, USDT, or WLD transaction from the server treasury.',
    description:
      'Protected endpoint requiring server-side secrets (ONCHAIN_BROADCAST_ENABLED=true, ONCHAIN_RPC_URL, TREASURY_PRIVATE_KEY, BROADCAST_AUTH_TOKEN) and a matching Authorization: Bearer <BROADCAST_AUTH_TOKEN> header. Uses viem to sign EIP-1559 native ETH or ERC-20 transfers, broadcasts to the public network, and waits for 1 receipt confirmation.',
    idempotent: true,
    headers: [
      { name: 'Authorization', type: 'string', required: true, description: 'Bearer BROADCAST_AUTH_TOKEN configured in server secrets.' },
      { name: 'Idempotency-Key', type: 'string (UUID)', required: true, description: 'Prevents duplicate on-chain sends on network retries.' },
    ],
    requestParams: [
      { name: 'network', type: 'string', required: true, description: 'optimism, base, ethereum, polygon, or arbitrum.' },
      { name: 'asset', type: 'string', required: true, description: 'ETH, USDC, USDT, or WLD.' },
      { name: 'recipient_address', type: 'string', required: true, description: 'Destination 0x EVM wallet address.' },
      { name: 'amount', type: 'string (decimal)', required: true, description: 'Human-readable token amount (e.g., "12.50").' },
      { name: 'order_id', type: 'string', required: false, description: 'Optional order ID to update with the confirmed tx hash.' },
    ],
    responseParams: [
      { name: 'tx_hash', type: 'string', required: true, description: 'Confirmed public blockchain transaction hash.' },
      { name: 'explorer_url', type: 'string', required: true, description: 'Direct Etherscan / Basescan / Optimistic Etherscan link.' },
      { name: 'is_onchain_broadcast', type: 'boolean', required: true, description: 'Always true for real broadcasted transactions.' },
    ],
    defaultBodies: {
      USD: { network: 'base', asset: 'USDC', recipient_address: '0x71C7656EC7ab88b098defB751B7401B5f6d8976F', amount: '10.00' },
      NGN: { network: 'optimism', asset: 'WLD', recipient_address: '0x3fC91A3afd70395Cd496C647d5a6CC9D4B2b7FAD', amount: '5.0' },
    },
    sampleResponse: {
      tx_hash: '0x...',
      status: 'confirmed',
      block_number: '123456789',
      confirmations: 1,
      explorer_url: 'https://optimistic.etherscan.io/tx/0x...',
      blockchain_mode: 'live_evm_mainnet',
      is_onchain_broadcast: true,
    },
    possibleErrors: [
      { status: 503, code: 'onchain_broadcast_not_configured', summary: 'Required server-side secrets are missing.' },
      { status: 401, code: 'invalid_broadcast_token', summary: 'Missing or invalid BROADCAST_AUTH_TOKEN.' },
      { status: 422, code: 'invalid_wallet_address', summary: 'Invalid recipient EVM address.' },
    ],
  },
  {
    id: 'onchain-verify-tx',
    method: 'GET',
    path: '/v1/onchain/tx/{network}/{tx_hash}',
    sandboxPath: '/api/v1/onchain/tx/optimism/0x94c2e1f84b7a3d0e6c5a1f2d8e4b7c9a0d3e5f1a2b4c6d8e0f1a3b5c7d9e2f4a',
    title: 'Verify Public Transaction',
    group: 'On-Chain Settlement',
    summary: 'Query a public EVM RPC node to verify whether a tx_hash actually exists on-chain.',
    description:
      'Works in real time with zero API keys by querying public RPC endpoints for Ethereum, Optimism, Base, Polygon, or Arbitrum. Returns found_on_chain: false for simulated sandbox hashes and full receipt details + block explorer link for real mainnet/testnet transactions.',
    headers: [],
    requestParams: [
      { name: 'mode', type: "'mainnet' | 'testnet' (query)", required: false, description: 'Network mode to verify against (defaults to mainnet).' },
    ],
    responseParams: [
      { name: 'found_on_chain', type: 'boolean', required: true, description: 'True only if the transaction exists on the public chain.' },
      { name: 'confirmations', type: 'number', required: true, description: 'Live confirmation count calculated from chain head.' },
      { name: 'explorer_url', type: 'string', required: true, description: 'Block explorer URL for independent inspection.' },
    ],
    defaultBodies: { USD: {}, NGN: {} },
    sampleResponse: {
      found_on_chain: false,
      network: 'optimism',
      status: 'not_found',
      confirmations: 0,
      explorer_url: 'https://optimistic.etherscan.io/tx/0x94c2e1f84b7a3d0e6c5a1f2d8e4b7c9a0d3e5f1a2b4c6d8e0f1a3b5c7d9e2f4a',
    },
    possibleErrors: [{ status: 422, code: 'invalid_tx_hash', summary: 'Expected a 0x-prefixed 64-character hex hash.' }],
  },
];

export function buildOpenApiSpec() {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const ep of API_ENDPOINTS) {
    const methodKey = ep.method.toLowerCase();
    const normalizedPath = ep.path.replace(/^\/(?:api\/)?v1/, '') || '/';
    const security =
      ep.id === 'onchain-broadcast'
        ? [{ broadcastAuth: [] }]
        : ep.id === 'onchain-verify-tx'
          ? []
          : [{ bearerAuth: [] }];
    const successCode = ep.id === 'create-order' ? '201' : '200';

    paths[normalizedPath] = {
      ...(paths[normalizedPath] ?? {}),
      [methodKey]: {
        operationId: ep.id,
        summary: ep.title,
        description: ep.description,
        tags: [ep.group],
        security,
        ...(ep.method === 'POST'
          ? {
              requestBody: {
                required: true,
                content: {
                  'application/json': {
                    examples: {
                      USD: { value: ep.defaultBodies.USD },
                      NGN: { value: ep.defaultBodies.NGN },
                    },
                  },
                },
              },
            }
          : {}),
        responses: {
          [successCode]: {
            description: ep.summary,
            content: {
              'application/json': {
                example: ep.sampleResponse,
              },
            },
          },
          ...Object.fromEntries(
            ep.possibleErrors.map((e) => [
              String(e.status),
              {
                description: e.summary,
                content: {
                  'application/json': {
                    example: {
                      error: {
                        type: 'validation_error',
                        code: e.code,
                        message: e.summary,
                        retryable: false,
                        request_id: 'req_9f2a4c1b',
                        doc_url: `https://earthcash.io/errors#${e.code}`,
                      },
                    },
                  },
                },
              },
            ])
          ),
        },
      },
    };
  }

  return {
    openapi: '3.1.0',
    info: {
      title: 'Earth Cash On-Ramp API',
      version: '2026-10-01',
      description:
        'Fiat-to-crypto on-ramp API supporting USD (ACH, FedNow, Wire, Debit Card) and NGN / Nigerian Naira (NIP Instant Transfer, Virtual Account, Card, USSD) with optional World ID Proof of Personhood verification.',
    },
    servers: [
      { url: 'https://earth-ramp-hub.ai.studio/api/v1', description: 'Live Hosted API (HTTPS)' },
      { url: 'http://localhost:3000/api/v1', description: 'Local Docker / Dev Server' },
    ],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'API Key',
          description: 'Standard API key for quotes, orders, KYC, webhooks, and liquidity endpoints.',
        },
        broadcastAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'Broadcast Auth Token',
          description:
            'Privileged server-only token matching BROADCAST_AUTH_TOKEN. Required exclusively for signing live treasury transactions on POST /onchain/broadcast and POST /onramp/orders/{order_id}/settle-live.',
        },
      },
    },
    paths,
  };
}
