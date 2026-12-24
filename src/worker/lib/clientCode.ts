import { and, eq, sql } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import * as schema from "@/db/schema";

/**
 * Generates a collision-free sequential clientCode (e.g. MG-0001)
 * using a persistent counter in organization_settings so deleting clients
 * never causes code reuse or UNIQUE constraint collisions.
 */
export async function generateNextClientCode(
  db: DrizzleD1Database<typeof schema>,
  organizationId: number
): Promise<string> {
  const now = Date.now();
  const existingSetting = await db
    .select()
    .from(schema.organizationSettings)
    .where(
      and(
        eq(schema.organizationSettings.organizationId, organizationId),
        eq(schema.organizationSettings.key, "next_client_seq")
      )
    )
    .get();

  let nextNum: number;

  if (!existingSetting) {
    const maxRow = await db
      .select({ maxId: sql<number>`coalesce(max(${schema.clients.id}), 0)` })
      .from(schema.clients)
      .get();
    nextNum = Number(maxRow?.maxId ?? 0) + 1;

    await db
      .insert(schema.organizationSettings)
      .values({
        organizationId,
        key: "next_client_seq",
        value: String(nextNum + 1),
        updatedAt: now,
      })
      .onConflictDoNothing();
  } else {
    nextNum = Math.max(1, Number(existingSetting.value) || 1);
    await db
      .update(schema.organizationSettings)
      .set({
        value: String(nextNum + 1),
        updatedAt: now,
      })
      .where(eq(schema.organizationSettings.id, existingSetting.id));
  }

  return `MG-${String(nextNum).padStart(4, "0")}`;
}
