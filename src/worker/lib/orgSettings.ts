import { eq } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import * as schema from "@/db/schema";

export interface OrgSettings {
  cancellationHoursBefore: number;
  gymWhatsapp: string;
  defaultMonthlyPriceCop: number;
}

export async function getOrgSettings(
  db: DrizzleD1Database<typeof schema>,
  organizationId: number
): Promise<OrgSettings> {
  const rows = await db
    .select()
    .from(schema.organizationSettings)
    .where(eq(schema.organizationSettings.organizationId, organizationId))
    .all();

  const map = new Map(rows.map((r) => [r.key, r.value]));
  return {
    cancellationHoursBefore: Number(
      map.get("cancellation_hours_before") ?? 2
    ),
    gymWhatsapp: map.get("gym_whatsapp") ?? "3115412303",
    defaultMonthlyPriceCop: Number(
      map.get("default_monthly_price_cop") ?? 80000
    ),
  };
}
