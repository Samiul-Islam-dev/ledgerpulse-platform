import dotenv from "dotenv";
dotenv.config();

export const config = {
  port: Number(process.env.PORT || 5000),
  mongoUri: process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/ledgerpulse",
  clientOrigin: process.env.CLIENT_ORIGIN || "http://localhost:5173",
  signingSecret: process.env.WEBHOOK_SIGNING_SECRET || "dev-only-change-this-secret",
  concurrency: Math.max(1, Number(process.env.WORKER_CONCURRENCY || 4)),
  pollMs: Math.max(250, Number(process.env.WORKER_POLL_MS || 1200)),
  reconcileMs: Math.max(10000, Number(process.env.RECONCILIATION_INTERVAL_MS || 60000)),
  maxBytes: process.env.MAX_EVENT_BYTES || "64kb",
  timeoutMs: Number(process.env.DEFAULT_WEBHOOK_TIMEOUT_MS || 8000)
};
if (process.env.NODE_ENV === "production" && config.signingSecret === "dev-only-change-this-secret") {
  throw new Error("WEBHOOK_SIGNING_SECRET must be set in production");
}
