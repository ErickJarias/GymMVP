import { Hono } from "hono";
import { z } from "zod";
import { and, asc, desc, eq, gte, lte } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "@/db/schema";
import type { AppVariables, Env } from "../types";
import { requireAuth, requireRole } from "../lib/auth";
import { logAudit } from "../lib/audit";
import {
  computeLogicalMembership,
  getLatestClientMembership,
} from "../lib/membership";
import { generateUpcomingSessions } from "../lib/sessions";
import { getOrgSettings } from "../lib/orgSettings";
import { addDaysMs, formatBogotaDate } from "@/shared/time";
import { computeBmi } from "./evaluations";

const createReservationSchema = z.object({
  sessionId: z.number().int().positive("Sesión inválida"),
});

const updateProfileSchema = z.object({
  birthDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha de nacimiento inválida (YYYY-MM-DD)")
    .optional()
    .nullable()
    .or(z.literal("")),
  gender: z.enum(["M", "F", "other"]).optional().nullable().or(z.literal("")),
  fitnessGoal: z.string().trim().max(120).optional().nullable(),
  emergencyContact: z.string().trim().max(120).optional().nullable(),
});

export const portalRoutes = new Hono<{
  Bindings: Env;
  Variables: AppVariables;
}>();

portalRoutes.use("*", requireAuth, requireRole("client"));

async function getCancellationHours(
  db: ReturnType<typeof drizzle<typeof schema>>
): Promise<number> {
  const row = await db
    .select({ value: schema.appSettings.value })
    .from(schema.appSettings)
    .where(eq(schema.appSettings.key, "cancellation_hours_before"))
    .get();
  const parsed = row ? Number(row.value) : 2;
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 2;
}

portalRoutes.get("/summary", async (c) => {
  const user = c.get("user");
  if (!user.clientId) {
    return c.json({ error: "Perfil de cliente no encontrado" }, 404);
  }

  const db = drizzle(c.env.DB, { schema });
  const now = Date.now();

  const client = await db
    .select({
      id: schema.clients.id,
      clientCode: schema.clients.clientCode,
      fullName: schema.clients.fullName,
      status: schema.clients.status,
      enrolledAt: schema.clients.enrolledAt,
      previousDebtCop: schema.clients.previousDebtCop,
      debtNote: schema.clients.debtNote,
    })
    .from(schema.clients)
    .where(eq(schema.clients.id, user.clientId))
    .get();

  if (!client) {
    return c.json({ error: "Cliente no encontrado" }, 404);
  }

  const latestMembership = await getLatestClientMembership(db, client.id);
  const membership = computeLogicalMembership(
    client.status,
    latestMembership,
    now
  );
  const orgSettings = await getOrgSettings(db, user.organizationId);
  const cancellationHoursBefore = orgSettings.cancellationHoursBefore;
  const gymWhatsapp = orgSettings.gymWhatsapp;

  const upcomingReservations = await db
    .select({
      id: schema.reservations.id,
      sessionId: schema.reservations.sessionId,
      reservedAt: schema.reservations.reservedAt,
      className: schema.classSessions.className,
      sessionDate: schema.classSessions.sessionDate,
      startTime: schema.classSessions.startTime,
      endTime: schema.classSessions.endTime,
      startsAt: schema.classSessions.startsAt,
      endsAt: schema.classSessions.endsAt,
    })
    .from(schema.reservations)
    .innerJoin(
      schema.classSessions,
      eq(schema.reservations.sessionId, schema.classSessions.id)
    )
    .where(
      and(
        eq(schema.reservations.clientId, client.id),
        eq(schema.reservations.status, "confirmed"),
        gte(schema.classSessions.startsAt, now)
      )
    )
    .orderBy(asc(schema.classSessions.startsAt))
    .all();

  return c.json({
    client,
    membership,
    cancellationHoursBefore,
    gymWhatsapp,
    upcomingReservations,
  });
});

portalRoutes.get("/sessions", async (c) => {
  const user = c.get("user");
  if (!user.clientId) {
    return c.json({ error: "Perfil de cliente no encontrado" }, 404);
  }

  const db = drizzle(c.env.DB, { schema });
  const now = Date.now();

  await generateUpcomingSessions(db, 14, now, user.organizationId);

  const fromDate = formatBogotaDate(now);
  const toDate = formatBogotaDate(addDaysMs(now, 6));

  const sessions = await db
    .select()
    .from(schema.classSessions)
    .where(
      and(
        eq(schema.classSessions.organizationId, user.organizationId),
        eq(schema.classSessions.status, "scheduled"),
        gte(schema.classSessions.sessionDate, fromDate),
        lte(schema.classSessions.sessionDate, toDate),
        gte(schema.classSessions.startsAt, now)
      )
    )
    .orderBy(asc(schema.classSessions.startsAt))
    .all();

  const myReservations = await db
    .select({
      id: schema.reservations.id,
      sessionId: schema.reservations.sessionId,
    })
    .from(schema.reservations)
    .where(
      and(
        eq(schema.reservations.clientId, user.clientId),
        eq(schema.reservations.status, "confirmed")
      )
    )
    .all();

  const reservationBySession = new Map<number, number>();
  for (const r of myReservations) {
    reservationBySession.set(r.sessionId, r.id);
  }

  return c.json({
    fromDate,
    toDate,
    sessions: sessions.map((s) => ({
      ...s,
      availableSpots: Math.max(0, s.maxCapacity - s.bookedCount),
      isBookedByMe: reservationBySession.has(s.id),
      myReservationId: reservationBySession.get(s.id) ?? null,
    })),
  });
});

portalRoutes.post("/reservations", async (c) => {
  const user = c.get("user");
  if (!user.clientId) {
    return c.json({ error: "Perfil de cliente no encontrado" }, 404);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = createReservationSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message ?? "Datos inválidos" },
      400
    );
  }

  const db = drizzle(c.env.DB, { schema });
  const now = Date.now();

  // 1. Backend validation of logical membership status
  const client = await db
    .select({
      id: schema.clients.id,
      status: schema.clients.status,
      clientCode: schema.clients.clientCode,
    })
    .from(schema.clients)
    .where(eq(schema.clients.id, user.clientId))
    .get();

  if (!client) {
    return c.json({ error: "Cliente no encontrado" }, 404);
  }

  const latestMembership = await getLatestClientMembership(db, client.id);
  const membership = computeLogicalMembership(
    client.status,
    latestMembership,
    now
  );

  if (membership.logicalState !== "ACTIVA") {
    return c.json(
      {
        error:
          membership.logicalState === "INACTIVA"
            ? "Tu cuenta está inactiva. Contacta al administrador del gimnasio."
            : membership.logicalState === "PENDIENTE"
              ? "Aún no tienes una mensualidad activa. Contacta al administrador del gimnasio para activar tu acceso."
              : "Tu mensualidad se encuentra vencida. Contacta al administrador del gimnasio para renovar tu acceso y volver a reservar clases.",
      },
      403
    );
  }

  // 2. Check session exists and is in the future
  const sessionId = parsed.data.sessionId;
  const session = await db
    .select()
    .from(schema.classSessions)
    .where(eq(schema.classSessions.id, sessionId))
    .get();

  if (!session || session.status !== "scheduled") {
    return c.json({ error: "La clase seleccionada no está disponible" }, 404);
  }

  if (session.startsAt <= now) {
    return c.json(
      { error: "No es posible reservar clases que ya iniciaron o pasaron" },
      400
    );
  }

  // 3. Check duplicate active reservation
  const existing = await db
    .select({ id: schema.reservations.id })
    .from(schema.reservations)
    .where(
      and(
        eq(schema.reservations.sessionId, sessionId),
        eq(schema.reservations.clientId, client.id),
        eq(schema.reservations.status, "confirmed")
      )
    )
    .get();

  if (existing) {
    return c.json(
      { error: "Ya tienes una reserva confirmada para esta sesión" },
      409
    );
  }

  // 4. Atomic capacity reservation: increment booked_count only if booked_count < max_capacity
  const updateRes = await c.env.DB.prepare(
    `UPDATE class_sessions
     SET booked_count = booked_count + 1
     WHERE id = ? AND status = 'scheduled' AND starts_at > ? AND booked_count < max_capacity`
  )
    .bind(sessionId, now)
    .run();

  if ((updateRes.meta?.changes ?? 0) === 0) {
    return c.json(
      { error: "No quedan cupos disponibles para esta clase" },
      409
    );
  }

  // 5. Insert reservation; if unique index catches a race duplicate, compensate booked_count
  let insertedReservation;
  try {
    insertedReservation = await db
      .insert(schema.reservations)
      .values({
        organizationId: user.organizationId,
        sessionId,
        clientId: client.id,
        status: "confirmed",
        reservedAt: now,
      })
      .returning()
      .get();
  } catch {
    await c.env.DB.prepare(
      `UPDATE class_sessions SET booked_count = max(0, booked_count - 1) WHERE id = ?`
    )
      .bind(sessionId)
      .run();
    return c.json(
      { error: "Ya tienes una reserva confirmada para esta sesión" },
      409
    );
  }

  await logAudit(db, {
    organizationId: user.organizationId,
    actorUserId: user.id,
    action: "RESERVATION_CREATED",
    entityType: "reservation",
    entityId: insertedReservation.id,
    details: {
      sessionId,
      clientId: client.id,
      clientCode: client.clientCode,
    },
  });

  return c.json({ reservation: insertedReservation }, 201);
});

portalRoutes.post("/reservations/:id/cancel", async (c) => {
  const user = c.get("user");
  if (!user.clientId) {
    return c.json({ error: "Perfil de cliente no encontrado" }, 404);
  }

  const reservationId = Number(c.req.param("id"));
  if (!Number.isInteger(reservationId) || reservationId <= 0) {
    return c.json({ error: "ID de reserva inválido" }, 400);
  }

  const db = drizzle(c.env.DB, { schema });
  const reservation = await db
    .select()
    .from(schema.reservations)
    .where(
      and(
        eq(schema.reservations.id, reservationId),
        eq(schema.reservations.clientId, user.clientId)
      )
    )
    .get();

  if (!reservation) {
    return c.json({ error: "Reserva no encontrada" }, 404);
  }

  if (reservation.status !== "confirmed") {
    return c.json({ error: "Esta reserva ya fue cancelada" }, 409);
  }

  const session = await db
    .select()
    .from(schema.classSessions)
    .where(eq(schema.classSessions.id, reservation.sessionId))
    .get();

  if (!session) {
    return c.json({ error: "Sesión no encontrada" }, 404);
  }

  const now = Date.now();
  const orgSettings = await getOrgSettings(db, user.organizationId);
  const cancellationHours = orgSettings.cancellationHoursBefore;
  const minNoticeMs = cancellationHours * 60 * 60 * 1000;

  if (session.startsAt - now < minNoticeMs) {
    return c.json(
      {
        error: `Solo puedes cancelar hasta ${cancellationHours} hora(s) antes del inicio de la clase`,
      },
      400
    );
  }

  const cancelResult = await c.env.DB.prepare(
    `UPDATE reservations
     SET status = 'cancelled', cancelled_at = ?, cancelled_by_user_id = ?, cancellation_reason = 'Cancelada por el cliente'
     WHERE id = ? AND client_id = ? AND status = 'confirmed'`
  )
    .bind(now, user.id, reservationId, user.clientId)
    .run();

  // Solo liberar el cupo si ESTA petición hizo la cancelación (evita doble liberación)
  if ((cancelResult.meta?.changes ?? 0) === 0) {
    return c.json({ error: "Esta reserva ya fue cancelada" }, 409);
  }

  await c.env.DB.prepare(
    `UPDATE class_sessions SET booked_count = max(0, booked_count - 1) WHERE id = ?`
  )
    .bind(reservation.sessionId)
    .run();

  await logAudit(db, {
    organizationId: user.organizationId,
    actorUserId: user.id,
    action: "RESERVATION_CANCELLED_BY_CLIENT",
    entityType: "reservation",
    entityId: reservationId,
    details: { sessionId: reservation.sessionId },
  });

  return c.json({ ok: true });
});

portalRoutes.get("/progress", async (c) => {
  const user = c.get("user");
  if (!user.clientId) {
    return c.json({ error: "Perfil de cliente no encontrado" }, 404);
  }

  const db = drizzle(c.env.DB, { schema });
  const client = await db
    .select({
      id: schema.clients.id,
      clientCode: schema.clients.clientCode,
      fullName: schema.clients.fullName,
      birthDate: schema.clients.birthDate,
      gender: schema.clients.gender,
      fitnessGoal: schema.clients.fitnessGoal,
      emergencyContact: schema.clients.emergencyContact,
    })
    .from(schema.clients)
    .where(
      and(
        eq(schema.clients.id, user.clientId),
        eq(schema.clients.organizationId, user.organizationId)
      )
    )
    .get();

  if (!client) {
    return c.json({ error: "Cliente no encontrado" }, 404);
  }

  const rows = await db
    .select({
      id: schema.physicalEvaluations.id,
      evaluatedAt: schema.physicalEvaluations.evaluatedAt,
      weightKg: schema.physicalEvaluations.weightKg,
      heightCm: schema.physicalEvaluations.heightCm,
      chestCm: schema.physicalEvaluations.chestCm,
      waistCm: schema.physicalEvaluations.waistCm,
      hipCm: schema.physicalEvaluations.hipCm,
      armCm: schema.physicalEvaluations.armCm,
      thighCm: schema.physicalEvaluations.thighCm,
      bodyFatPct: schema.physicalEvaluations.bodyFatPct,
      notes: schema.physicalEvaluations.notes,
      createdAt: schema.physicalEvaluations.createdAt,
      evaluatorName: schema.users.fullName,
    })
    .from(schema.physicalEvaluations)
    .leftJoin(
      schema.users,
      eq(schema.physicalEvaluations.evaluatorUserId, schema.users.id)
    )
    .where(
      and(
        eq(schema.physicalEvaluations.clientId, client.id),
        eq(schema.physicalEvaluations.organizationId, user.organizationId)
      )
    )
    .orderBy(
      desc(schema.physicalEvaluations.evaluatedAt),
      desc(schema.physicalEvaluations.id)
    )
    .all();

  const evaluations = rows.map((row) => ({
    ...row,
    bmi: computeBmi(row.weightKg, row.heightCm),
  }));

  return c.json({ profile: client, evaluations });
});

portalRoutes.put("/profile", async (c) => {
  const user = c.get("user");
  if (!user.clientId) {
    return c.json({ error: "Perfil de cliente no encontrado" }, 404);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = updateProfileSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message ?? "Datos inválidos" },
      400
    );
  }

  const data = parsed.data;
  const db = drizzle(c.env.DB, { schema });
  const now = Date.now();

  const updated = await db
    .update(schema.clients)
    .set({
      birthDate: data.birthDate || null,
      gender: data.gender || null,
      fitnessGoal: data.fitnessGoal || null,
      emergencyContact: data.emergencyContact || null,
      updatedAt: now,
    })
    .where(
      and(
        eq(schema.clients.id, user.clientId),
        eq(schema.clients.organizationId, user.organizationId)
      )
    )
    .returning({
      id: schema.clients.id,
      clientCode: schema.clients.clientCode,
      fullName: schema.clients.fullName,
      birthDate: schema.clients.birthDate,
      gender: schema.clients.gender,
      fitnessGoal: schema.clients.fitnessGoal,
      emergencyContact: schema.clients.emergencyContact,
    })
    .get();

  if (!updated) {
    return c.json({ error: "Cliente no encontrado" }, 404);
  }

  await logAudit(db, {
    organizationId: user.organizationId,
    actorUserId: user.id,
    action: "CLIENT_PROFILE_UPDATED_BY_CLIENT",
    entityType: "client",
    entityId: user.clientId,
    details: { fitnessGoal: updated.fitnessGoal },
  });

  return c.json({ profile: updated });
});
