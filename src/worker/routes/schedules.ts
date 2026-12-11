import { Hono } from "hono";
import { z } from "zod";
import { and, asc, desc, eq, gte, lte, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "@/db/schema";
import type { AppVariables, Env } from "../types";
import { requireAuth, requireRole } from "../lib/auth";
import { logAudit } from "../lib/audit";
import { generateUpcomingSessions } from "../lib/sessions";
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
});

export const adminSchedulesRoutes = new Hono<{
  Bindings: Env;
  Variables: AppVariables;
}>();

adminSchedulesRoutes.use("*", requireAuth, requireRole("admin"));

adminSchedulesRoutes.get("/", async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const rows = await db
    .select()
    .from(schema.classSchedules)
    .orderBy(asc(schema.classSchedules.startTime), asc(schema.classSchedules.id))
    .all();

  const schedules = rows.map((r) => ({
    ...r,
    daysOfWeek: JSON.parse(r.daysOfWeek) as number[],
  }));

  return c.json({ schedules });
});

adminSchedulesRoutes.get("/settings", async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const rows = await db.select().from(schema.appSettings).all();
  const map = new Map(rows.map((r) => [r.key, r.value]));

  return c.json({
    cancellationHoursBefore: Number(map.get("cancellation_hours_before") ?? 2),
    gymWhatsapp: map.get("gym_whatsapp") ?? "3115412303",
  });
});

adminSchedulesRoutes.put("/settings", async (c) => {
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
  await db
    .insert(schema.appSettings)
    .values({
      key: "cancellation_hours_before",
      value: String(parsed.data.cancellationHoursBefore),
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: schema.appSettings.key,
      set: {
        value: String(parsed.data.cancellationHoursBefore),
        updatedAt: now,
      },
    });

  const cleanWhatsapp = (parsed.data.gymWhatsapp ?? "").replace(/[^\d+]/g, "");
  await db
    .insert(schema.appSettings)
    .values({
      key: "gym_whatsapp",
      value: cleanWhatsapp,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: schema.appSettings.key,
      set: {
        value: cleanWhatsapp,
        updatedAt: now,
      },
    });

  const adminUser = c.get("user");
  await logAudit(db, {
    actorUserId: adminUser.id,
    action: "SETTINGS_UPDATED",
    entityType: "app_settings",
    entityId: "gym_settings",
    details: {
      cancellationHoursBefore: parsed.data.cancellationHoursBefore,
      gymWhatsapp: cleanWhatsapp,
    },
  });

  return c.json({
    cancellationHoursBefore: parsed.data.cancellationHoursBefore,
    gymWhatsapp: cleanWhatsapp,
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

  const inserted = await db
    .insert(schema.classSchedules)
    .values({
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

  await generateUpcomingSessions(db, 14, now);

  const adminUser = c.get("user");
  await logAudit(db, {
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

  const db = drizzle(c.env.DB, { schema });
  const existing = await db
    .select()
    .from(schema.classSchedules)
    .where(eq(schema.classSchedules.id, scheduleId))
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
    await generateUpcomingSessions(db, 14, now);
  }

  const adminUser = c.get("user");
  await logAudit(db, {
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
  const db = drizzle(c.env.DB, { schema });
  const now = Date.now();
  await generateUpcomingSessions(db, 14, now);

  const fromDate = c.req.query("from") || formatBogotaDate(now);
  const toDate = c.req.query("to") || formatBogotaDate(addDaysMs(now, 13));

  const sessions = await db
    .select()
    .from(schema.classSessions)
    .where(
      and(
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

  await c.env.DB.batch([
    c.env.DB.prepare(
      `UPDATE reservations SET status = 'cancelled', cancelled_at = ?, cancelled_by_user_id = ?, cancellation_reason = 'Cancelada por administrador' WHERE id = ? AND status = 'confirmed'`
    ).bind(now, adminUser.id, reservationId),
    c.env.DB.prepare(
      `UPDATE class_sessions SET booked_count = max(0, booked_count - 1) WHERE id = ?`
    ).bind(reservation.sessionId),
  ]);

  await logAudit(db, {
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
