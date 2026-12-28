import { Hono } from "hono";
import { z } from "zod";
import { and, desc, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "@/db/schema";
import type { AppVariables, Env } from "../types";
import { requireAuth, requireRole } from "../lib/auth";
import { logAudit } from "../lib/audit";
import { formatBogotaDate } from "@/shared/time";

const optionalPositive = (min: number, max: number, label: string) =>
  z.preprocess(
    (val) => (val === "" || val === undefined || val === null ? null : Number(val)),
    z
      .number({ invalid_type_error: `${label} debe ser un número válido` })
      .min(min, `${label} debe ser al menos ${min}`)
      .max(max, `${label} no puede superar ${max}`)
      .nullable()
  );

const createEvaluationSchema = z.object({
  evaluatedAt: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida (YYYY-MM-DD)")
    .optional(),
  weightKg: optionalPositive(20, 300, "Peso (kg)"),
  heightCm: optionalPositive(80, 250, "Estatura (cm)"),
  chestCm: optionalPositive(30, 250, "Pecho (cm)"),
  waistCm: optionalPositive(30, 250, "Cintura (cm)"),
  hipCm: optionalPositive(30, 250, "Cadera (cm)"),
  armCm: optionalPositive(10, 100, "Brazo (cm)"),
  thighCm: optionalPositive(20, 150, "Muslo (cm)"),
  bodyFatPct: optionalPositive(2, 70, "% Grasa corporal"),
  notes: z.string().trim().max(500).optional().nullable(),
});

const updateClientProfileSchema = z.object({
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

export function computeBmi(
  weightKg: number | null | undefined,
  heightCm: number | null | undefined
): number | null {
  if (!weightKg || !heightCm || heightCm <= 0) return null;
  const meters = heightCm / 100;
  return Math.round((weightKg / (meters * meters)) * 10) / 10;
}

export const adminEvaluationsRoutes = new Hono<{
  Bindings: Env;
  Variables: AppVariables;
}>();

adminEvaluationsRoutes.use("*", requireAuth, requireRole("admin"));

adminEvaluationsRoutes.get("/client/:clientId", async (c) => {
  const adminUser = c.get("user");
  const orgId = adminUser.organizationId;
  const clientId = Number(c.req.param("clientId"));

  if (!Number.isInteger(clientId) || clientId <= 0) {
    return c.json({ error: "ID de cliente inválido" }, 400);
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
        eq(schema.clients.id, clientId),
        eq(schema.clients.organizationId, orgId)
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
        eq(schema.physicalEvaluations.clientId, clientId),
        eq(schema.physicalEvaluations.organizationId, orgId)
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

  return c.json({ client, evaluations });
});

adminEvaluationsRoutes.post("/client/:clientId", async (c) => {
  const adminUser = c.get("user");
  const orgId = adminUser.organizationId;
  const clientId = Number(c.req.param("clientId"));

  if (!Number.isInteger(clientId) || clientId <= 0) {
    return c.json({ error: "ID de cliente inválido" }, 400);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = createEvaluationSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message ?? "Datos inválidos" },
      400
    );
  }

  const data = parsed.data;
  const hasMeasurement =
    data.weightKg !== null ||
    data.heightCm !== null ||
    data.chestCm !== null ||
    data.waistCm !== null ||
    data.hipCm !== null ||
    data.armCm !== null ||
    data.thighCm !== null ||
    data.bodyFatPct !== null;

  if (!hasMeasurement) {
    return c.json(
      { error: "Ingresa al menos una medida física (ej. peso, estatura o cintura)" },
      400
    );
  }

  const db = drizzle(c.env.DB, { schema });
  const client = await db
    .select({ id: schema.clients.id, fullName: schema.clients.fullName })
    .from(schema.clients)
    .where(
      and(
        eq(schema.clients.id, clientId),
        eq(schema.clients.organizationId, orgId)
      )
    )
    .get();

  if (!client) {
    return c.json({ error: "Cliente no encontrado" }, 404);
  }

  const now = Date.now();
  const evaluatedAt = data.evaluatedAt || formatBogotaDate(now);

  if (evaluatedAt > formatBogotaDate(now)) {
    return c.json(
      { error: "La fecha de la evaluación no puede ser posterior a hoy" },
      400
    );
  }

  const inserted = await db
    .insert(schema.physicalEvaluations)
    .values({
      organizationId: orgId,
      clientId,
      evaluatorUserId: adminUser.id,
      evaluatedAt,
      weightKg: data.weightKg,
      heightCm: data.heightCm,
      chestCm: data.chestCm,
      waistCm: data.waistCm,
      hipCm: data.hipCm,
      armCm: data.armCm,
      thighCm: data.thighCm,
      bodyFatPct: data.bodyFatPct,
      notes: data.notes || null,
      createdAt: now,
    })
    .returning()
    .get();

  await logAudit(db, {
    organizationId: orgId,
    actorUserId: adminUser.id,
    action: "EVALUATION_CREATED",
    entityType: "physical_evaluation",
    entityId: inserted.id,
    details: { clientId, evaluatedAt, weightKg: inserted.weightKg },
  });

  return c.json(
    {
      evaluation: {
        ...inserted,
        evaluatorName: adminUser.fullName,
        bmi: computeBmi(inserted.weightKg, inserted.heightCm),
      },
    },
    201
  );
});

adminEvaluationsRoutes.delete("/:id", async (c) => {
  const adminUser = c.get("user");
  const orgId = adminUser.organizationId;
  const evalId = Number(c.req.param("id"));

  if (!Number.isInteger(evalId) || evalId <= 0) {
    return c.json({ error: "ID de evaluación inválido" }, 400);
  }

  const db = drizzle(c.env.DB, { schema });
  const existing = await db
    .select({ id: schema.physicalEvaluations.id, clientId: schema.physicalEvaluations.clientId })
    .from(schema.physicalEvaluations)
    .where(
      and(
        eq(schema.physicalEvaluations.id, evalId),
        eq(schema.physicalEvaluations.organizationId, orgId)
      )
    )
    .get();

  if (!existing) {
    return c.json({ error: "Evaluación no encontrada" }, 404);
  }

  await db
    .delete(schema.physicalEvaluations)
    .where(eq(schema.physicalEvaluations.id, evalId));

  await logAudit(db, {
    organizationId: orgId,
    actorUserId: adminUser.id,
    action: "EVALUATION_DELETED",
    entityType: "physical_evaluation",
    entityId: evalId,
    details: { clientId: existing.clientId },
  });

  return c.json({ ok: true });
});

adminEvaluationsRoutes.put("/client/:clientId/profile", async (c) => {
  const adminUser = c.get("user");
  const orgId = adminUser.organizationId;
  const clientId = Number(c.req.param("clientId"));

  if (!Number.isInteger(clientId) || clientId <= 0) {
    return c.json({ error: "ID de cliente inválido" }, 400);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = updateClientProfileSchema.safeParse(body);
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
        eq(schema.clients.id, clientId),
        eq(schema.clients.organizationId, orgId)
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
    organizationId: orgId,
    actorUserId: adminUser.id,
    action: "CLIENT_PROFILE_UPDATED_BY_ADMIN",
    entityType: "client",
    entityId: clientId,
    details: { fitnessGoal: updated.fitnessGoal },
  });

  return c.json({ client: updated });
});
