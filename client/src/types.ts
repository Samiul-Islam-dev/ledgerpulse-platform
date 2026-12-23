export type Endpoint = { _id: string; name: string; url: string; enabled: boolean; subscribedEvents: string[] };
export type Delivery = { _id: string; status: string; attempts: number; lastStatusCode?: number; lastError?: string; endpoint?: Endpoint; createdAt: string };
export type EventRow = { _id: string; type: string; source: string; payload: unknown; status: string; createdAt: string; idempotencyKey: string; deliveries: Delivery[] };
export type AuditRow = { _id: string; action: string; entityType: string; entityId: string; detail: Record<string, unknown>; createdAt: string };
