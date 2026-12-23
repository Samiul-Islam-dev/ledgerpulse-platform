# LedgerPulse

**Webhook Delivery, Idempotency & Reconciliation Platform** — a full-stack engineering capstone demonstrating reliable event ingestion, signed webhook delivery, retry scheduling, dead-letter handling, reconciliation, and an auditable operational console.

> **Demo/public-access warning:** This dashboard intentionally has no login, registration, or authentication wall. Anyone who can reach the deployment can inspect and mutate demo data, create events, and replay deliveries. Deploy only with synthetic data, restrict network access, and add authentication/authorization before using real customer or financial data.

## Architecture

- `client/`: React + TypeScript + Vite, responsive operations dashboard, Socket.IO live updates.
- `server/`: Express API, Mongoose persistence, Socket.IO, worker queue, HMAC signing, reconciliation.
- MongoDB is the durable source of truth. Delivery workers claim queued records with atomic `findOneAndUpdate` leases. Every state transition is recorded in an insert-only audit collection.

## Requirements

- Node.js 20.11+
- MongoDB 6+ (local or Atlas)
- A reachable test webhook URL for real delivery testing (seeded endpoints use `https://webhook.site/...` placeholders and are disabled until configured).

## Quick start

```bash
cp .env.example .env
npm install
npm run seed
npm run dev
```

Open `http://localhost:5173`. API runs at `http://localhost:5000`; `GET /health` reports service and database state.

On Windows PowerShell, use `Copy-Item .env.example .env` instead of `cp`.

## Production build

```bash
npm install
npm run build
npm start
```

Set `NODE_ENV=production`, `MONGODB_URI`, `WEBHOOK_SIGNING_SECRET`, and `CLIENT_ORIGIN`. The server serves the built SPA from `client/dist` when that directory exists. Put the service behind HTTPS and a reverse proxy with request limits and network policy.

## API

### `POST /api/events`

Headers:
- `Content-Type: application/json`
- `Idempotency-Key: <1..128 printable characters>`

Example:

```bash
curl -i http://localhost:5000/api/events \
  -H 'Content-Type: application/json' \
  -H 'Idempotency-Key: invoice-evt-0001' \
  -d '{"type":"invoice.paid","source":"billing-demo","data":{"invoiceId":"inv_1001","amount":12900,"currency":"USD"}}'
```

Semantics:
- `201`: newly accepted event.
- `200` + `Idempotent-Replayed: true`: same key and same canonical payload.
- `422`: same key reused with a different payload.
- `400`: missing/invalid key or malformed JSON.
- `413`: body exceeds `MAX_EVENT_BYTES`.

### Other routes

| Method | Route | Purpose |
|---|---|---|
| GET | `/api/overview` | KPI snapshot |
| GET | `/api/events` | Event list (`limit`, `status`) |
| GET | `/api/events/:id/attempts` | Delivery attempt history |
| POST | `/api/events/:id/replay` | Safe replay from DLQ / failed state |
| GET | `/api/dlq` | Dead-letter queue |
| GET | `/api/audit` | Immutable audit entries |
| GET | `/api/endpoints` | Webhook endpoint list |
| POST | `/api/endpoints` | Create endpoint |
| PATCH | `/api/endpoints/:id` | Enable/disable endpoint |
| DELETE | `/api/endpoints/:id` | Remove endpoint |
| GET | `/api/metrics` | JSON operational metrics |
| GET | `/health` | Liveness + database readiness |

### Webhook signature

Each delivery includes:
- `X-LedgerPulse-Event`
- `X-LedgerPulse-Delivery`
- `X-LedgerPulse-Timestamp`
- `X-LedgerPulse-Signature: sha256=<hex>`

The signature is HMAC-SHA256 over `<timestamp>.<raw-json-body>` using `WEBHOOK_SIGNING_SECRET`. Consumers should compare signatures in constant time and reject stale timestamps.

## Reliability notes

- A unique MongoDB index on `(idempotencyKey)` prevents concurrent duplicate ingestion.
- The queue uses atomic lease claims with a lease token and expiry. A worker can only finalize a delivery while holding its token.
- Retry delay is exponential with bounded jitter. Exhausted attempts move to the DLQ.
- Replay creates a fresh delivery record linked to the original event; it does not erase prior attempts or audit history.
- Audit entries are append-only at the application layer and have no update/delete API.
- Reconciliation periodically flags expected deliveries that are neither delivered nor actively queued. It records drift observations without silently rewriting delivery state.

## Seed data

`npm run seed` is idempotent. It creates three example endpoints, realistic events/deliveries, one DLQ item, attempts, and audit entries. It does not make outbound requests.

## Safety and production hardening

This is a portfolio-grade reference implementation, not a payment processor or a compliance certification. Before production use:
1. Add authentication, tenant isolation, role-based authorization, CSRF protection where applicable, and per-tenant secrets.
2. Restrict outbound webhook destinations to prevent SSRF (allowlist hosts/IP ranges; block private, loopback, link-local, and metadata IPs; revalidate DNS on each connection).
3. Add TLS, secret rotation, encrypted secret storage, rate limiting at the edge, request tracing, alerting, and backups.
4. Use a dedicated queue/broker at larger scale, and implement distributed scheduling/lease renewal.
5. Review retention, privacy, data residency, and operational recovery requirements.

## License

MIT
