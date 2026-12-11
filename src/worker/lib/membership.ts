import { desc, eq } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import * as schema from "@/db/schema";

export type LogicalMembershipState = "ACTIVA" | "VENCIDA" | "INACTIVA";

export interface MembershipSummary {
  logicalState: LogicalMembershipState;
  startsAt: number | null;
  expiresAt: number | null;
}

/**
 * Computes logical membership status dynamically without relying on a daily cron:
 * - INACTIVA: client account was deactivated by admin
 * - ACTIVA: client is active and latest membership expiresAt >= now
 * - VENCIDA: client is active but has no membership or latest membership expired
 */
export function computeLogicalMembership(
  clientStatus: "active" | "inactive",
  latestMembership: { startsAt: number; expiresAt: number } | null | undefined,
  nowMs = Date.now()
): MembershipSummary {
  if (clientStatus === "inactive") {
    return {
      logicalState: "INACTIVA",
      startsAt: latestMembership?.startsAt ?? null,
      expiresAt: latestMembership?.expiresAt ?? null,
    };
  }

  if (latestMembership && latestMembership.expiresAt >= nowMs) {
    return {
      logicalState: "ACTIVA",
      startsAt: latestMembership.startsAt,
      expiresAt: latestMembership.expiresAt,
    };
  }

  return {
    logicalState: "VENCIDA",
    startsAt: latestMembership?.startsAt ?? null,
    expiresAt: latestMembership?.expiresAt ?? null,
  };
}

export async function getLatestClientMembership(
  db: DrizzleD1Database<typeof schema>,
  clientId: number
) {
  return db
    .select({
      id: schema.memberships.id,
      startsAt: schema.memberships.startsAt,
      expiresAt: schema.memberships.expiresAt,
      status: schema.memberships.status,
    })
    .from(schema.memberships)
    .where(eq(schema.memberships.clientId, clientId))
    .orderBy(desc(schema.memberships.expiresAt))
    .limit(1)
    .get();
}
