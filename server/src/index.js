import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import cors from "cors";
import mongoose from "mongoose";
import { Server } from "socket.io";
import { config } from "./config.js";
import { createRouter } from "./routes.js";
import { startWorker } from "./worker.js";
import { reconcile } from "./reconcile.js";

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: config.clientOrigin, methods: ["GET", "POST", "PATCH", "DELETE"] } });
app.use(cors({ origin: config.clientOrigin }));
app.use(express.json({ limit: config.maxBytes, strict: true }));
app.get("/health", (_req, res) => res.status(mongoose.connection.readyState === 1 ? 200 : 503).json({
  status: mongoose.connection.readyState === 1 ? "ok" : "degraded",
  database: mongoose.connection.readyState === 1 ? "connected" : "disconnected",
  uptimeSeconds: Math.floor(process.uptime()), timestamp: new Date().toISOString()
}));
app.use("/api", createRouter(io));
app.use((err, _req, res, _next) => {
  if (err?.type === "entity.too.large") return res.status(413).json({ error: "Payload exceeds configured size limit." });
  if (err instanceof SyntaxError && "body" in err) return res.status(400).json({ error: "Malformed JSON." });
  console.error(err);
  res.status(500).json({ error: "Internal server error." });
});

const clientDist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../client/dist");
app.use(express.static(clientDist));
app.get("*", (_req, res, next) => {
  if (_req.path.startsWith("/api") || _req.path === "/health") return next();
  res.sendFile(path.join(clientDist, "index.html"), err => { if (err) next(); });
});

await mongoose.connect(config.mongoUri);
console.log("LedgerPulse connected to MongoDB");
startWorker(io);
setInterval(() => reconcile(io).catch(err => console.error("Reconciliation failed", err)), config.reconcileMs);
server.listen(config.port, () => console.log(`LedgerPulse API listening on :${config.port}`));

process.on("SIGTERM", async () => {
  await mongoose.disconnect();
  server.close(() => process.exit(0));
});
