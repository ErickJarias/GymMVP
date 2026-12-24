import { Hono } from "hono";
import { z } from "zod";
import { and, desc, eq, gte, isNull, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "@/db/schema";
import type { AppVariables, Env } from "../types";
import { requireAuth, requireRole } from "../lib/auth";
import { logAudit } from "../lib/audit";
import { computeLogicalMembership } from "../lib/membership";
import {
  addDaysMs,
  bogotaDateTimeToEpochMs,
  DAY_MS,
  formatBogotaDate,
  MEMBERSHIP_DAYS,
} from "@/shared/time";

const createPaymentSchema = z.object({
  clientId: z.number().int().positive("Cliente inválido"),
  amountCop: z
    .number()
    .int("El valor debe ser un número entero en pesos")
    .positive("El valor pagado debe ser mayor a 0"),
  paymentMethod: z.enum([
    "efectivo",
    "nequi",
    "daviplata",
    "transferencia",
    "otros",
  ]),
  startDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha de inicio inválida (YYYY-MM-DD)")
    .optional(),
  durationDays: z
    .number()
    .int()
    .min(1, "Mínimo 1 día")
    .max(365, "Máximo 365 días")
    .default(MEMBERSHIP_DAYS),
  debtAddedCop: z.number().int().min(0).default(0),
  debtNote: z.string().trim().max(300).optional(),
  idempotencyKey: z
    .string()
    .trim()
    .min(8, "Llave de idempotencia requerida"),
  notes: z.string().trim().max(300).optional(),
});

const settleDebtSchema = z.object({
  clientId: z.number().int().positive("Cliente inválido"),
  amountCop: z
    .number()
    .int("El valor debe ser un número entero en pesos")
    .positive("El abono debe ser mayor a 0"),
  paymentMethod: z.enum([
    "efectivo",
    "nequi",
    "daviplata",
    "transferencia",
    "otros",
  ]),
  idempotencyKey: z
    .string()
    .trim()
    .min(8, "Llave de idempotencia requerida"),
  notes: z.string().trim().max(300).optional(),
});

export const adminPaymentsRoutes = new Hono<{
  Bindings: Env;
  Variables: AppVariables;
}>();

adminPaymentsRoutes.use("*", requireAuth, requireRole("admin"));

/**
 * List confirmed payment history (paginated, scoped by organizationId).
 */
adminPaymentsRoutes.get("/", async (c) => {
  const adminUser = c.get("user");
  const orgId = adminUser.organizationId;
  const clientIdParam = c.req.query("clientId");
  const page = Math.max(1, parseInt(c.req.query("page") ?? "1", 10) || 1);
  const limit = Math.min(
    100,
    Math.max(1, parseInt(c.req.query("limit") ?? "25", 10) || 25)
  );
  const offset = (page - 1) * limit;
  const db = drizzle(c.env.DB, { schema });

  const whereClause = clientIdParam
    ? and(
        eq(schema.payments.organizationId, orgId),
        eq(schema.payments.clientId, Number(clientIdParam))
      )
    : eq(schema.payments.organizationId, orgId);

  const countRow = await db
    .select({ total: sql<number>`count(*)` })
    .from(schema.payments)
    .where(whereClause)
    .get();
  const total = Number(countRow?.total ?? 0);

  const rows = await db
    .select({
      id: schema.payments.id,
      clientId: schema.payments.clientId,
      clientCode: schema.clients.clientCode,
      clientName: schema.clients.fullName,
      clientDocument: schema.clients.documentNumber,
      amountCop: schema.payments.amountCop,
      paymentMethod: schema.payments.paymentMethod,
      paidAt: schema.payments.paidAt,
      periodStart: schema.payments.periodStart,
      periodEnd: schema.payments.periodEnd,
      confirmedByUserId: schema.payments.confirmedByUserId,
      confirmedByName: schema.users.fullName,
      notes: schema.payments.notes,
    })
    .from(schema.payments)
    .innerJoin(schema.clients, eq(schema.payments.clientId, schema.clients.id))
    .innerJoin(
      schema.users,
      eq(schema.payments.confirmedByUserId, schema.users.id)
    )
    .where(whereClause)
    .orderBy(desc(schema.payments.paidAt), desc(schema.payments.id))
    .limit(limit)
    .offset(offset)
    .all();

  return c.json({
    payments: rows,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  });
});

/**
 * List non-archived clients with expired memberships or historical debt.
 */
adminPaymentsRoutes.get("/overdue", async (c) => {
  const adminUser = c.get("user");
  const orgId = adminUser.organizationId;
  const db = drizzle(c.env.DB, { schema });
  const now = Date.now();

  const allClients = await db
    .select()
    .from(schema.clients)
    .where(
      and(
        eq(schema.clients.organizationId, orgId),
        isNull(schema.clients.archivedAt)
      )
    )
    .orderBy(desc(schema.clients.id))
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

  const overdue = allClients
    .map((client) => ({
      ...client,
      membership: computeLogicalMembership(
        client.status,
        latestByClient.get(client.id),
        now
      ),
    }))
    .filter(
      (c) =>
        c.membership.logicalState === "VENCIDA" ||
        c.membership.logicalState === "PENDIENTE" ||
        c.previousDebtCop > 0
    );

  return c.json({ overdue });
});

/**
 * Grouped reminder queue (excludes inactive clients):
 * - expiringSoon: active memberships expiring within 5 days
 * - expired: active accounts with expired membership
 * Tracks whether a WhatsApp reminder was already marked sent today (America/Bogota).
 */
adminPaymentsRoutes.get("/reminders", async (c) => {
  const adminUser = c.get("user");
  const orgId = adminUser.organizationId;
  const db = drizzle(c.env.DB, { schema });
  const now = Date.now();
  const todayStartMs = bogotaDateTimeToEpochMs(formatBogotaDate(now), "00:00");
  const fiveDaysMs = 5 * DAY_MS;

  const activeClients = await db
    .select()
    .from(schema.clients)
    .where(
      and(
        eq(schema.clients.organizationId, orgId),
        eq(schema.clients.status, "active"),
        isNull(schema.clients.archivedAt)
      )
    )
    .orderBy(desc(schema.clients.id))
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

  const todayReminders = await db
    .select({
      entityId: schema.auditLogs.entityId,
      createdAt: schema.auditLogs.createdAt,
    })
    .from(schema.auditLogs)
    .where(
      and(
        eq(schema.auditLogs.action, "WHATSAPP_REMINDER_SENT"),
        gte(schema.auditLogs.createdAt, todayStartMs)
      )
    )
    .orderBy(desc(schema.auditLogs.createdAt))
    .all();

  const remindedTodayMap = new Map<string, number>();
  for (const r of todayReminders) {
    if (!remindedTodayMap.has(r.entityId)) {
      remindedTodayMap.set(r.entityId, r.createdAt);
    }
  }

  type ReminderClient = {
    id: number;
    clientCode: string;
    fullName: string;
    phone: string;
    expiresAt: number | null;
    daysLeft: number;
    remindedToday: boolean;
    remindedAt: number | null;
  };

  const expiringSoon: ReminderClient[] = [];
  const expired: ReminderClient[] = [];

  for (const client of activeClients) {
    const m = computeLogicalMembership(
      client.status,
      latestByClient.get(client.id),
      now
    );
    const remindedAt = remindedTodayMap.get(String(client.id)) ?? null;
    const base = {
      id: client.id,
      clientCode: client.clientCode,
      fullName: client.fullName,
      phone: client.phone,
      expiresAt: m.expiresAt,
      remindedToday: remindedAt !== null,
      remindedAt,
    };

    if (m.logicalState === "ACTIVA" && m.expiresAt && m.expiresAt - now <= fiveDaysMs) {
      expiringSoon.push({
        ...base,
        daysLeft: Math.max(0, Math.ceil((m.expiresAt - now) / DAY_MS)),
      });
    } else if (m.logicalState === "VENCIDA") {
      expired.push({
        ...base,
        daysLeft: m.expiresAt
          ? Math.floor((m.expiresAt - now) / DAY_MS)
          : -999,
      });
    }
  }

  expiringSoon.sort((a, b) => (a.expiresAt ?? 0) - (b.expiresAt ?? 0));
  expired.sort((a, b) => (b.expiresAt ?? 0) - (a.expiresAt ?? 0));

  return c.json({ expiringSoon, expired });
});

adminPaymentsRoutes.post("/reminders/:clientId/mark-sent", async (c) => {
  const clientId = Number(c.req.param("clientId"));
  if (!Number.isInteger(clientId) || clientId <= 0) {
    return c.json({ error: "ID de cliente inválido" }, 400);
  }
  const db = drizzle(c.env.DB, { schema });
  const adminUser = c.get("user");
  await logAudit(db, {
    actorUserId: adminUser.id,
    action: "WHATSAPP_REMINDER_SENT",
    entityType: "client",
    entityId: clientId,
  });
  return c.json({ ok: true });
});

/**
 * Confirm a payment and activate/extend 30 days of membership.
 */
adminPaymentsRoutes.post("/", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = createPaymentSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message ?? "Datos inválidos" },
      400
    );
  }

  const data = parsed.data;
  const db = drizzle(c.env.DB, { schema });
  const adminUser = c.get("user");

  // 1. Idempotency check: prevent accidental double payment registration
  const existingPayment = await db
    .select({ id: schema.payments.id })
    .from(schema.payments)
    .where(eq(schema.payments.idempotencyKey, data.idempotencyKey))
    .get();

  if (existingPayment) {
    return c.json(
      { error: "Este pago ya fue registrado anteriormente (duplicado evitado)" },
      409
    );
  }

  // 2. Verify client exists
  const client = await db
    .select()
    .from(schema.clients)
    .where(eq(schema.clients.id, data.clientId))
    .get();

  if (!client) {
    return c.json({ error: "Cliente no encontrado" }, 404);
  }

  // 3. Calculate 30-day period:
  //    - If active membership exists (expiresAt >= now), extend 30 days from current expiresAt
  //    - Otherwise start 30 days from payment confirmation (now)
  const now = Date.now();
  const latestMembership = await db
    .select({
      id: schema.memberships.id,
      startsAt: schema.memberships.startsAt,
      expiresAt: schema.memberships.expiresAt,
    })
    .from(schema.memberships)
    .where(eq(schema.memberships.clientId, client.id))
    .orderBy(desc(schema.memberships.expiresAt))
    .limit(1)
    .get();

  const isCurrentlyValid = Boolean(
    latestMembership && latestMembership.expiresAt >= now
  );

  let periodStart: number;
  if (isCurrentlyValid && !data.startDate) {
    periodStart = latestMembership!.expiresAt;
  } else if (data.startDate && data.startDate !== formatBogotaDate(now)) {
    periodStart = bogotaDateTimeToEpochMs(data.startDate, "23:59");
  } else if (isCurrentlyValid) {
    periodStart = latestMembership!.expiresAt;
  } else {
    periodStart = now;
  }

  const periodEnd = addDaysMs(periodStart, data.durationDays);

  // 4. Insert payment (unique idempotency_key enforces atomicity at DB level too)
  let insertedPayment;
  try {
    insertedPayment = await db
      .insert(schema.payments)
      .values({
        organizationId: adminUser.organizationId,
        clientId: client.id,
        amountCop: data.amountCop,
        paymentMethod: data.paymentMethod,
        paidAt: now,
        periodStart,
        periodEnd,
        confirmedByUserId: adminUser.id,
        idempotencyKey: data.idempotencyKey,
        notes: data.notes || null,
        createdAt: now,
      })
      .returning()
      .get();
  } catch {
    return c.json(
      { error: "Este pago ya fue registrado anteriormente" },
      409
    );
  }

  // 5. Create membership period
  const insertedMembership = await db
    .insert(schema.memberships)
    .values({
      organizationId: adminUser.organizationId,
      clientId: client.id,
      startsAt: periodStart,
      expiresAt: periodEnd,
      status: "active",
      paymentId: insertedPayment.id,
      createdAt: now,
    })
    .returning()
    .get();

  // 6. If client left a pending balance on this payment, add it to previousDebtCop
  if (data.debtAddedCop > 0) {
    const newDebt = client.previousDebtCop + data.debtAddedCop;
    await db
      .update(schema.clients)
      .set({
        previousDebtCop: newDebt,
        debtNote: data.debtNote || client.debtNote || "Saldo pendiente de mensualidad",
        updatedAt: now,
      })
      .where(eq(schema.clients.id, client.id));
  }

  await logAudit(db, {
    actorUserId: adminUser.id,
    action: "PAYMENT_CONFIRMED",
    entityType: "payment",
    entityId: insertedPayment.id,
    details: {
      clientId: client.id,
      clientCode: client.clientCode,
      amountCop: data.amountCop,
      paymentMethod: data.paymentMethod,
      durationDays: data.durationDays,
      debtAddedCop: data.debtAddedCop,
      periodStart,
      periodEnd,
      extendedFromActive: isCurrentlyValid,
    },
  });

  return c.json(
    {
      payment: insertedPayment,
      membership: computeLogicalMembership(
        client.status,
        insertedMembership,
        now
      ),
    },
    201
  );
});

/**
 * Settle or partially pay an existing client debt without altering membership dates.
 */
adminPaymentsRoutes.post("/settle-debt", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = settleDebtSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message ?? "Datos inválidos" },
      400
    );
  }

  const data = parsed.data;
  const db = drizzle(c.env.DB, { schema });
  const adminUser = c.get("user");

  const existingPayment = await db
    .select({ id: schema.payments.id })
    .from(schema.payments)
    .where(eq(schema.payments.idempotencyKey, data.idempotencyKey))
    .get();
  if (existingPayment) {
    return c.json({ error: "Este abono ya fue registrado anteriormente" }, 409);
  }

  const client = await db
    .select()
    .from(schema.clients)
    .where(eq(schema.clients.id, data.clientId))
    .get();
  if (!client) {
    return c.json({ error: "Cliente no encontrado" }, 404);
  }

  const now = Date.now();
  const remainingDebt = Math.max(0, client.previousDebtCop - data.amountCop);
  const noteText = data.notes
    ? `Abono a deuda: ${data.notes}`
    : "Abono a deuda pendiente";

  const insertedPayment = await db
    .insert(schema.payments)
    .values({
      organizationId: adminUser.organizationId,
      clientId: client.id,
      amountCop: data.amountCop,
      paymentMethod: data.paymentMethod,
      paidAt: now,
      periodStart: now,
      periodEnd: now,
      confirmedByUserId: adminUser.id,
      idempotencyKey: data.idempotencyKey,
      notes: noteText,
      createdAt: now,
    })
    .returning()
    .get();

  await db
    .update(schema.clients)
    .set({
      previousDebtCop: remainingDebt,
      debtNote: remainingDebt === 0 ? null : client.debtNote,
      updatedAt: now,
    })
    .where(eq(schema.clients.id, client.id));

  await logAudit(db, {
    actorUserId: adminUser.id,
    action: "DEBT_SETTLED",
    entityType: "client",
    entityId: client.id,
    details: {
      paymentId: insertedPayment.id,
      paidCop: data.amountCop,
      remainingDebt,
    },
  });

  return c.json({ payment: insertedPayment, remainingDebt }, 201);
});
