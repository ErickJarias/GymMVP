import { Hono } from "hono";
import { and, asc, desc, eq, gte, inArray, isNull, lte, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "@/db/schema";
import type { AppVariables, Env } from "../types";
import { requireAuth, requireRole } from "../lib/auth";
import { computeLogicalMembership } from "../lib/membership";
import {
  bogotaDateTimeToEpochMs,
  DAY_MS,
  formatBogotaDate,
  getBogotaMonthRange,
} from "@/shared/time";

export const adminDashboardRoutes = new Hono<{
  Bindings: Env;
  Variables: AppVariables;
}>();

adminDashboardRoutes.use("*", requireAuth, requireRole("admin"));

adminDashboardRoutes.get("/", async (c) => {
  const adminUser = c.get("user");
  const orgId = adminUser.organizationId;
  const db = drizzle(c.env.DB, { schema });
  const now = Date.now();
  const todayStr = formatBogotaDate(now);
  const todayStartMs = bogotaDateTimeToEpochMs(todayStr, "00:00");
  const todayEndMs = todayStartMs + DAY_MS - 1;
  const { startMs, endMs } = getBogotaMonthRange(now);
  const prevMonthRange = getBogotaMonthRange(startMs - DAY_MS);

  const allClients = await db
    .select({
      id: schema.clients.id,
      clientCode: schema.clients.clientCode,
      fullName: schema.clients.fullName,
      phone: schema.clients.phone,
      status: schema.clients.status,
      previousDebtCop: schema.clients.previousDebtCop,
    })
    .from(schema.clients)
    .where(
      and(
        eq(schema.clients.organizationId, orgId),
        isNull(schema.clients.archivedAt)
      )
    )
    .all();

  const allMemberships = await db
    .select({
      clientId: schema.memberships.clientId,
      startsAt: schema.memberships.startsAt,
      expiresAt: schema.memberships.expiresAt,
    })
    .from(schema.memberships)
    .where(eq(schema.memberships.organizationId, orgId))
    .orderBy(desc(schema.memberships.expiresAt))
    .all();

  const latestByClient = new Map<
    number,
    { startsAt: number; expiresAt: number }
  >();
  for (const m of allMemberships) {
    if (!latestByClient.has(m.clientId)) {
      latestByClient.set(m.clientId, {
        startsAt: m.startsAt,
        expiresAt: m.expiresAt,
      });
    }
  }

  let activeMemberships = 0;
  let expiredMemberships = 0;
  let pendingClients = 0;
  let inactiveClients = 0;
  let debtorsCount = 0;
  let totalDebtCop = 0;
  const fiveDaysMs = 5 * DAY_MS;
  const expiringSoon: {
    id: number;
    clientCode: string;
    fullName: string;
    phone: string;
    expiresAt: number;
    daysLeft: number;
  }[] = [];

  for (const client of allClients) {
    if (client.previousDebtCop > 0) {
      debtorsCount++;
      totalDebtCop += client.previousDebtCop;
    }
    const summary = computeLogicalMembership(
      client.status,
      latestByClient.get(client.id),
      now
    );
    if (summary.logicalState === "ACTIVA") {
      activeMemberships++;
      if (summary.expiresAt && summary.expiresAt - now <= fiveDaysMs) {
        expiringSoon.push({
          id: client.id,
          clientCode: client.clientCode,
          fullName: client.fullName,
          phone: client.phone,
          expiresAt: summary.expiresAt,
          daysLeft: Math.max(0, Math.ceil((summary.expiresAt - now) / DAY_MS)),
        });
      }
    } else if (summary.logicalState === "VENCIDA") {
      expiredMemberships++;
    } else if (summary.logicalState === "PENDIENTE") {
      pendingClients++;
    } else {
      inactiveClients++;
    }
  }

  expiringSoon.sort((a, b) => a.expiresAt - b.expiresAt);

  const monthPayments = await db
    .select({
      count: sql<number>`count(*)`,
      totalCop: sql<number>`coalesce(sum(${schema.payments.amountCop}), 0)`,
    })
    .from(schema.payments)
    .where(
      and(
        eq(schema.payments.organizationId, orgId),
        gte(schema.payments.paidAt, startMs),
        lte(schema.payments.paidAt, endMs)
      )
    )
    .get();

  const todayPayments = await db
    .select({
      count: sql<number>`count(*)`,
      totalCop: sql<number>`coalesce(sum(${schema.payments.amountCop}), 0)`,
    })
    .from(schema.payments)
    .where(
      and(
        eq(schema.payments.organizationId, orgId),
        gte(schema.payments.paidAt, todayStartMs),
        lte(schema.payments.paidAt, todayEndMs)
      )
    )
    .get();

  const prevMonthPayments = await db
    .select({
      count: sql<number>`count(*)`,
      totalCop: sql<number>`coalesce(sum(${schema.payments.amountCop}), 0)`,
    })
    .from(schema.payments)
    .where(
      and(
        eq(schema.payments.organizationId, orgId),
        gte(schema.payments.paidAt, prevMonthRange.startMs),
        lte(schema.payments.paidAt, prevMonthRange.endMs)
      )
    )
    .get();

  const revenueByMethod = await db
    .select({
      method: schema.payments.paymentMethod,
      count: sql<number>`count(*)`,
      totalCop: sql<number>`coalesce(sum(${schema.payments.amountCop}), 0)`,
    })
    .from(schema.payments)
    .where(
      and(
        eq(schema.payments.organizationId, orgId),
        gte(schema.payments.paidAt, startMs),
        lte(schema.payments.paidAt, endMs)
      )
    )
    .groupBy(schema.payments.paymentMethod)
    .all();

  const todayOccupancy = await db
    .select({
      totalCapacity: sql<number>`coalesce(sum(${schema.classSessions.maxCapacity}), 0)`,
      totalBooked: sql<number>`coalesce(sum(${schema.classSessions.bookedCount}), 0)`,
    })
    .from(schema.classSessions)
    .where(
      and(
        eq(schema.classSessions.organizationId, orgId),
        eq(schema.classSessions.sessionDate, todayStr),
        eq(schema.classSessions.status, "scheduled")
      )
    )
    .get();

  const todayReservations = await db
    .select({
      count: sql<number>`count(*)`,
    })
    .from(schema.reservations)
    .innerJoin(
      schema.classSessions,
      eq(schema.reservations.sessionId, schema.classSessions.id)
    )
    .where(
      and(
        eq(schema.classSessions.sessionDate, todayStr),
        eq(schema.reservations.status, "confirmed")
      )
    )
    .get();

  const todaySessionRows = await db
    .select({
      id: schema.classSessions.id,
      className: schema.classSessions.className,
      sessionDate: schema.classSessions.sessionDate,
      startTime: schema.classSessions.startTime,
      endTime: schema.classSessions.endTime,
      maxCapacity: schema.classSessions.maxCapacity,
      bookedCount: schema.classSessions.bookedCount,
    })
    .from(schema.classSessions)
    .where(
      and(
        eq(schema.classSessions.organizationId, orgId),
        eq(schema.classSessions.sessionDate, todayStr),
        eq(schema.classSessions.status, "scheduled")
      )
    )
    .orderBy(asc(schema.classSessions.startTime))
    .all();

  const todaySessionIds = todaySessionRows.map((s) => s.id);
  const todayReservationRows =
    todaySessionIds.length > 0
      ? await db
          .select({
            id: schema.reservations.id,
            sessionId: schema.reservations.sessionId,
            clientId: schema.reservations.clientId,
            attended: schema.reservations.attended,
            clientCode: schema.clients.clientCode,
            clientName: schema.clients.fullName,
          })
          .from(schema.reservations)
          .innerJoin(
            schema.clients,
            eq(schema.reservations.clientId, schema.clients.id)
          )
          .where(
            and(
              inArray(schema.reservations.sessionId, todaySessionIds),
              eq(schema.reservations.status, "confirmed")
            )
          )
          .orderBy(asc(schema.clients.fullName))
          .all()
      : [];

  const reservationsBySession = new Map<
    number,
    {
      id: number;
      clientId: number;
      clientCode: string;
      clientName: string;
      attended: boolean;
    }[]
  >();
  for (const r of todayReservationRows) {
    const list = reservationsBySession.get(r.sessionId) ?? [];
    list.push({
      id: r.id,
      clientId: r.clientId,
      clientCode: r.clientCode,
      clientName: r.clientName,
      attended: Boolean(r.attended),
    });
    reservationsBySession.set(r.sessionId, list);
  }

  const todaySessions = todaySessionRows.map((s) => ({
    ...s,
    reservations: reservationsBySession.get(s.id) ?? [],
  }));

  const upcomingSessions = await db
    .select({
      id: schema.classSessions.id,
      className: schema.classSessions.className,
      sessionDate: schema.classSessions.sessionDate,
      startTime: schema.classSessions.startTime,
      endTime: schema.classSessions.endTime,
      maxCapacity: schema.classSessions.maxCapacity,
      bookedCount: schema.classSessions.bookedCount,
    })
    .from(schema.classSessions)
    .where(
      and(
        eq(schema.classSessions.organizationId, orgId),
        eq(schema.classSessions.status, "scheduled"),
        gte(schema.classSessions.startsAt, now)
      )
    )
    .orderBy(asc(schema.classSessions.startsAt))
    .limit(5)
    .all();

  return c.json({
    metrics: {
      totalClients: allClients.length,
      activeMemberships,
      expiredMemberships,
      pendingClients,
      inactiveClients,
      monthlyPaymentsCount: Number(monthPayments?.count ?? 0),
      monthlyRevenueCop: Number(monthPayments?.totalCop ?? 0),
      todayPaymentsCount: Number(todayPayments?.count ?? 0),
      todayRevenueCop: Number(todayPayments?.totalCop ?? 0),
      previousMonthPaymentsCount: Number(prevMonthPayments?.count ?? 0),
      previousMonthRevenueCop: Number(prevMonthPayments?.totalCop ?? 0),
      todayReservationsCount: Number(todayReservations?.count ?? 0),
      todayTotalCapacity: Number(todayOccupancy?.totalCapacity ?? 0),
      todayTotalBooked: Number(todayOccupancy?.totalBooked ?? 0),
      debtorsCount,
      totalDebtCop,
    },
    revenueByMethod: revenueByMethod.map((r) => ({
      method: r.method,
      count: Number(r.count),
      totalCop: Number(r.totalCop),
    })),
    todaySessions,
    upcomingSessions,
    expiringSoon,
  });
});
