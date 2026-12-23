import express from "express";
import mongoose from "mongoose";
import { Event, Endpoint, Delivery, Attempt, AuditLog } from "./models.js";
import { hashPayload, audit } from "./utils.js";

export function createRouter(io) {
  const router = express.Router();

  router.post("/events", async (req, res, next) => {
    try {
      const key = req.get("Idempotency-Key");
      if (!key || key.length > 128 || !/^[\x21-\x7E]+$/.test(key)) {
        return res.status(400).json({ error: "Idempotency-Key must contain 1–128 printable ASCII characters." });
      }
      if (!req.body || typeof req.body !== "object" || Array.isArray(req.body) || !req.body.type || typeof req.body.type !== "string") {
        return res.status(400).json({ error: "JSON object with a string 'type' is required." });
      }
      const payloadHash = hashPayload(req.body);
      const existing = await Event.findOne({ idempotencyKey: key });
      if (existing) {
        if (existing.payloadHash !== payloadHash) return res.status(422).json({ error: "Idempotency key was already used with a different payload." });
        res.set("Idempotent-Replayed", "true");
        return res.status(200).json({ event: existing, replayed: true });
      }
      const endpoints = await Endpoint.find({ enabled: true, $or: [{ subscribedEvents: { $size: 0 } }, { subscribedEvents: req.body.type }] });
      let event;
      try {
        event = await Event.create({
          idempotencyKey: key, payloadHash, type: req.body.type,
          source: req.body.source || "api", payload: req.body.data ?? {}
        });
      } catch (err) {
        if (err.code === 11000) {
          const raced = await Event.findOne({ idempotencyKey: key });
          if (raced?.payloadHash === payloadHash) {
            res.set("Idempotent-Replayed", "true");
            return res.status(200).json({ event: raced, replayed: true });
          }
          return res.status(422).json({ error: "Idempotency key conflict." });
        }
        throw err;
      }
      const deliveries = endpoints.map(endpoint => ({ event: event._id, endpoint: endpoint._id }));
      if (deliveries.length) await Delivery.insertMany(deliveries);
      event.status = deliveries.length ? "queued" : "accepted";
      await event.save();
      await audit("event.accepted", "event", event._id, { type: event.type, endpointCount: deliveries.length, idempotencyKey: key });
      io.emit("ledgerpulse:update", { kind: "event", id: String(event._id) });
      return res.status(201).json({ event, deliveriesCreated: deliveries.length });
    } catch (err) { next(err); }
  });

  router.get("/overview", async (_req, res, next) => {
    try {
      const [events, deliveries, endpoints, dlq, delivered, failed, recent] = await Promise.all([
        Event.countDocuments(), Delivery.countDocuments(), Endpoint.countDocuments({ enabled: true }),
        Delivery.countDocuments({ status: "dlq" }), Delivery.countDocuments({ status: "delivered" }),
        Delivery.countDocuments({ status: { $in: ["failed", "dlq"] } }),
        Event.find().sort({ createdAt: -1 }).limit(8)
      ]);
      res.json({ events, deliveries, endpoints, dlq, delivered, failed, successRate: deliveries ? Math.round(delivered / deliveries * 100) : 100, recent });
    } catch (err) { next(err); }
  });
  router.get("/events", async (req, res, next) => {
    try {
      const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
      const filter = req.query.status ? { status: req.query.status } : {};
      const rows = await Event.find(filter).sort({ createdAt: -1 }).limit(limit).lean();
      const ids = rows.map(r => r._id);
      const deliveries = await Delivery.find({ event: { $in: ids } }).populate("endpoint", "name url").lean();
      res.json(rows.map(e => ({ ...e, deliveries: deliveries.filter(d => String(d.event) === String(e._id)) })));
    } catch (err) { next(err); }
  });
  router.get("/events/:id/attempts", async (req, res, next) => {
    try {
      const deliveries = await Delivery.find({ event: req.params.id }).populate("endpoint", "name url").sort({ createdAt: -1 });
      const attempts = await Attempt.find({ delivery: { $in: deliveries.map(d => d._id) } }).sort({ createdAt: -1 });
      res.json({ deliveries, attempts });
    } catch (err) { next(err); }
  });
  router.post("/events/:id/replay", async (req, res, next) => {
    try {
      const originals = await Delivery.find({ event: req.params.id, status: "dlq" });
      if (!originals.length) return res.status(409).json({ error: "No dead-letter deliveries found for this event." });
      const created = await Delivery.insertMany(originals.map(d => ({
        event: d.event, endpoint: d.endpoint, replayOf: d._id, maxAttempts: d.maxAttempts
      })));
      await audit("delivery.replayed", "event", req.params.id, { newDeliveryIds: created.map(d => String(d._id)) });
      await Event.updateOne({ _id: req.params.id }, { $set: { status: "queued" } });
      io.emit("ledgerpulse:update", { kind: "replay", id: req.params.id });
      res.status(202).json({ replayed: created.length, deliveries: created });
    } catch (err) { next(err); }
  });
  router.get("/dlq", async (_req, res, next) => {
    try {
      res.json(await Delivery.find({ status: "dlq" }).populate("event").populate("endpoint", "name url").sort({ updatedAt: -1, createdAt: -1 }));
    } catch (err) { next(err); }
  });
  router.get("/audit", async (req, res, next) => {
    try { res.json(await AuditLog.find().sort({ createdAt: -1 }).limit(Math.min(200, Number(req.query.limit) || 100)).lean()); }
    catch (err) { next(err); }
  });
  router.get("/endpoints", async (_req, res, next) => {
    try { res.json(await Endpoint.find().select("-secret").sort({ createdAt: -1 })); } catch (err) { next(err); }
  });
  router.post("/endpoints", async (req, res, next) => {
    try {
      const { name, url, subscribedEvents = [] } = req.body || {};
      let parsed;
      try { parsed = new URL(url); } catch { return res.status(400).json({ error: "A valid endpoint URL is required." }); }
      if (!["http:", "https:"].includes(parsed.protocol) || !name) return res.status(400).json({ error: "Name and HTTP(S) URL are required." });
      const endpoint = await Endpoint.create({ name, url: parsed.toString(), subscribedEvents, secret: req.body.secret || cryptoSecret() });
      await audit("endpoint.created", "endpoint", endpoint._id, { name, url: endpoint.url });
      const result = endpoint.toObject(); delete result.secret;
      res.status(201).json(result);
    } catch (err) { next(err); }
  });
  router.patch("/endpoints/:id", async (req, res, next) => {
    try {
      const endpoint = await Endpoint.findByIdAndUpdate(req.params.id, { $set: { enabled: Boolean(req.body.enabled) } }, { new: true }).select("-secret");
      if (!endpoint) return res.status(404).json({ error: "Endpoint not found." });
      await audit("endpoint.updated", "endpoint", endpoint._id, { enabled: endpoint.enabled });
      res.json(endpoint);
    } catch (err) { next(err); }
  });
  router.delete("/endpoints/:id", async (req, res, next) => {
    try {
      const endpoint = await Endpoint.findByIdAndDelete(req.params.id);
      if (!endpoint) return res.status(404).json({ error: "Endpoint not found." });
      await audit("endpoint.deleted", "endpoint", endpoint._id, { name: endpoint.name });
      res.status(204).end();
    } catch (err) { next(err); }
  });
  router.get("/metrics", async (_req, res, next) => {
    try {
      const [byStatus, attempts, endpoints] = await Promise.all([
        Delivery.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
        Attempt.aggregate([{ $group: { _id: null, total: { $sum: 1 }, avgDurationMs: { $avg: "$durationMs" } } }]),
        Endpoint.countDocuments({ enabled: true })
      ]);
      res.json({ generatedAt: new Date().toISOString(), queue: Object.fromEntries(byStatus.map(x => [x._id, x.count])), attempts: attempts[0] || { total: 0, avgDurationMs: 0 }, enabledEndpoints: endpoints });
    } catch (err) { next(err); }
  });
  return router;
}
function cryptoSecret() {
  return Array.from({ length: 4 }, () => Math.random().toString(36).slice(2)).join("");
}
