import { Hono } from "hono";
import { z } from "zod";
import { and, asc, desc, eq, gte, lte, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "@/db/schema";
import type { AppVariables, Env } from "../types";
import { requireAuth, requireRole } from "../lib/auth";
import { logAudit } from "../lib/audit";
import { generateUpcomingSessions } from "../lib/sessions";
import { getOrgSettings } from "../lib/orgSettings";
import { addDaysMs, formatBogotaDate } from "@/shared/time";

const timeRegex = /^([01]\d|2[0-3]):([0-5]\d)$/;

const scheduleSchema = z
  .object({
    name: z.string().trim().min(2, "El nombre de la clase es requerido"),
    daysOfWeek: z
      .array(z.number().int().min(0).max(6))
      .min(1, "Selecciona al menos un día de la semana"),
    startTime: z.string().regex(timeRegex, "Hora de inicio inválida (HH:mm)"),
    endTime: z.string().regex(timeRegex, "Hora de fin inválida (HH:mm)"),
    maxCapacity: z
      .number()
      .int()
      .min(1, "El cupo máximo debe ser al menos 1")
      .max(200, "El cupo máximo es 200"),
    isActive: z.boolean().default(true),
  })
  .refine((d) => d.endTime > d.startTime, {
    message: "La hora de finalización debe ser posterior a la hora de inicio",
    path: ["endTime"],
  });

const settingsSchema = z.object({
  cancellationHoursBefore: z
    .number()
    .int()
    .min(0, "Mínimo 0 horas")
    .max(48, "Máximo 48 horas"),
  gymWhatsapp: z
    .string()
    .trim()
    .max(20, "Número de WhatsApp demasiado largo")
    .optional(),
  defaultMonthlyPriceCop: z
    .number()
    .int()
    .min(0, "Valor inválido")
    .max(10_000_000, "Valor demasiado alto")
    .optional(),
});

export const adminSchedulesRoutes = new Hono<{
  Bindings: Env;
  Variables: AppVariables;
}>();

adminSchedulesRoutes.use("*", requireAuth, requireRole("admin"));

adminSchedulesRoutes.get("/", async (c) => {
  const adminUser = c.get("user");
  const db = drizzle(c.env.DB, { schema });
  const rows = await db
    .select()
    .from(schema.classSchedules)
    .where(eq(schema.classSchedules.organizationId, adminUser.organizationId))
    .orderBy(asc(schema.classSchedules.startTime), asc(schema.classSchedules.id))
    .all();

  const schedules = rows.map((r) => ({
    ...r,
    daysOfWeek: JSON.parse(r.daysOfWeek) as number[],
  }));

  return c.json({ schedules });
});

adminSchedulesRoutes.get("/settings", async (c) => {
  const adminUser = c.get("user");
  const db = drizzle(c.env.DB, { schema });
  const settings = await getOrgSettings(db, adminUser.organizationId);
  return c.json(settings);
});

adminSchedulesRoutes.put("/settings", async (c) => {
  const adminUser = c.get("user");
  const orgId = adminUser.organizationId;
  const body = await c.req.json().catch(() => null);
  const parsed = settingsSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message ?? "Valor inválido" },
      400
    );
  }

  const now = Date.now();
  const db = drizzle(c.env.DB, { schema });
  const cleanWhatsapp = (parsed.data.gymWhatsapp ?? "").replace(/[^\d+]/g, "");
  const priceCop = parsed.data.defaultMonthlyPriceCop ?? 80000;

  for (const pair of [
    { key: "cancellation_hours_before", value: String(parsed.data.cancellationHoursBefore) },
    { key: "gym_whatsapp", value: cleanWhatsapp },
    { key: "default_monthly_price_cop", value: String(priceCop) },
  ]) {
    await db
      .insert(schema.organizationSettings)
      .values({
        organizationId: orgId,
        key: pair.key,
        value: pair.value,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [
          schema.organizationSettings.organizationId,
          schema.organizationSettings.key,
        ],
        set: { value: pair.value, updatedAt: now },
      });
  }

  await logAudit(db, {
    organizationId: orgId,
    actorUserId: adminUser.id,
    action: "SETTINGS_UPDATED",
    entityType: "organization_settings",
    entityId: orgId,
    details: {
      cancellationHoursBefore: parsed.data.cancellationHoursBefore,
      gymWhatsapp: cleanWhatsapp,
      defaultMonthlyPriceCop: priceCop,
    },
  });

  return c.json({
    cancellationHoursBefore: parsed.data.cancellationHoursBefore,
    gymWhatsapp: cleanWhatsapp,
    defaultMonthlyPriceCop: priceCop,
  });
});

adminSchedulesRoutes.post("/", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = scheduleSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message ?? "Datos inválidos" },
      400
    );
  }

  const data = parsed.data;
  const uniqueDays = Array.from(new Set(data.daysOfWeek)).sort((a, b) => a - b);
  const now = Date.now();
  const db = drizzle(c.env.DB, { schema });

  const adminUser = c.get("user");
  const orgId = adminUser.organizationId;

  const inserted = await db
    .insert(schema.classSchedules)
    .values({
      organizationId: orgId,
      name: data.name,
      daysOfWeek: JSON.stringify(uniqueDays),
      startTime: data.startTime,
      endTime: data.endTime,
      maxCapacity: data.maxCapacity,
      isActive: data.isActive,
      createdAt: now,
      updatedAt: now,
    })
    .returning()
    .get();

  await generateUpcomingSessions(db, 14, now, orgId);

  await logAudit(db, {
    organizationId: orgId,
    actorUserId: adminUser.id,
    action: "SCHEDULE_CREATED",
    entityType: "class_schedule",
    entityId: inserted.id,
    details: {
      name: inserted.name,
      daysOfWeek: uniqueDays,
      startTime: inserted.startTime,
      endTime: inserted.endTime,
      maxCapacity: inserted.maxCapacity,
    },
  });

  return c.json(
    {
      schedule: {
        ...inserted,
        daysOfWeek: uniqueDays,
      },
    },
    201
  );
});

adminSchedulesRoutes.put("/:id", async (c) => {
  const scheduleId = Number(c.req.param("id"));
  if (!Number.isInteger(scheduleId) || scheduleId <= 0) {
    return c.json({ error: "ID de horario inválido" }, 400);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = scheduleSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message ?? "Datos inválidos" },
      400
    );
  }

  const adminUser = c.get("user");
  const db = drizzle(c.env.DB, { schema });
  const existing = await db
    .select()
    .from(schema.classSchedules)
    .where(
      and(
        eq(schema.classSchedules.id, scheduleId),
        eq(schema.classSchedules.organizationId, adminUser.organizationId)
      )
    )
    .get();

  if (!existing) {
    return c.json({ error: "Horario no encontrado" }, 404);
  }

  const data = parsed.data;
  const uniqueDays = Array.from(new Set(data.daysOfWeek)).sort((a, b) => a - b);
  const now = Date.now();

  const updated = await db
    .update(schema.classSchedules)
    .set({
      name: data.name,
      daysOfWeek: JSON.stringify(uniqueDays),
      startTime: data.startTime,
      endTime: data.endTime,
      maxCapacity: data.maxCapacity,
      isActive: data.isActive,
      updatedAt: now,
    })
    .where(eq(schema.classSchedules.id, scheduleId))
    .returning()
    .get();

  // Update future unstarted sessions' name & capacity (never lowering below bookedCount)
  await db
    .update(schema.classSessions)
    .set({
      className: data.name,
      maxCapacity: sql`max(${schema.classSessions.bookedCount}, ${data.maxCapacity})`,
    })
    .where(
      and(
        eq(schema.classSessions.scheduleId, scheduleId),
        gte(schema.classSessions.startsAt, now)
      )
    );

  if (data.isActive) {
    await generateUpcomingSessions(db, 14, now, adminUser.organizationId);
  }

  await logAudit(db, {
    organizationId: adminUser.organizationId,
    actorUserId: adminUser.id,
    action: "SCHEDULE_UPDATED",
    entityType: "class_schedule",
    entityId: scheduleId,
    details: { name: updated.name, isActive: updated.isActive },
  });

  return c.json({
    schedule: {
      ...updated,
      daysOfWeek: uniqueDays,
    },
  });
});

adminSchedulesRoutes.get("/sessions", async (c) => {
  const adminUser = c.get("user");
  const orgId = adminUser.organizationId;
  const db = drizzle(c.env.DB, { schema });
  const now = Date.now();
  await generateUpcomingSessions(db, 14, now, orgId);

  const fromDate = c.req.query("from") || formatBogotaDate(now);
  const toDate = c.req.query("to") || formatBogotaDate(addDaysMs(now, 13));

  const sessions = await db
    .select()
    .from(schema.classSessions)
    .where(
      and(
        eq(schema.classSessions.organizationId, orgId),
        gte(schema.classSessions.sessionDate, fromDate),
        lte(schema.classSessions.sessionDate, toDate)
      )
    )
    .orderBy(asc(schema.classSessions.startsAt))
    .all();

  return c.json({ sessions, fromDate, toDate });
});

adminSchedulesRoutes.get("/sessions/:sessionId/reservations", async (c) => {
  const sessionId = Number(c.req.param("sessionId"));
  if (!Number.isInteger(sessionId) || sessionId <= 0) {
    return c.json({ error: "ID de sesión inválido" }, 400);
  }

  const db = drizzle(c.env.DB, { schema });
  const session = await db
    .select()
    .from(schema.classSessions)
    .where(eq(schema.classSessions.id, sessionId))
    .get();

  if (!session) {
    return c.json({ error: "Sesión no encontrada" }, 404);
  }

  const rows = await db
    .select({
      id: schema.reservations.id,
      status: schema.reservations.status,
      attended: schema.reservations.attended,
      reservedAt: schema.reservations.reservedAt,
      cancelledAt: schema.reservations.cancelledAt,
      cancellationReason: schema.reservations.cancellationReason,
      clientId: schema.clients.id,
      clientCode: schema.clients.clientCode,
      clientName: schema.clients.fullName,
      clientDocument: schema.clients.documentNumber,
      clientPhone: schema.clients.phone,
    })
    .from(schema.reservations)
    .innerJoin(
      schema.clients,
      eq(schema.reservations.clientId, schema.clients.id)
    )
    .where(eq(schema.reservations.sessionId, sessionId))
    .orderBy(desc(schema.reservations.reservedAt))
    .all();

  return c.json({ session, reservations: rows });
});

adminSchedulesRoutes.post("/reservations/:reservationId/cancel", async (c) => {
  const reservationId = Number(c.req.param("reservationId"));
  if (!Number.isInteger(reservationId) || reservationId <= 0) {
    return c.json({ error: "ID de reserva inválido" }, 400);
  }

  const db = drizzle(c.env.DB, { schema });
  const reservation = await db
    .select()
    .from(schema.reservations)
    .where(eq(schema.reservations.id, reservationId))
    .get();

  if (!reservation) {
    return c.json({ error: "Reserva no encontrada" }, 404);
  }

  if (reservation.status === "cancelled") {
    return c.json({ error: "La reserva ya estaba cancelada" }, 409);
  }

  const now = Date.now();
  const adminUser = c.get("user");

  const cancelResult = await c.env.DB.prepare(
    `UPDATE reservations SET status = 'cancelled', cancelled_at = ?, cancelled_by_user_id = ?, cancellation_reason = 'Cancelada por administrador' WHERE id = ? AND status = 'confirmed'`
  )
    .bind(now, adminUser.id, reservationId)
    .run();

  // Solo liberar el cupo si ESTA petición hizo la cancelación (evita doble liberación)
  if ((cancelResult.meta?.changes ?? 0) === 0) {
    return c.json({ error: "La reserva ya estaba cancelada" }, 409);
  }

  await c.env.DB.prepare(
    `UPDATE class_sessions SET booked_count = max(0, booked_count - 1) WHERE id = ?`
  )
    .bind(reservation.sessionId)
    .run();

  await logAudit(db, {
    organizationId: adminUser.organizationId,
    actorUserId: adminUser.id,
    action: "RESERVATION_CANCELLED_BY_ADMIN",
    entityType: "reservation",
    entityId: reservationId,
    details: {
      sessionId: reservation.sessionId,
      clientId: reservation.clientId,
    },
  });

  return c.json({ ok: true });
});

adminSchedulesRoutes.post(
  "/reservations/:reservationId/attendance",
  async (c) => {
    const reservationId = Number(c.req.param("reservationId"));
    if (!Number.isInteger(reservationId) || reservationId <= 0) {
      return c.json({ error: "ID de reserva inválido" }, 400);
    }

    const db = drizzle(c.env.DB, { schema });
    const reservation = await db
      .select()
      .from(schema.reservations)
      .where(eq(schema.reservations.id, reservationId))
      .get();

    if (!reservation || reservation.status !== "confirmed") {
      return c.json({ error: "Reserva confirmada no encontrada" }, 404);
    }

    const nextAttended = !reservation.attended;
    await db
      .update(schema.reservations)
      .set({ attended: nextAttended })
      .where(eq(schema.reservations.id, reservationId));

    const adminUser = c.get("user");
    await logAudit(db, {
      organizationId: adminUser.organizationId,
      actorUserId: adminUser.id,
      action: "RESERVATION_ATTENDANCE_UPDATED",
      entityType: "reservation",
      entityId: reservationId,
      details: { attended: nextAttended },
    });

    return c.json({ ok: true, attended: nextAttended });
  }
);

adminSchedulesRoutes.delete("/:id", async (c) => {
  const scheduleId = Number(c.req.param("id"));
  if (!Number.isInteger(scheduleId) || scheduleId <= 0) {
    return c.json({ error: "ID de horario inválido" }, 400);
  }

  const adminUser = c.get("user");
  const db = drizzle(c.env.DB, { schema });
  const existing = await db
    .select()
    .from(schema.classSchedules)
    .where(
      and(
        eq(schema.classSchedules.id, scheduleId),
        eq(schema.classSchedules.organizationId, adminUser.organizationId)
      )
    )
    .get();
  if (!existing) {
    return c.json({ error: "Horario no encontrado" }, 404);
  }

  await db
    .delete(schema.classSchedules)
    .where(eq(schema.classSchedules.id, scheduleId));

  await logAudit(db, {
    organizationId: adminUser.organizationId,
    actorUserId: adminUser.id,
    action: "SCHEDULE_DELETED",
    entityType: "class_schedule",
    entityId: scheduleId,
    details: { name: existing.name },
  });

  return c.json({ ok: true });
});
