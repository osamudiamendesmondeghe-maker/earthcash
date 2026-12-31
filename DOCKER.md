# Earth Cash — Docker, PostgreSQL 16 & Redis Self-Hosting Guide

> **Note:** In the hosted AI Studio preview, the live app uses **Firebase Firestore** because the Cloud SQL Developer Edition quota limit (maximum 2 apps per project) has been reached. Use this Docker Compose setup whenever you want to run Earth Cash with **PostgreSQL 16** and **Redis 7** locally or on your own server.

## Prerequisites

- Docker Engine `24+` and Docker Compose v2 (`docker compose version`)
- `openssl` (or any password generator) to create strong database and cache passwords

## Quick Start

1. Copy environment variables and generate strong PostgreSQL + Redis passwords:

```bash
cp .env.example .env
# Edit .env and set strong values for:
#   POSTGRES_PASSWORD
#   REDIS_PASSWORD
#   (and optional ONCHAIN_* / WORLD_ID_APP_ID / BROADCAST_AUTH_TOKEN keys)
```

2. Build and start **PostgreSQL 16**, **Redis 7**, and the **Earth Cash API** server:

```bash
docker compose up --build -d
```

3. Verify all three containers are healthy and initialized:

```bash
docker compose ps
curl -sS http://localhost:3000/api/v1/health | jq .
```

4. Confirm PostgreSQL tables and Redis connectivity:

```bash
# Load env vars from .env for CLI checks
set -a && source .env && set +a

# List PostgreSQL 16 tables (auto-seeded from db/init.sql)
docker exec -it earthcash-postgres psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "\dt"

# Verify seeded liquidity pools
docker exec -it earthcash-postgres psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "SELECT pool_id, available_balance FROM liquidity_pools;"

# Verify Redis 7 authentication & persistence
docker exec -it earthcash-redis redis-cli -a "$REDIS_PASSWORD" ping
```

## Included Services & Files

- `docker-compose.yml` — Runs three services on an isolated `earthcash-net` bridge network:
  - `postgres` (`postgres:16-alpine`) — Bound to `127.0.0.1:5432`, persists data in `earthcash_pgdata`, and auto-runs `db/init.sql` on first boot.
  - `redis` (`redis:7-alpine`) — Bound to `127.0.0.1:6379`, requires `REDIS_PASSWORD`, enables AOF persistence (`--appendonly yes`, `earthcash_redisdata` volume), and uses `256mb` `allkeys-lru` eviction for quotes, idempotency locks, and rate limits.
  - `api` (local `Dockerfile`) — Waits until both `postgres` and `redis` pass health checks, then serves REST API + docs on port `3000`.
- `Dockerfile` — Multi-stage Node 22 Alpine build running as non-root `node` user on port `3000`.
- `db/init.sql` — Idempotent PostgreSQL 16 schema covering `liquidity_pools` (7 seeded pools), `liquidity_quotes`, `liquidity_executions`, `onramp_quotes`, `onramp_orders`, `world_id_nullifiers`, `customer_kyc_records`, `webhook_endpoints`, `idempotency_keys`, and `onchain_broadcasts`.

## Production & Operations Tips

- Keep `POSTGRES_PORT` (`5432`) and `REDIS_PORT` (`6379`) bound to `127.0.0.1` so neither datastore is exposed to the public internet.
- Terminate TLS (`https://`) at a reverse proxy (Cloudflare, Caddy, or Nginx) before enabling `ONCHAIN_BROADCAST_ENABLED=true`.
- Inspect logs, back up PostgreSQL, or stop the stack:

```bash
# Stream API logs
docker compose logs -f api

# Backup PostgreSQL 16 database
docker exec earthcash-postgres pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB" > earthcash_backup.sql

# Stop containers (preserves volumes)
docker compose down

# Stop and remove volumes (full reset)
docker compose down -v
```
