import mongoose from "mongoose";

const { Schema, model } = mongoose;
const eventSchema = new Schema({
  idempotencyKey: { type: String, required: true, unique: true, index: true },
  payloadHash: { type: String, required: true },
  type: { type: String, required: true },
  source: { type: String, default: "api" },
  payload: { type: Schema.Types.Mixed, required: true },
  status: { type: String, enum: ["accepted", "queued", "delivered", "failed", "dlq"], default: "accepted", index: true },
  createdAt: { type: Date, default: Date.now, index: true }
}, { versionKey: false });
const endpointSchema = new Schema({
  name: { type: String, required: true },
  url: { type: String, required: true },
  secret: { type: String, required: true },
  enabled: { type: Boolean, default: true },
  subscribedEvents: { type: [String], default: [] },
  createdAt: { type: Date, default: Date.now }
}, { versionKey: false });
const deliverySchema = new Schema({
  event: { type: Schema.Types.ObjectId, ref: "Event", required: true, index: true },
  endpoint: { type: Schema.Types.ObjectId, ref: "Endpoint", required: true },
  status: { type: String, enum: ["queued", "leased", "delivered", "retrying", "dlq", "failed"], default: "queued", index: true },
  attempts: { type: Number, default: 0 },
  maxAttempts: { type: Number, default: 5 },
  nextAttemptAt: { type: Date, default: Date.now, index: true },
  leaseToken: String,
  leaseUntil: Date,
  lastStatusCode: Number,
  lastError: String,
  responseSnippet: String,
  deliveredAt: Date,
  replayOf: { type: Schema.Types.ObjectId, ref: "Delivery" },
  createdAt: { type: Date, default: Date.now }
}, { versionKey: false });
deliverySchema.index({ status: 1, nextAttemptAt: 1, leaseUntil: 1 });
const attemptSchema = new Schema({
  delivery: { type: Schema.Types.ObjectId, ref: "Delivery", index: true },
  number: Number,
  status: String,
  statusCode: Number,
  durationMs: Number,
  error: String,
  createdAt: { type: Date, default: Date.now }
}, { versionKey: false });
const auditSchema = new Schema({
  action: { type: String, required: true },
  entityType: String,
  entityId: String,
  detail: Schema.Types.Mixed,
  createdAt: { type: Date, default: Date.now, index: true }
}, { versionKey: false, strict: true });
auditSchema.pre("updateOne", function () { throw new Error("AuditLog is insert-only"); });
auditSchema.pre("findOneAndUpdate", function () { throw new Error("AuditLog is insert-only"); });
auditSchema.pre("deleteOne", function () { throw new Error("AuditLog is insert-only"); });

export const Event = model("Event", eventSchema);
export const Endpoint = model("Endpoint", endpointSchema);
export const Delivery = model("Delivery", deliverySchema);
export const Attempt = model("Attempt", attemptSchema);
export const AuditLog = model("AuditLog", auditSchema);
