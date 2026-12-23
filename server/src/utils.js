import crypto from "node:crypto";
import { AuditLog } from "./models.js";

export const hashPayload = (payload) =>
  crypto.createHash("sha256").update(stableStringify(payload)).digest("hex");

function stableStringify(value) {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${stableStringify(value[k])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}
export const signBody = (secret, timestamp, body) =>
  crypto.createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");
export async function audit(action, entityType, entityId, detail = {}) {
  return AuditLog.create({ action, entityType, entityId: String(entityId || ""), detail });
}
export const safeError = (err) => String(err?.message || err).slice(0, 500);
