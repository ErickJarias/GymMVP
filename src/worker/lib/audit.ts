import type { DrizzleD1Database } from "drizzle-orm/d1";
import * as schema from "@/db/schema";

export async function logAudit(
  db: DrizzleD1Database<typeof schema>,
  params: {
    organizationId?: number;
    actorUserId: number | null;
    action: string;
    entityType: string;
    entityId: string | number;
    details?: Record<string, unknown>;
  }
): Promise<void> {
  await db.insert(schema.auditLogs).values({
    organizationId: params.organizationId ?? 1,
    actorUserId: params.actorUserId,
    action: params.action,
    entityType: params.entityType,
    entityId: String(params.entityId),
    details: params.details ? JSON.stringify(params.details) : null,
    createdAt: Date.now(),
  });
}
