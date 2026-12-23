# LedgerPulse

### Webhook Delivery, Idempotency & Reconciliation Platform

**Live Demo:** https://ledgerpulse-platform.vercel.app  
**Backend API:** https://ledgerpulse-platform.onrender.com

LedgerPulse is a full-stack webhook infrastructure platform designed to demonstrate reliable event processing, idempotent ingestion, signed webhook delivery, automated retries, dead-letter handling, and event reconciliation.

It includes an operational dashboard for monitoring events, tracking delivery attempts, managing endpoints, and reviewing audit activity.

---

## Overview

Webhook delivery is not always reliable. Requests can fail, arrive more than once, or remain unresolved.

LedgerPulse addresses these challenges through a persistent delivery queue, idempotency protection, retry scheduling, and reconciliation workflows — with a dashboard that makes the system's activity easy to inspect.

## Core Features

- **Idempotent Event Ingestion** — Prevents duplicate event creation using unique idempotency keys.
- **Signed Webhook Delivery** — Uses HMAC-SHA256 signatures to verify outgoing webhook requests.
- **Reliable Delivery Queue** — Uses atomic database leases to coordinate delivery workers.
- **Automatic Retries** — Applies exponential backoff with jitter for failed deliveries.
- **Dead-Letter Queue** — Keeps exhausted deliveries available for inspection and replay.
- **Event Replay** — Replays failed deliveries without losing previous delivery history.
- **Reconciliation** — Detects delivery state inconsistencies and records drift observations.
- **Audit Trail** — Maintains an append-only record of operational state changes.
- **Live Dashboard** — Provides real-time updates through Socket.IO.

## Tech Stack

| Area | Technologies |
|---|---|
| Frontend | React, TypeScript, Vite |
| Backend | Node.js, Express.js |
| Database | MongoDB, Mongoose |
| Real-time | Socket.IO |
| Security | HMAC-SHA256, Idempotency Keys |
| Architecture | Queue Workers, Retry Scheduling, Reconciliation |

## Architecture

```text
┌──────────────────┐
│   React Dashboard│
│  React + Vite    │
└────────┬─────────┘
         │ REST API / Socket.IO
         ▼
┌──────────────────┐
│   Express API    │
│ Event Ingestion  │
│ Idempotency      │
└────────┬─────────┘
         │
         ▼
┌──────────────────┐
│     MongoDB      │
│ Events & Queue   │
│ Attempts & Audit │
└────────┬─────────┘
         │
         ▼
┌──────────────────┐
│ Delivery Workers │
│ Retry & Replay   │
│ Reconciliation   │
└────────┬─────────┘
         │
         ▼
┌──────────────────┐
│ Webhook Endpoints│
└──────────────────┘
```

## Getting Started

### Requirements

- Node.js 20.11 or later
- MongoDB 6 or later
- npm

### Installation

Clone the repository:

```bash
git clone https://github.com/Samiul-Islam-dev/ledgerpulse-platform.git
cd ledgerpulse-platform
```

Install dependencies:

```bash
npm install
```

Create your environment file:

**Windows PowerShell**
```powershell
Copy-Item .env.example .env
```

**macOS / Linux**
```bash
cp .env.example .env
```

Configure the required environment variables in `.env`, including your MongoDB connection string.

### Run the Application

Seed the demo data:

```bash
npm run seed
```

Start the development environment:

```bash
npm run dev
```

Open the dashboard:

`http://localhost:5173`

The API runs at:

`http://localhost:5000`

## Production Build

Build the frontend and prepare the application:

```bash
npm run build
```

Start the production server:

```bash
npm start
```

The Express server serves the compiled frontend from `client/dist` when the production build is available.

## API Reference

### Event Ingestion

`POST /api/events`

Accepts an event and schedules webhook delivery.

**Required Headers**

```http
Content-Type: application/json
Idempotency-Key: invoice-evt-0001
```

**Example Request**

```json
{
  "type": "invoice.paid",
  "source": "billing-demo",
  "data": {
    "invoiceId": "inv_1001",
    "amount": 12900,
    "currency": "USD"
  }
}
```

**Response Behavior**

| Status | Description |
|---|---|
| `201` | New event accepted |
| `200` | Previously accepted event replayed |
| `400` | Invalid request or idempotency key |
| `413` | Request payload too large |
| `422` | Idempotency key reused with a different payload |

### Available Endpoints

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/overview` | Dashboard KPI summary |
| GET | `/api/events` | Retrieve events |
| GET | `/api/events/:id/attempts` | View delivery history |
| POST | `/api/events/:id/replay` | Replay a failed delivery |
| GET | `/api/dlq` | View dead-letter records |
| GET | `/api/audit` | Retrieve audit history |
| GET | `/api/endpoints` | List webhook endpoints |
| POST | `/api/endpoints` | Register an endpoint |
| PATCH | `/api/endpoints/:id` | Update endpoint status |
| DELETE | `/api/endpoints/:id` | Remove an endpoint |
| GET | `/api/metrics` | Operational metrics |
| GET | `/health` | Service health check |

## Reliability & Security

LedgerPulse demonstrates several reliability patterns:

- Unique database indexes for duplicate-event protection.
- Atomic delivery leases to prevent competing workers from finalizing the same job.
- Exponential retry scheduling with bounded jitter.
- Delivery history preservation during replay.
- HMAC-based webhook request signing.
- Append-only audit records at the application layer.

## Project Structure

```text
ledgerpulse-platform/
├── client/
│   └── React dashboard
├── server/
│   ├── API routes
│   ├── database models
│   ├── delivery workers
│   ├── reconciliation
│   └── seed scripts
├── .env.example
├── .gitignore
├── package.json
└── README.md
```

## Demo Data & Access Notice

The dashboard currently has no login or authentication wall. Anyone with access to a deployed instance can inspect and modify its demo data.

Use synthetic data only. Authentication, authorization, tenant isolation, and production security controls should be implemented before handling real customer or financial information.

## Future Improvements

- Authentication and role-based access control
- Multi-tenant event isolation
- Advanced delivery analytics
- Distributed queue infrastructure
- Configurable alerting and monitoring

## License

This project is licensed under the MIT License.
