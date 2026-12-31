import { useState } from 'react';
import { ExternalLink, Search } from 'lucide-react';
import { ERROR_CODES, type ErrorCodeSpec } from '../data/guidesData';
import {
  DOCKER_COMPOSE_SNIPPET,
  DOCKER_ENV_SNIPPET,
  RETRY_BACKOFF_SNIPPET,
} from '../utils/codeSnippets';
import { CodeBlock } from './CodeBlock';

const CATEGORIES: ('All' | ErrorCodeSpec['category'])[] = [
  'All',
  'Authentication',
  'Quotes & FX',
  'USD Rails',
  'NGN Rails',
  'Identity & Compliance',
  'Wallets & Chain',
  'Rate Limits',
];

const SAMPLE_ERROR_ENVELOPE = JSON.stringify(
  {
    error: {
      type: 'validation_error',
      code: 'nip_underpayment_detected',
      message: 'Received ₦145,000.00 NGN, which is ₦5,000.00 below the quoted exact amount of ₦150,000.00 NGN.',
      param: 'fiat_amount',
      retryable: false,
      request_id: 'req_4a91f2c8d3b7',
      doc_url: 'https://docs.earthcash.io/errors#nip_underpayment_detected',
    },
  },
  null,
  2
);

export function ErrorsAndGuideSection({ mode }: { mode: 'errors' | 'identity' }) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'All' | ErrorCodeSpec['category']>('All');

  if (mode === 'identity') {
    return (
      <div className="space-y-12">
        <section className="space-y-3 pb-8 border-b border-slate-200 dark:border-slate-800">
          <div className="text-[12.5px] text-slate-500 dark:text-slate-400">
            Technical Reference · Grounded in Worldcoin Whitepaper (EU 2023/1114)
          </div>
          <h1 className="text-[30px] font-bold tracking-[-0.02em] text-slate-900 dark:text-white">
            Proof of Personhood &amp; ERC-4337 Architecture
          </h1>
          <p className="text-[15px] leading-[1.65] text-slate-600 dark:text-slate-300 max-w-3xl">
            How Earth Cash pairs traditional KYC rails (US SSN/ID and Nigeria BVN/NIN) with
            optional privacy-preserving World ID credentials and smart contract wallet delivery as
            specified in the attached whitepaper.
          </p>
          <div className="pt-2">
            <a
              href="/assets/aistudio/764602853-Worldcoin-Whitepaper_720a3432.pdf"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              <span>Open Reference PDF: Worldcoin Whitepaper (202 pages)</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </section>

        <section className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="space-y-2 pb-4 border-b md:border-b-0 border-slate-200 dark:border-slate-800">
            <div className="font-mono text-[12px] font-semibold text-teal-700 dark:text-teal-400">
              01 · Issuer (Orb / Device)
            </div>
            <h2 className="text-[17px] font-semibold text-slate-900 dark:text-white">
              Privacy-Preserving Uniqueness
            </h2>
            <p className="text-[14px] leading-[1.6] text-slate-600 dark:text-slate-300">
              Iris biometrics achieve global 1:N deduplication with false match rates below{' '}
              <span className="font-mono">2.5 × 10⁻¹⁴</span> while raw images remain locally processed
              or self-custodied via end-to-end encryption. Earth Cash never receives biometric data.
            </p>
          </div>
          <div className="space-y-2 pb-4 border-b md:border-b-0 border-slate-200 dark:border-slate-800">
            <div className="font-mono text-[12px] font-semibold text-teal-700 dark:text-teal-400">
              02 · User (Identity Wallet)
            </div>
            <h2 className="text-[17px] font-semibold text-slate-900 dark:text-white">
              Semaphore Groth16 Proofs
            </h2>
            <p className="text-[14px] leading-[1.6] text-slate-600 dark:text-slate-300">
              The wallet holds a Semaphore keypair (Poseidon hash over BN254) and generates a
              zero-knowledge proof confirming set membership inside the Merkle tree without exposing
              the user&apos;s identity commitment.
            </p>
          </div>
          <div className="space-y-2">
            <div className="font-mono text-[12px] font-semibold text-teal-700 dark:text-teal-400">
              03 · Verifier (Earth Cash API)
            </div>
            <h2 className="text-[17px] font-semibold text-slate-900 dark:text-white">
              Action-Scoped Nullifiers
            </h2>
            <p className="text-[14px] leading-[1.6] text-slate-600 dark:text-slate-300">
              POST <code className="font-mono text-[12.5px]">/v1/identity/world-id/verify</code> tracks
              the unique <code className="font-mono text-[12.5px]">nullifier_hash</code> per action
              context so users can unlock one-time fee waivers or higher instant ACH/NIP limits
              without cross-app tracking.
            </p>
          </div>
        </section>

        <section className="space-y-4">
          <h2 className="text-[20px] font-semibold text-slate-900 dark:text-white">
            WLD Token Contracts &amp; Multi-Chain Settlement
          </h2>
          <p className="text-[14.5px] leading-[1.6] text-slate-600 dark:text-slate-300 max-w-3xl">
            From the whitepaper tokenomics specification (pages 154–156 &amp; 181), WLD is an
            immutable ERC-20 token with a 10B initial supply cap. Most consumer purchases settle on
            Optimism Mainnet to minimize gas costs, paired with ERC-4337 smart contract wallet
            bundlers and relayers for seamless user experience.
          </p>

          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
            <table className="w-full text-left border-collapse text-[13.5px]">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 text-[12px] font-semibold text-slate-600 dark:text-slate-300">
                  <th className="py-3 px-4">Contract</th>
                  <th className="py-3 px-4">Network</th>
                  <th className="py-3 px-4">Address</th>
                  <th className="py-3 px-4">Role in On-Ramp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/80">
                <tr>
                  <td className="py-3 px-4 font-medium text-slate-900 dark:text-white">WLD Token (Primary)</td>
                  <td className="py-3 px-4 text-slate-700 dark:text-slate-300">Optimism Mainnet</td>
                  <td className="py-3 px-4 font-mono text-[12px] text-teal-700 dark:text-teal-400 break-all">
                    0xdc6ff44d5d932cbd77b52e5612ba0529dc6226f1
                  </td>
                  <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                    Main low-fee delivery venue for NGN &amp; international orders
                  </td>
                </tr>
                <tr>
                  <td className="py-3 px-4 font-medium text-slate-900 dark:text-white">WLD Token (Canonical)</td>
                  <td className="py-3 px-4 text-slate-700 dark:text-slate-300">Ethereum Mainnet</td>
                  <td className="py-3 px-4 font-mono text-[12px] text-teal-700 dark:text-teal-400 break-all">
                    0x163f8c2467924be0ae7b5347228cabf260318753
                  </td>
                  <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                    L1 settlement for high-value institutional orders
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <section className="space-y-4">
          <h2 className="text-[20px] font-semibold text-slate-900 dark:text-white">
            Production Go-Live Checklist
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-[14px] text-slate-700 dark:text-slate-300">
            {[
              'Store sk_live_... and whsec_... secrets strictly inside server environment variables.',
              'Attach a unique UUID v4 Idempotency-Key on every POST /v1/onramp/orders request.',
              'Refresh quotes automatically after 55 seconds so users never hit quote_expired errors.',
              'Handle order.underpaid explicitly on NGN NIP transfers (top-up delta or auto-refund).',
              'Verify US residency before presenting WLD; fallback cleanly to USDC, ETH, or BTC.',
              'Use webhooks as primary source of truth with GET /v1/onramp/orders/{id} fallback polling.',
              'Validate wallet addresses with POST /v1/wallets/validate before showing bank accounts.',
              'Log request_id on every non-2xx response for rapid support escalation.',
            ].map((item) => (
              <div
                key={item}
                className="flex items-start gap-2.5 p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-[#0F1722]"
              >
                <span className="font-mono text-teal-700 dark:text-teal-400 font-semibold mt-0.5">✓</span>
                <span>{item}</span>
              </div>
            ))}
          </div>
        </section>
      </div>
    );
  }

  const filteredErrors = ERROR_CODES.filter((err) => {
    const matchCat = category === 'All' || err.category === category;
    const q = query.trim().toLowerCase();
    const matchQ =
      !q ||
      err.code.toLowerCase().includes(q) ||
      err.message.toLowerCase().includes(q) ||
      err.resolution.toLowerCase().includes(q) ||
      err.category.toLowerCase().includes(q);
    return matchCat && matchQ;
  });

  return (
    <div className="space-y-12">
      <section className="space-y-3 pb-8 border-b border-slate-200 dark:border-slate-800">
        <h1 className="text-[30px] font-bold tracking-[-0.02em] text-slate-900 dark:text-white">
          Error Handling &amp; Retry Reference
        </h1>
        <p className="text-[15px] leading-[1.65] text-slate-600 dark:text-slate-300 max-w-2xl">
          All non-2xx responses share a predictable JSON error envelope with machine-readable codes,
          an explicit <code className="font-mono text-[13px]">retryable</code> boolean, and a{' '}
          <code className="font-mono text-[13px]">request_id</code> for tracing.
        </p>
      </section>

      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 space-y-2.5">
          <h2 className="text-[19px] font-semibold text-slate-900 dark:text-white">
            Standard Error Response Envelope
          </h2>
          <CodeBlock code={SAMPLE_ERROR_ENVELOPE} label="HTTP 422 Unprocessable Entity" />
        </div>
        <div className="lg:col-span-6 space-y-2.5">
          <h2 className="text-[19px] font-semibold text-slate-900 dark:text-white">
            Exponential Backoff Helper (TypeScript)
          </h2>
          <CodeBlock code={RETRY_BACKOFF_SNIPPET} label="earthCashFetch.ts" maxHeightClass="max-h-[290px]" />
        </div>
      </section>

      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 className="text-[20px] font-semibold text-slate-900 dark:text-white">
            Error Code Matrix ({filteredErrors.length})
          </h2>

          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search code, rail, or fix..."
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                category === cat
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
          <table className="w-full text-left border-collapse text-[13.5px]">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 text-[12px] font-semibold text-slate-600 dark:text-slate-300">
                <th className="py-3 px-4 whitespace-nowrap">Code</th>
                <th className="py-3 px-4 whitespace-nowrap">HTTP</th>
                <th className="py-3 px-4 whitespace-nowrap">Retryable</th>
                <th className="py-3 px-4">Cause &amp; Resolution</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/80">
              {filteredErrors.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-8 px-4 text-center text-slate-500 dark:text-slate-400">
                    No matching error codes found. Clear search or select &ldquo;All&rdquo;.
                  </td>
                </tr>
              ) : (
                filteredErrors.map((err) => (
                  <tr key={err.code} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="py-3 px-4 align-top whitespace-nowrap">
                      <div className="font-mono text-[12.5px] font-semibold text-red-700 dark:text-red-400">
                        {err.code}
                      </div>
                      <div className="text-[11.5px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {err.category}
                      </div>
                    </td>
                    <td className="py-3 px-4 align-top font-mono text-[12.5px] tabular-nums text-slate-800 dark:text-slate-200 whitespace-nowrap">
                      {err.http}
                    </td>
                    <td className="py-3 px-4 align-top text-[12.5px] whitespace-nowrap">
                      <span
                        className={
                          err.retryable
                            ? 'font-medium text-teal-700 dark:text-teal-400'
                            : 'text-slate-500 dark:text-slate-400'
                        }
                      >
                        {err.retryable ? 'Yes (backoff)' : 'No'}
                      </span>
                    </td>
                    <td className="py-3 px-4 align-top space-y-1">
                      <div className="text-slate-800 dark:text-slate-100">{err.message}</div>
                      <div className="text-[12.5px] text-slate-500 dark:text-slate-400">
                        Fix: {err.resolution}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Live On-Chain Broadcast Guide */}
      <section className="space-y-6 pt-10 border-t border-slate-200 dark:border-slate-800">
        <div className="space-y-2">
          <h2 className="text-[22px] font-bold tracking-[-0.015em] text-slate-900 dark:text-white">
            Live On-Chain Broadcast Flow (EVM)
          </h2>
          <p className="text-[14.5px] leading-[1.6] text-slate-600 dark:text-slate-300 max-w-3xl">
            Supported EVM networks: <code className="font-mono text-[13px]">ethereum, optimism, base, polygon, arbitrum</code> ·
            Supported assets: <code className="font-mono text-[13px]">ETH, USDC, USDT, WLD</code>. Always use{' '}
            <code className="font-mono text-[13px]">https://</code> in production—never send{' '}
            <code className="font-mono text-[13px]">TREASURY_PRIVATE_KEY</code> or{' '}
            <code className="font-mono text-[13px]">BROADCAST_AUTH_TOKEN</code> over unencrypted{' '}
            <code className="font-mono text-[13px]">http://</code>.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 space-y-4">
            <h3 className="text-[16px] font-semibold text-slate-900 dark:text-white">
              1. Required Server Environment Variables
            </h3>
            <CodeBlock
              label=".env (server-side only)"
              code={`ONCHAIN_BROADCAST_ENABLED=true
ONCHAIN_NETWORK_MODE=testnet # switch to mainnet after testing
ONCHAIN_RPC_URL=https://mainnet.optimism.io
TREASURY_PRIVATE_KEY=0xYOUR_TREASURY_WALLET_PRIVATE_KEY
BROADCAST_AUTH_TOKEN=your_secret_broadcast_token`}
            />

            <h3 className="text-[16px] font-semibold text-slate-900 dark:text-white pt-2">
              3. Broadcast Error Codes
            </h3>
            <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left border-collapse text-[12.5px]">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 font-semibold text-slate-700 dark:text-slate-300">
                    <th className="py-2.5 px-3">HTTP</th>
                    <th className="py-2.5 px-3">Error Code</th>
                    <th className="py-2.5 px-3">Cause &amp; Fix</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/80">
                  <tr>
                    <td className="py-2.5 px-3 font-mono">401</td>
                    <td className="py-2.5 px-3 font-mono text-teal-800 dark:text-teal-300">invalid_broadcast_token</td>
                    <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">Bearer header does not match server <code className="font-mono text-[11.5px]">BROADCAST_AUTH_TOKEN</code>.</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-3 font-mono">422</td>
                    <td className="py-2.5 px-3 font-mono text-teal-800 dark:text-teal-300">invalid_wallet_address</td>
                    <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300"><code className="font-mono text-[11.5px]">recipient_address</code> is not a valid EVM <code className="font-mono text-[11.5px]">0x...</code> address.</td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-3 font-mono">503</td>
                    <td className="py-2.5 px-3 font-mono text-teal-800 dark:text-teal-300">onchain_broadcast_not_configured</td>
                    <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">One or more required server secrets are missing.</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <div className="lg:col-span-7 space-y-3">
            <h3 className="text-[16px] font-semibold text-slate-900 dark:text-white">
              2. Complete On-Chain Broadcast Flow (Node.js)
            </h3>
            <CodeBlock
              label="broadcastAndVerify.mjs"
              maxHeightClass="max-h-[420px]"
              code={`import crypto from 'node:crypto';

const BASE_URL = 'https://earth-ramp-hub.ai.studio/api/v1'; // Always use HTTPS in production
const API_KEY = process.env.EARTHCASH_API_KEY;
const BROADCAST_TOKEN = process.env.BROADCAST_AUTH_TOKEN;

async function broadcastAndVerify() {
  // 1. Check live EVM broadcaster readiness
  const statusRes = await fetch(\`\${BASE_URL}/onchain/status\`, {
    headers: { Authorization: \`Bearer \${API_KEY}\` },
  });
  const status = await statusRes.json();
  if (!status.live_ready) {
    console.error('Broadcaster not ready. Missing:', status.missing_env_vars);
    return;
  }

  // 2. Broadcast real ERC-20 or native ETH transfer (Idempotency-Key prevents double send)
  const broadcastRes = await fetch(\`\${BASE_URL}/onchain/broadcast\`, {
    method: 'POST',
    headers: {
      Authorization: \`Bearer \${BROADCAST_TOKEN}\`,
      'Idempotency-Key': crypto.randomUUID(),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      network: 'optimism',
      asset: 'WLD',
      recipient_address: '0x3fC91A3afd70395Cd496C647d5a6CC9D4B2b7FAD',
      amount: '5.0',
    }),
  });
  const txData = await broadcastRes.json();
  if (!broadcastRes.ok) {
    throw new Error(\`[\${txData.error?.code}] \${txData.error?.message}\`);
  }
  console.log('Confirmed:', txData.tx_hash, txData.explorer_url);

  // 3. Independently verify the transaction via public RPC
  const verifyRes = await fetch(\`\${BASE_URL}/onchain/tx/optimism/\${txData.tx_hash}\`);
  console.log('On-Chain Verification:', await verifyRes.json());
}

broadcastAndVerify();`}
            />
          </div>
        </div>
      </section>

      {/* Self-Hosting with Docker Compose (PostgreSQL 16 + Redis 7) */}
      <section id="docker-self-hosting" className="space-y-6 pt-10 border-t border-slate-200 dark:border-slate-800">
        <div className="space-y-2">
          <h2 className="text-[22px] font-bold tracking-[-0.015em] text-slate-900 dark:text-white">
            Self-Hosting with Docker Compose (PostgreSQL 16 + Redis 7)
          </h2>
          <p className="text-[14.5px] leading-[1.6] text-slate-600 dark:text-slate-300 max-w-3xl">
            Run the full Earth Cash backend stack locally or on your own VPS with{' '}
            <code className="font-mono text-[13px]">postgres:16-alpine</code> (auto-initialized from{' '}
            <code className="font-mono text-[13px]">db/init.sql</code>) and{' '}
            <code className="font-mono text-[13px]">redis:7-alpine</code> (AOF persistence + password auth)
            on an isolated <code className="font-mono text-[13px]">earthcash-net</code> bridge network.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 space-y-4">
            <h3 className="text-[16px] font-semibold text-slate-900 dark:text-white">
              1. Configure <code className="font-mono text-[14px]">.env</code>
            </h3>
            <CodeBlock label=".env" code={DOCKER_ENV_SNIPPET} />

            <h3 className="text-[16px] font-semibold text-slate-900 dark:text-white pt-1">
              2. Start &amp; Verify Services
            </h3>
            <CodeBlock
              label="Terminal (Docker Compose v2)"
              code={`# 1. Copy template and set strong passwords
cp .env.example .env

# 2. Build & boot PostgreSQL 16, Redis 7, and Earth Cash API
docker compose up --build -d

# 3. Confirm all three services are healthy
docker compose ps
curl -sS http://localhost:3000/api/v1/health

# 4. Verify PostgreSQL tables & Redis authentication
set -a && source .env && set +a
docker exec -it earthcash-postgres psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "\\dt"
docker exec -it earthcash-redis redis-cli -a "$REDIS_PASSWORD" ping`}
            />
          </div>

          <div className="lg:col-span-7 space-y-3">
            <h3 className="text-[16px] font-semibold text-slate-900 dark:text-white">
              3. Production-Ready <code className="font-mono text-[14px]">docker-compose.yml</code>
            </h3>
            <CodeBlock
              label="docker-compose.yml"
              code={DOCKER_COMPOSE_SNIPPET}
              maxHeightClass="max-h-[480px]"
            />
          </div>
        </div>
      </section>
    </div>
  );
}
