import { desc, eq } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import * as schema from "@/db/schema";
import {
  addDaysMs,
  bogotaDateTimeToEpochMs,
  formatBogotaDate,
} from "@/shared/time";

/**
 * Calcula el periodo de vigencia al confirmar un pago:
 * - Si se indica una fecha de inicio distinta a hoy (cliente que ya pagó antes),
 *   el periodo arranca en esa fecha (hora Bogotá).
 * - Si la membresía sigue vigente, el nuevo periodo se suma desde el vencimiento actual.
 * - Si está vencida o nunca tuvo, arranca desde el momento de la confirmación.
 */
export function computeRenewalPeriod(params: {
  latestExpiresAt: number | null;
  nowMs: number;
  startDate?: string | null;
  durationDays: number;
}): { periodStart: number; periodEnd: number } {
  const { latestExpiresAt, nowMs, startDate, durationDays } = params;
  const isCurrentlyValid = latestExpiresAt !== null && latestExpiresAt >= nowMs;

  let periodStart: number;
  if (startDate && startDate !== formatBogotaDate(nowMs)) {
    periodStart = bogotaDateTimeToEpochMs(startDate, "23:59");
  } else if (isCurrentlyValid) {
    periodStart = latestExpiresAt;
  } else {
    periodStart = nowMs;
  }

  return { periodStart, periodEnd: addDaysMs(periodStart, durationDays) };
}

export type LogicalMembershipState =
  | "ACTIVA"
  | "VENCIDA"
  | "PENDIENTE"
  | "INACTIVA";

export interface MembershipSummary {
  logicalState: LogicalMembershipState;
  startsAt: number | null;
  expiresAt: number | null;
}

/**
 * Computes logical membership status dynamically without relying on a daily cron:
 * - INACTIVA: client account was deactivated by admin
 * - ACTIVA: client is active and latest membership expiresAt >= now
 * - PENDIENTE: client is active but has never had a membership yet
 * - VENCIDA: client is active and latest membership expired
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

  if (!latestMembership) {
    return {
      logicalState: "PENDIENTE",
      startsAt: null,
      expiresAt: null,
    };
  }

  if (latestMembership.expiresAt >= nowMs) {
    return {
      logicalState: "ACTIVA",
      startsAt: latestMembership.startsAt,
      expiresAt: latestMembership.expiresAt,
    };
  }

  return {
    logicalState: "VENCIDA",
    startsAt: latestMembership.startsAt,
    expiresAt: latestMembership.expiresAt,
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
