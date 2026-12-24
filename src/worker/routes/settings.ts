import { Hono } from "hono";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "@/db/schema";
import type { AppVariables, Env } from "../types";
import { requireAuth, requireRole } from "../lib/auth";
import { logAudit } from "../lib/audit";
import { getOrgSettings } from "../lib/orgSettings";

const updateSettingsSchema = z.object({
  cancellationHoursBefore: z
    .number()
    .int()
    .min(0, "Mínimo 0 horas")
    .max(48, "Máximo 48 horas"),
  gymWhatsapp: z.string().trim().max(20).optional(),
  defaultMonthlyPriceCop: z
    .number()
    .int()
    .min(0)
    .max(10_000_000)
    .optional(),
  organizationName: z.string().trim().min(2).max(80).optional(),
  organizationSubtitle: z.string().trim().max(120).optional(),
  facebookUrl: z.string().trim().max(300).optional(),
  facebookLabel: z.string().trim().max(80).optional(),
  instagramUrl: z.string().trim().max(300).optional(),
  instagramLabel: z.string().trim().max(80).optional(),
});

export const adminSettingsRoutes = new Hono<{
  Bindings: Env;
  Variables: AppVariables;
}>();

adminSettingsRoutes.use("*", requireAuth, requireRole("admin"));

adminSettingsRoutes.get("/", async (c) => {
  const adminUser = c.get("user");
  const orgId = adminUser.organizationId;
  const db = drizzle(c.env.DB, { schema });

  const [settings, org] = await Promise.all([
    getOrgSettings(db, orgId),
    db
      .select()
      .from(schema.organizations)
      .where(eq(schema.organizations.id, orgId))
      .get(),
  ]);

  return c.json({
    ...settings,
    organization: org ?? null,
  });
});

adminSettingsRoutes.put("/", async (c) => {
  const adminUser = c.get("user");
  const orgId = adminUser.organizationId;
  const body = await c.req.json().catch(() => null);
  const parsed = updateSettingsSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message ?? "Valor inválido" },
      400
    );
  }

  const now = Date.now();
  const db = drizzle(c.env.DB, { schema });
  const data = parsed.data;
  const cleanWhatsapp = (data.gymWhatsapp ?? "").replace(/[^\d+]/g, "");
  const priceCop = data.defaultMonthlyPriceCop ?? 80000;

  const pairs = [
    { key: "cancellation_hours_before", value: String(data.cancellationHoursBefore) },
    { key: "gym_whatsapp", value: cleanWhatsapp },
    { key: "default_monthly_price_cop", value: String(priceCop) },
  ];

  for (const pair of pairs) {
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

  if (data.organizationName) {
    await db
      .update(schema.organizations)
      .set({
        name: data.organizationName,
        subtitle: data.organizationSubtitle ?? "",
        facebookUrl: data.facebookUrl ?? "",
        facebookLabel: data.facebookLabel ?? "",
        instagramUrl: data.instagramUrl ?? "",
        instagramLabel: data.instagramLabel ?? "",
        updatedAt: now,
      })
      .where(eq(schema.organizations.id, orgId));
  }

  await logAudit(db, {
    organizationId: orgId,
    actorUserId: adminUser.id,
    action: "SETTINGS_UPDATED",
    entityType: "organization_settings",
    entityId: orgId,
    details: {
      cancellationHoursBefore: data.cancellationHoursBefore,
      gymWhatsapp: cleanWhatsapp,
      defaultMonthlyPriceCop: priceCop,
    },
  });

  const updatedOrg = await db
    .select()
    .from(schema.organizations)
    .where(eq(schema.organizations.id, orgId))
    .get();

  return c.json({
    cancellationHoursBefore: data.cancellationHoursBefore,
    gymWhatsapp: cleanWhatsapp,
    defaultMonthlyPriceCop: priceCop,
    organization: updatedOrg ?? null,
  });
});
