import { API_ENDPOINTS, buildOpenApiSpec } from '../data/apiSpec.ts';
import {
  CHECKOUT_STEPS,
  ERROR_CODES,
  FIAT_RAILS,
  SUPPORTED_ASSETS,
  WEBHOOK_EVENTS,
} from '../data/guidesData.ts';

export function buildOpenApiJson(): string {
  return JSON.stringify(buildOpenApiSpec(), null, 2);
}

export function buildPostmanCollection(): Record<string, unknown> {
  const groups = Array.from(new Set(API_ENDPOINTS.map((ep) => ep.group)));

  const items = groups.map((group) => ({
    name: group,
    item: API_ENDPOINTS.filter((ep) => ep.group === group).map((ep) => {
      const normalizedPath = ep.path
        .replace(/^\/(?:api\/)?v1/, '')
        .replace(/\{([^}]+)\}/g, ':$1');
      const pathSegments = normalizedPath.split('/').filter(Boolean);
      const isBroadcast = ep.id === 'onchain-broadcast';
      const isPublic = ep.id === 'onchain-verify-tx';

      const headers: { key: string; value: string; description?: string }[] = [];
      if (!isPublic) {
        headers.push({
          key: 'Authorization',
          value: isBroadcast ? 'Bearer {{broadcast_token}}' : 'Bearer {{api_key}}',
        });
      }
      if (ep.method === 'POST') {
        headers.push({ key: 'Content-Type', value: 'application/json' });
      }
      if (ep.idempotent) {
        headers.push({
          key: 'Idempotency-Key',
          value: `idem_{{$timestamp}}`,
          description: 'Unique key per request to prevent duplicate charges/broadcasts.',
        });
      }

      return {
        name: `${ep.method} ${ep.title}`,
        request: {
          method: ep.method,
          header: headers,
          url: {
            raw: `{{base_url}}/${pathSegments.join('/')}`,
            host: ['{{base_url}}'],
            path: pathSegments.map((seg) => (seg.startsWith(':') ? seg : seg)),
          },
          ...(ep.method === 'POST'
            ? {
                body: {
                  mode: 'raw',
                  raw: JSON.stringify(ep.defaultBodies.NGN, null, 2),
                  options: { raw: { language: 'json' } },
                },
              }
            : {}),
          description: ep.description,
        },
        response: [
          {
            name: 'Success Example',
            status: 'OK',
            code: 200,
            header: [{ key: 'Content-Type', value: 'application/json' }],
            body: JSON.stringify(ep.sampleResponse, null, 2),
          },
        ],
      };
    }),
  }));

  return {
    info: {
      name: 'Earth Cash On-Ramp API (v2026-10-01)',
      description:
        'Complete USD & NGN fiat-to-crypto on-ramp API collection including Quotes, Orders, Liquidity Pools, Live EVM On-Chain Broadcasting, World ID Verification, KYC, and Webhooks.',
      schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
    },
    variable: [
      { key: 'base_url', value: 'https://earth-ramp-hub.ai.studio/api/v1' },
      { key: 'api_key', value: 'sk_test_earthcash_sandbox_key' },
      { key: 'broadcast_token', value: 'REPLACE_WITH_BROADCAST_AUTH_TOKEN' },
    ],
    item: items,
  };
}

export function buildPostmanJson(): string {
  return JSON.stringify(buildPostmanCollection(), null, 2);
}

export function buildFullMarkdownDocs(): string {
  const lines: string[] = [];

  lines.push('# Earth Cash On-Ramp API Documentation');
  lines.push('');
  lines.push('> API Version `2026-10-01` · REST / JSON · Fiat-to-Crypto On-Ramp (USD & NGN)');
  lines.push('');
  lines.push('## Base URLs & Environments');
  lines.push('');
  lines.push('| Environment | Base URL | Blockchain Mode |');
  lines.push('| --- | --- | --- |');
  lines.push('| Live Hosted | `https://earth-ramp-hub.ai.studio/api/v1` | Public HTTPS API (sandbox by default; live EVM when server env vars are set) |');
  lines.push('| Custom Domain (Optional) | `https://earthcash.io/api/v1` | Available once custom domain DNS & TLS are configured |');
  lines.push('| Local Docker / Dev | `http://localhost:3000/api/v1` | Local PostgreSQL 16 + Redis 7 via `docker compose up` |');
  lines.push('');
  lines.push('Always use `https://` in production. Never send `TREASURY_PRIVATE_KEY`, `BROADCAST_AUTH_TOKEN`, or `sk_live_` keys from browser or mobile client code.');
  lines.push('');
  lines.push('## Authentication');
  lines.push('');
  lines.push('- Standard endpoints require `Authorization: Bearer <API_KEY>` (`sk_test_...` for sandbox, `sk_live_...` for production).');
  lines.push('- `POST /api/v1/onchain/broadcast` requires `Authorization: Bearer <BROADCAST_AUTH_TOKEN>` (server-side only).');
  lines.push('- `GET /api/v1/onchain/tx/{network}/{tx_hash}` is public and queries live EVM RPC nodes directly.');
  lines.push('- Pass `Idempotency-Key: <unique-id>` on mutating order, liquidity execution, and broadcast calls.');
  lines.push('');

  lines.push('## End-to-End Checkout Flow');
  lines.push('');
  for (const step of CHECKOUT_STEPS) {
    lines.push(`### ${step.number}. ${step.title}`);
    lines.push(`- **Endpoint:** \`${step.endpoint}\``);
    lines.push(`- **User Action:** ${step.userAction}`);
    lines.push(`- **Backend Action:** ${step.systemAction}`);
    lines.push(`- **USD:** ${step.usdDetail}`);
    lines.push(`- **NGN:** ${step.ngnDetail}`);
    lines.push('');
  }

  lines.push('## Supported Fiat Payment Rails');
  lines.push('');
  lines.push('| Currency | Method Key | Label | Min | Max | Fee | Settlement |');
  lines.push('| --- | --- | --- | --- | --- | --- | --- |');
  for (const rail of FIAT_RAILS) {
    lines.push(
      `| ${rail.currency} | \`${rail.method}\` | ${rail.label} | ${rail.min} | ${rail.max} | ${rail.fee} | ${rail.settlement} |`
    );
  }
  lines.push('');

  lines.push('## Supported Crypto Assets & Contracts');
  lines.push('');
  lines.push('| Asset | Name | Networks | Gasless Relay | Notes |');
  lines.push('| --- | --- | --- | --- | --- |');
  for (const asset of SUPPORTED_ASSETS) {
    lines.push(
      `| \`${asset.symbol}\` | ${asset.name} | ${asset.networks.join(', ')} | ${asset.gaslessRelay} | ${asset.contractNote} (${asset.jurisdictionNote}) |`
    );
  }
  lines.push('');

  lines.push('## Complete Endpoint Reference');
  lines.push('');
  for (const ep of API_ENDPOINTS) {
    lines.push(`### \`${ep.method} ${ep.path}\` — ${ep.title}`);
    lines.push(`**Group:** ${ep.group}${ep.idempotent ? ' · **Idempotency-Key Supported**' : ''}`);
    lines.push('');
    lines.push(ep.description);
    lines.push('');
    if (ep.headers.length > 0) {
      lines.push('**Headers:**');
      for (const h of ep.headers) {
        lines.push(`- \`${h.name}\` (${h.required ? 'required' : 'optional'}): ${h.description}`);
      }
      lines.push('');
    }
    if (ep.requestParams.length > 0) {
      lines.push('**Parameters:**');
      lines.push('| Name | Type | Required | Description |');
      lines.push('| --- | --- | --- | --- |');
      for (const p of ep.requestParams) {
        lines.push(`| \`${p.name}\` | \`${p.type}\` | ${p.required ? 'Yes' : 'No'} | ${p.description} |`);
      }
      lines.push('');
    }
    if (ep.method === 'POST') {
      lines.push('**Sample Request (NGN):**');
      lines.push('```json');
      lines.push(JSON.stringify(ep.defaultBodies.NGN, null, 2));
      lines.push('```');
      lines.push('');
    }
    lines.push('**Sample Response:**');
    lines.push('```json');
    lines.push(JSON.stringify(ep.sampleResponse, null, 2));
    lines.push('```');
    lines.push('');
  }

  lines.push('## Webhook Events & HMAC-SHA256 Verification');
  lines.push('');
  lines.push('| Event Type | Trigger | Order Status | Recommended Action |');
  lines.push('| --- | --- | --- | --- |');
  for (const evt of WEBHOOK_EVENTS) {
    lines.push(`| \`${evt.type}\` | ${evt.trigger} | \`${evt.orderStatus}\` | ${evt.recommendedAction} |`);
  }
  lines.push('');
  lines.push('Verify every webhook using the `EarthCash-Signature` header (`t=<unix_ts>,v1=<hex_hmac>`):');
  lines.push('');
  lines.push('```js');
  lines.push("import crypto from 'node:crypto';");
  lines.push('');
  lines.push('export function verifyEarthCashSignature(rawBody, signatureHeader, secret) {');
  lines.push("  const parts = Object.fromEntries(signatureHeader.split(',').map((p) => p.split('=')));");
  lines.push('  const timestamp = Number(parts.t);');
  lines.push('  if (!timestamp || Math.abs(Math.floor(Date.now() / 1000) - timestamp) > 300) return false;');
  lines.push("  const expected = crypto.createHmac('sha256', secret).update(`${timestamp}.${rawBody}`, 'utf8').digest('hex');");
  lines.push("  const a = Buffer.from(expected, 'hex');");
  lines.push("  const b = Buffer.from(parts.v1 || '', 'hex');");
  lines.push('  return a.length === b.length && a.length > 0 && crypto.timingSafeEqual(a, b);');
  lines.push('}');
  lines.push('```');
  lines.push('');

  lines.push('## Error Code Matrix');
  lines.push('');
  lines.push('| HTTP | Code | Category | Retryable | Resolution |');
  lines.push('| --- | --- | --- | --- | --- |');
  for (const err of ERROR_CODES) {
    lines.push(
      `| ${err.http} | \`${err.code}\` | ${err.category} | ${err.retryable ? 'Yes' : 'No'} | ${err.resolution} |`
    );
  }
  lines.push('');

  lines.push('## Live On-Chain Broadcast Setup (EVM)');
  lines.push('');
  lines.push('Configure these server-side environment variables before calling `POST /api/v1/onchain/broadcast`:');
  lines.push('');
  lines.push('```env');
  lines.push('ONCHAIN_BROADCAST_ENABLED=true');
  lines.push('ONCHAIN_NETWORK_MODE=testnet # switch to mainnet only after verification');
  lines.push('ONCHAIN_RPC_URL=https://mainnet.optimism.io');
  lines.push('TREASURY_PRIVATE_KEY=0xYOUR_SERVER_ONLY_KEY');
  lines.push('BROADCAST_AUTH_TOKEN=your_secret_broadcast_token');
  lines.push('```');
  lines.push('');
  lines.push('## Self-Hosted Docker Compose (PostgreSQL 16 + Redis 7)');
  lines.push('');
  lines.push('Run the Earth Cash API alongside `postgres:16-alpine` (auto-seeded from `db/init.sql`) and `redis:7-alpine` (AOF persistence + password auth) using the bundled `docker-compose.yml`:');
  lines.push('');
  lines.push('```bash');
  lines.push('cp .env.example .env');
  lines.push('# Set strong POSTGRES_PASSWORD and REDIS_PASSWORD in .env');
  lines.push('docker compose up --build -d');
  lines.push('docker compose ps');
  lines.push('curl -sS http://localhost:3000/api/v1/health');
  lines.push('set -a && source .env && set +a');
  lines.push('docker exec -it earthcash-postgres psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "\\dt"');
  lines.push('docker exec -it earthcash-redis redis-cli -a "$REDIS_PASSWORD" ping');
  lines.push('```');
  lines.push('');

  return lines.join('\n');
}

export function triggerFileDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
