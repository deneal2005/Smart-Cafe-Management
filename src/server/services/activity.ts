import { schema, type Tx } from "@/server/db";

type EventInput = {
  restaurantId: string;
  type: string;
  customerId?: string | null;
  visitorId?: string | null;
  branchId?: string | null;
  tableId?: string | null;
  source: "customer" | "staff" | "system" | "integration";
  reliability: "verified" | "self_reported" | "inferred";
  refType?: string;
  refId?: string;
  metadata?: Record<string, unknown>;
  occurredAt?: Date;
};

export async function recordEvent(tx: Tx, e: EventInput) {
  await tx.insert(schema.activityEvents).values({
    restaurantId: e.restaurantId,
    type: e.type,
    customerId: e.customerId ?? null,
    visitorId: e.visitorId ?? null,
    branchId: e.branchId ?? null,
    tableId: e.tableId ?? null,
    source: e.source,
    reliability: e.reliability,
    refType: e.refType,
    refId: e.refId,
    metadata: e.metadata ?? {},
    occurredAt: e.occurredAt ?? new Date(),
  });
}

export async function audit(
  tx: Tx,
  a: {
    restaurantId: string;
    actorUserId?: string | null;
    actorLabel?: string;
    action: string;
    targetType?: string;
    targetId?: string;
    metadata?: Record<string, unknown>;
    ip?: string | null;
  },
) {
  await tx.insert(schema.auditLogs).values({
    restaurantId: a.restaurantId,
    actorUserId: a.actorUserId ?? null,
    actorLabel: a.actorLabel,
    action: a.action,
    targetType: a.targetType,
    targetId: a.targetId,
    metadata: a.metadata ?? {},
    ip: a.ip ?? null,
  });
}
