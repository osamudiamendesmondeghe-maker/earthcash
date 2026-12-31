export type CodeLang = 'nodejs' | 'python' | 'curl' | 'go';

export type EndpointAuthMode = 'api_key' | 'broadcast' | 'none';

export function buildRequestSnippet(
  lang: CodeLang,
  method: 'POST' | 'GET',
  path: string,
  body: Record<string, unknown>,
  options?: {
    idempotent?: boolean;
    baseUrl?: string;
    authMode?: EndpointAuthMode;
    idempotencyKey?: string;
  }
): string {
  const baseUrl = (options?.baseUrl ?? 'https://earth-ramp-hub.ai.studio/api/v1').replace(/\/+$/, '');
  const normalizedPath = baseUrl.endsWith('/api/v1')
    ? path.replace(/^\/(?:api\/)?v1(?=\/|$)/, '')
    : path;
  const fullUrl = `${baseUrl}${normalizedPath}`;
  const hasBody = method === 'POST' && Object.keys(body).length > 0;
  const jsonBody = JSON.stringify(body, null, 2);
  const authMode: EndpointAuthMode = options?.authMode ?? 'api_key';
  const envVarName =
    authMode === 'broadcast' ? 'BROADCAST_AUTH_TOKEN' : 'EARTHCASH_API_KEY';
  const sampleIdemKey =
    options?.idempotencyKey?.trim() || 'c4f3d2a1-98b7-4e6a-8c2d-1f4e5a6b7c8d';

  if (lang === 'curl') {
    const authHeader =
      authMode === 'none'
        ? null
        : authMode === 'broadcast'
          ? `-H "Authorization: Bearer \${BROADCAST_AUTH_TOKEN}"`
          : `-H "Authorization: Bearer \${EARTHCASH_API_KEY:-sk_test_earthcash_sandbox_key}"`;

    const headers = [
      authHeader,
      options?.idempotent ? `-H "Idempotency-Key: ${sampleIdemKey}"` : null,
      hasBody ? `-H "Content-Type: application/json"` : null,
    ].filter(Boolean);

    const parts = [`curl -sS -X ${method} "${fullUrl}"`, ...headers];
    if (hasBody) {
      const escapedJson = jsonBody.replace(/'/g, "'\\''");
      parts.push(`-d '${escapedJson}'`);
    }
    return parts.join(' \\\n  ');
  }

  if (lang === 'nodejs') {
    const headersLines = [
      authMode !== 'none'
        ? `    Authorization: \`Bearer \${process.env.${envVarName}}\`,`
        : null,
      options?.idempotent ? `    'Idempotency-Key': crypto.randomUUID(),` : null,
      hasBody ? `    'Content-Type': 'application/json',` : null,
    ]
      .filter(Boolean)
      .join('\n');

    const imports = options?.idempotent ? `import crypto from 'node:crypto';\n\n` : '';
    const headersBlock = headersLines
      ? `\n  headers: {\n${headersLines}\n  },`
      : '';
    const bodyBlock = hasBody
      ? `\n  body: JSON.stringify(${jsonBody
          .split('\n')
          .map((l, i) => (i === 0 ? l : `  ${l}`))
          .join('\n')}),`
      : '';

    return `${imports}const response = await fetch('${fullUrl}', {
  method: '${method}',${headersBlock}${bodyBlock}
});

const data = await response.json();
if (!response.ok) {
  throw new Error(
    \`[\${data.error?.code ?? response.status}] \${data.error?.message ?? 'Request failed'} (req: \${data.error?.request_id ?? 'n/a'})\`
  );
}

console.log(data);`;
  }

  if (lang === 'python') {
    const pyBody = jsonBody
      .replace(/\btrue\b/g, 'True')
      .replace(/\bfalse\b/g, 'False')
      .replace(/\bnull\b/g, 'None');

    const importList = [
      authMode !== 'none' ? 'os' : null,
      options?.idempotent ? 'uuid' : null,
      'requests',
    ].filter(Boolean);

    const headerLines = [
      authMode !== 'none'
        ? `    "Authorization": f"Bearer {os.environ['${envVarName}']}",`
        : null,
      options?.idempotent ? `    "Idempotency-Key": str(uuid.uuid4()),` : null,
      hasBody ? `    "Content-Type": "application/json",` : null,
    ].filter(Boolean);

    const headersBlock =
      headerLines.length > 0 ? `headers = {\n${headerLines.join('\n')}\n}\n\n` : '';
    const headersArg = headerLines.length > 0 ? ', headers=headers' : '';

    return `import ${importList.join(', ')}

${headersBlock}${
      hasBody
        ? `payload = ${pyBody}

res = requests.${method.toLowerCase()}(
    "${fullUrl}",${headersArg}, json=payload, timeout=15
)`
        : `res = requests.${method.toLowerCase()}("${fullUrl}"${headersArg}, timeout=15)`
    }
if not res.ok:
    err = res.json().get("error", {})
    raise RuntimeError(f"[{err.get('code', res.status_code)}] {err.get('message', res.text)}")

print(res.json())`;
  }

  // Go
  const goImports = [
    hasBody ? '"bytes"' : null,
    '"fmt"',
    '"io"',
    '"net/http"',
    authMode !== 'none' ? '"os"' : null,
  ]
    .filter(Boolean)
    .map((imp) => `    ${imp}`)
    .join('\n');

  const goHeaderLines = [
    authMode !== 'none'
      ? `    req.Header.Set("Authorization", "Bearer "+os.Getenv("${envVarName}"))`
      : null,
    options?.idempotent
      ? `    req.Header.Set("Idempotency-Key", "${sampleIdemKey}")`
      : null,
    hasBody ? `    req.Header.Set("Content-Type", "application/json")` : null,
  ]
    .filter(Boolean)
    .join('\n');

  return `package main

import (
${goImports}
)

func main() {
    ${
      hasBody
        ? `body := bytes.NewBufferString(\`${jsonBody}\`)\n    req, _ := http.NewRequest("${method}", "${fullUrl}", body)`
        : `req, _ := http.NewRequest("${method}", "${fullUrl}", nil)`
    }${goHeaderLines ? `\n${goHeaderLines}` : ''}
    resp, err := http.DefaultClient.Do(req)
    if err != nil {
        panic(err)
    }
    defer resp.Body.Close()
    raw, _ := io.ReadAll(resp.Body)
    fmt.Println(resp.StatusCode, string(raw))
}`;
}

export const DOCKER_COMPOSE_SNIPPET = `services:
  postgres:
    image: postgres:16-alpine
    container_name: earthcash-postgres
    restart: unless-stopped
    environment:
      POSTGRES_DB: \${POSTGRES_DB:-earthcash}
      POSTGRES_USER: \${POSTGRES_USER:-earthcash}
      POSTGRES_PASSWORD: \${POSTGRES_PASSWORD:?Set POSTGRES_PASSWORD in .env}
    volumes:
      - earthcash_pgdata:/var/lib/postgresql/data
      - ./db/init.sql:/docker-entrypoint-initdb.d/01-init.sql:ro
    ports:
      - "127.0.0.1:\${POSTGRES_PORT:-5432}:5432"
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U \${POSTGRES_USER:-earthcash} -d \${POSTGRES_DB:-earthcash}"]
      interval: 10s
      timeout: 5s
      retries: 5
      start_period: 10s
    networks:
      - earthcash-net

  redis:
    image: redis:7-alpine
    container_name: earthcash-redis
    restart: unless-stopped
    command: >
      sh -c 'exec redis-server
      --appendonly yes
      --maxmemory 256mb
      --maxmemory-policy allkeys-lru
      --requirepass "$$REDIS_PASSWORD"'
    environment:
      REDIS_PASSWORD: \${REDIS_PASSWORD:?Set REDIS_PASSWORD in .env}
    volumes:
      - earthcash_redisdata:/data
    ports:
      - "127.0.0.1:\${REDIS_PORT:-6379}:6379"
    healthcheck:
      test: ["CMD-SHELL", "redis-cli -a $$REDIS_PASSWORD ping | grep -q PONG"]
      interval: 10s
      timeout: 5s
      retries: 5
      start_period: 5s
    networks:
      - earthcash-net

  api:
    build:
      context: .
      dockerfile: Dockerfile
    container_name: earthcash-api
    restart: unless-stopped
    depends_on:
      postgres:
        condition: service_healthy
      redis:
        condition: service_healthy
    env_file:
      - .env
    environment:
      NODE_ENV: production
      PORT: 3000
      POSTGRES_HOST: postgres
      POSTGRES_PORT: 5432
      POSTGRES_DB: \${POSTGRES_DB:-earthcash}
      POSTGRES_USER: \${POSTGRES_USER:-earthcash}
      POSTGRES_PASSWORD: \${POSTGRES_PASSWORD:?Set POSTGRES_PASSWORD in .env}
      REDIS_HOST: redis
      REDIS_PORT: 6379
      REDIS_PASSWORD: \${REDIS_PASSWORD:?Set REDIS_PASSWORD in .env}
      REDIS_URL: redis://:\${REDIS_PASSWORD}@redis:6379
    ports:
      - "3000:3000"
    healthcheck:
      test: ["CMD-SHELL", "wget -qO- http://127.0.0.1:3000/api/v1/health || exit 1"]
      interval: 30s
      timeout: 5s
      retries: 3
      start_period: 15s
    networks:
      - earthcash-net

volumes:
  earthcash_pgdata:
    driver: local
  earthcash_redisdata:
    driver: local

networks:
  earthcash-net:
    driver: bridge`;

export const DOCKER_ENV_SNIPPET = `# PostgreSQL 16 (docker-compose.yml)
POSTGRES_HOST=postgres
POSTGRES_PORT=5432
POSTGRES_DB=earthcash
POSTGRES_USER=earthcash
POSTGRES_PASSWORD=REPLACE_WITH_STRONG_PG_PASSWORD

# Redis 7 (quotes cache, idempotency locks, rate limiting)
REDIS_HOST=redis
REDIS_PORT=6379
REDIS_PASSWORD=REPLACE_WITH_STRONG_REDIS_PASSWORD
REDIS_URL=redis://:REPLACE_WITH_STRONG_REDIS_PASSWORD@redis:6379

# Optional Live EVM On-Chain Broadcasting (keep false for sandbox)
ONCHAIN_BROADCAST_ENABLED=false
ONCHAIN_NETWORK_MODE=testnet`;

export const WEBHOOK_VERIFY_SNIPPETS: Record<'node' | 'python' | 'go', string> = {
  node: `import crypto from 'crypto';
import express from 'express';

const app = express();

// IMPORTANT: Always read the raw request bytes before JSON parsing
app.post('/webhooks/earthcash', express.raw({ type: 'application/json' }), (req, res) => {
  const sigHeader = req.header('EarthCash-Signature') || '';
  const parts = Object.fromEntries(sigHeader.split(',').map((kv) => kv.split('=')));
  const timestamp = Number(parts.t);
  const signatureHex = parts.v1 || '';

  // 1. Reject stale webhooks outside 5-minute replay window
  if (!timestamp || Math.abs(Date.now() / 1000 - timestamp) > 300) {
    return res.status(400).send('Stale timestamp');
  }

  // 2. Compute expected HMAC-SHA256 digest
  const signedPayload = \`\${timestamp}.\${req.body.toString('utf8')}\`;
  const expected = crypto
    .createHmac('sha256', process.env.EARTHCASH_WEBHOOK_SECRET!)
    .update(signedPayload, 'utf8')
    .digest('hex');

  // 3. Constant-time comparison to prevent timing attacks
  const a = Buffer.from(expected, 'hex');
  const b = Buffer.from(signatureHex, 'hex');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return res.status(401).send('Invalid signature');
  }

  const event = JSON.parse(req.body.toString('utf8'));
  // 4. Deduplicate using event.event_id and return 200 immediately
  switch (event.type) {
    case 'order.settled':
      // Mark user purchase complete with event.data.tx_hash
      break;
    case 'order.underpaid':
      // Trigger NGN shortfall top-up or auto-refund notice
      break;
  }
  return res.status(200).json({ received: true });
});`,
  python: `import hashlib, hmac, os, time
from fastapi import FastAPI, Header, HTTPException, Request

app = FastAPI()

@app.post("/webhooks/earthcash")
async def earthcash_webhook(request: Request, earthcash_signature: str = Header(...)):
    raw_body = await request.body()
    pairs = dict(item.split("=", 1) for item in earthcash_signature.split(","))
    ts = int(pairs.get("t", "0"))
    provided_sig = pairs.get("v1", "")

    if abs(time.time() - ts) > 300:
        raise HTTPException(status_code=400, detail="Stale webhook timestamp")

    signed = f"{ts}.".encode("utf-8") + raw_body
    expected = hmac.new(
        os.environ["EARTHCASH_WEBHOOK_SECRET"].encode("utf-8"),
        signed,
        hashlib.sha256,
    ).hexdigest()

    if not hmac.compare_digest(expected, provided_sig):
        raise HTTPException(status_code=401, detail="Invalid signature")

    event = await request.json()
    # Process event.event_id idempotently in a background worker
    return {"received": True, "type": event.get("type")}`,
  go: `package webhooks

import (
    "crypto/hmac"
    "crypto/sha256"
    "encoding/hex"
    "fmt"
    "math"
    "strconv"
    "strings"
    "time"
)

func VerifyEarthCashSignature(rawBody []byte, header string, secret string) bool {
    kv := map[string]string{}
    for _, part := range strings.Split(header, ",") {
        pair := strings.SplitN(strings.TrimSpace(part), "=", 2)
        if len(pair) == 2 {
            kv[pair[0]] = pair[1]
        }
    }
    ts, err := strconv.ParseInt(kv["t"], 10, 64)
    if err != nil || math.Abs(float64(time.Now().Unix()-ts)) > 300 {
        return false
    }
    mac := hmac.New(sha256.New, []byte(secret))
    mac.Write([]byte(fmt.Sprintf("%d.", ts)))
    mac.Write(rawBody)
    expected := hex.EncodeToString(mac.Sum(nil))
    return hmac.Equal([]byte(expected), []byte(kv["v1"]))
}`,
};

export const RETRY_BACKOFF_SNIPPET = `export async function earthCashFetch<T>(
  path: string,
  init: RequestInit,
  maxRetries = 4
): Promise<T> {
  const idempotencyKey =
    init.method === 'POST' ? crypto.randomUUID() : undefined;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const res = await fetch(\`https://earth-ramp-hub.ai.studio/api/v1\${path}\`, {
      ...init,
      headers: {
        Authorization: \`Bearer \${process.env.EARTHCASH_API_KEY}\`,
        'Content-Type': 'application/json',
        ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
        ...init.headers,
      },
    });

    if (res.ok) return (await res.json()) as T;

    const payload = await res.json().catch(() => ({}));
    const retryable =
      res.status === 429 || res.status >= 500 || payload?.error?.retryable === true;

    if (!retryable || attempt === maxRetries) {
      throw new Error(
        \`EarthCash API error [\${payload?.error?.code ?? res.status}]: \${
          payload?.error?.message ?? res.statusText
        }\`
      );
    }

    const retryAfterSec = Number(res.headers.get('Retry-After'));
    const baseDelayMs = retryAfterSec > 0 ? retryAfterSec * 1000 : 250 * 2 ** attempt;
    const jitterMs = Math.random() * 150;
    await new Promise((r) => setTimeout(r, Math.min(baseDelayMs + jitterMs, 8000)));
  }

  throw new Error('Exhausted retry attempts');
}`;
