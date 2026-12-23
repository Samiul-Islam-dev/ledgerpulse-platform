import crypto from "node:crypto";
import { Event, Endpoint, Delivery, Attempt } from "./models.js";
import { config } from "./config.js";
import { signBody, audit, safeError } from "./utils.js";

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const backoff = attempt => Math.min(60_000, 1000 * (2 ** Math.max(0, attempt - 1))) * (0.75 + Math.random() * 0.5);

async function claim() {
  const now = new Date();
  return Delivery.findOneAndUpdate(
    {
      $or: [
        { status: { $in: ["queued", "retrying"] }, nextAttemptAt: { $lte: now } },
        { status: "leased", leaseUntil: { $lt: now } }
      ]
    },
    { $set: { status: "leased", leaseToken: crypto.randomUUID(), leaseUntil: new Date(now.getTime() + 30_000) } },
    { sort: { nextAttemptAt: 1, createdAt: 1 }, new: true }
  );
}

async function deliver(delivery) {
  const started = Date.now();
  const token = delivery.leaseToken;
  const event = await Event.findById(delivery.event);
  const endpoint = await Endpoint.findById(delivery.endpoint);
  let statusCode, error, responseSnippet = "";
  try {
    if (!event || !endpoint || !endpoint.enabled) throw new Error("Event or enabled endpoint unavailable");
    const body = JSON.stringify({ id: event._id, type: event.type, source: event.source, data: event.payload, createdAt: event.createdAt });
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const signature = signBody(endpoint.secret || config.signingSecret, timestamp, body);
    const response = await fetch(endpoint.url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "X-LedgerPulse-Event": event.type,
        "X-LedgerPulse-Delivery": String(delivery._id),
        "X-LedgerPulse-Timestamp": timestamp,
        "X-LedgerPulse-Signature": `sha256=${signature}`
      },
      body,
      signal: AbortSignal.timeout(config.timeoutMs)
    });
    statusCode = response.status;
    responseSnippet = (await response.text()).slice(0, 300);
    if (!response.ok) throw new Error(`Endpoint returned HTTP ${response.status}`);
  } catch (err) { error = safeError(err); }

  const durationMs = Date.now() - started;
  const attemptNo = delivery.attempts + 1;
  const success = !error;
  const exhausted = !success && attemptNo >= delivery.maxAttempts;
  const nextStatus = success ? "delivered" : exhausted ? "dlq" : "retrying";
  const update = await Delivery.updateOne(
    { _id: delivery._id, status: "leased", leaseToken: token },
    { $set: {
      status: nextStatus, attempts: attemptNo, lastStatusCode: statusCode,
      lastError: error, responseSnippet, deliveredAt: success ? new Date() : undefined,
      nextAttemptAt: success || exhausted ? delivery.nextAttemptAt : new Date(Date.now() + backoff(attemptNo)),
      leaseToken: null, leaseUntil: null
    }}
  );
  if (!update.modifiedCount) return;
  await Attempt.create({ delivery: delivery._id, number: attemptNo, status: nextStatus, statusCode, durationMs, error });
  await audit(success ? "delivery.succeeded" : exhausted ? "delivery.dead_lettered" : "delivery.retry_scheduled",
    "delivery", delivery._id, { attempt: attemptNo, statusCode, error, durationMs });
  if (event) {
    const related = await Delivery.find({ event: event._id });
    const allDone = related.length > 0 && related.every(d => ["delivered", "dlq", "failed"].includes(d.status));
    const anyDelivered = related.some(d => d.status === "delivered");
    event.status = anyDelivered ? "delivered" : related.some(d => d.status === "dlq") ? "dlq" : allDone ? "failed" : "queued";
    await event.save();
  }
}

export function startWorker(io) {
  let active = 0;
  const tick = async () => {
    while (active < config.concurrency) {
      const job = await claim().catch(err => { console.error("Queue claim failed", err); return null; });
      if (!job) break;
      active++;
      deliver(job).catch(err => console.error("Delivery failed", err)).finally(async () => {
        active--;
        io.emit("ledgerpulse:update", { kind: "delivery", id: String(job._id) });
      });
    }
  };
  const timer = setInterval(tick, config.pollMs);
  tick();
  return () => clearInterval(timer);
}
