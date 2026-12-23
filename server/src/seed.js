import mongoose from "mongoose";
import { config } from "./config.js";
import { Event, Endpoint, Delivery, Attempt, AuditLog } from "./models.js";
import { hashPayload } from "./utils.js";

await mongoose.connect(config.mongoUri);
await Promise.all([Event.deleteMany({}), Endpoint.deleteMany({}), Delivery.deleteMany({}), Attempt.deleteMany({}), AuditLog.deleteMany({})]);

const endpoints = await Endpoint.insertMany([
  { name: "Billing · Production mirror", url: "https://example.com/hooks/billing", secret: "seed-billing-secret", enabled: true, subscribedEvents: ["invoice.paid", "invoice.failed"] },
  { name: "Fulfilment service", url: "https://example.com/hooks/fulfilment", secret: "seed-fulfilment-secret", enabled: true, subscribedEvents: ["order.created", "order.shipped"] },
  { name: "Analytics warehouse", url: "https://example.com/hooks/analytics", secret: "seed-analytics-secret", enabled: false, subscribedEvents: [] }
]);
const samples = [
  ["invoice.paid", "billing-demo", { invoiceId: "inv_2048", amount: 12900, currency: "USD" }, "delivered"],
  ["order.created", "commerce-demo", { orderId: "ord_7712", items: 3, total: 249.5 }, "delivered"],
  ["invoice.failed", "billing-demo", { invoiceId: "inv_2049", reason: "card_declined" }, "dlq"],
  ["order.shipped", "commerce-demo", { orderId: "ord_7710", carrier: "DHL" }, "queued"],
  ["subscription.renewed", "billing-demo", { customerId: "cus_113", plan: "pro" }, "accepted"],
  ["order.created", "commerce-demo", { orderId: "ord_7713", items: 1, total: 49 }, "delivered"]
];
for (let i = 0; i < samples.length; i++) {
  const [type, source, data, state] = samples[i];
  const payload = { type, source, data };
  const event = await Event.create({ idempotencyKey: `seed-${i + 1}`, payloadHash: hashPayload(payload), type, source, payload: data, status: state });
  const target = endpoints[i % 2];
  const status = state === "dlq" ? "dlq" : state === "delivered" ? "delivered" : "queued";
  const delivery = await Delivery.create({
    event: event._id, endpoint: target._id, status, attempts: state === "dlq" ? 5 : state === "delivered" ? 1 : 0,
    lastStatusCode: state === "delivered" ? 200 : state === "dlq" ? 503 : undefined,
    lastError: state === "dlq" ? "Endpoint returned HTTP 503" : undefined
  });
  if (state === "delivered" || state === "dlq") await Attempt.create({
    delivery: delivery._id, number: delivery.attempts, status, statusCode: delivery.lastStatusCode,
    durationMs: 180 + i * 37, error: delivery.lastError
  });
  await AuditLog.create({ action: "seed.event_created", entityType: "event", entityId: String(event._id), detail: { type, seeded: true } });
}
await AuditLog.create({ action: "seed.completed", entityType: "system", entityId: "seed", detail: { endpointCount: endpoints.length, eventCount: samples.length } });
console.log("LedgerPulse seed complete: 3 endpoints, 6 events, delivery attempts, DLQ and audit entries.");
await mongoose.disconnect();
