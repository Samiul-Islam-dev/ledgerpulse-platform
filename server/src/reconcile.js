import { Event, Delivery } from "./models.js";
import { audit } from "./utils.js";

export async function reconcile(io) {
  const events = await Event.find({ status: { $in: ["accepted", "queued"] } }).limit(500);
  let drift = 0;
  for (const event of events) {
    const deliveries = await Delivery.find({ event: event._id });
    const enabledExpected = deliveries.length;
    const delivered = deliveries.filter(d => d.status === "delivered").length;
    const terminal = deliveries.length > 0 && deliveries.every(d => ["delivered", "dlq", "failed"].includes(d.status));
    if (enabledExpected === 0 || (terminal && delivered !== enabledExpected)) {
      drift++;
      await audit("reconciliation.drift_detected", "event", event._id, {
        expectedDeliveries: enabledExpected, delivered, statuses: deliveries.map(d => d.status)
      });
    }
  }
  if (drift) io.emit("ledgerpulse:update", { kind: "reconciliation", drift });
  return { checked: events.length, drift };
}
