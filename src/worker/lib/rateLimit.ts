import { eq } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import * as schema from "@/db/schema";

/**
 * Simple D1-backed sliding/fixed window rate limiter.
 * Returns { allowed: true } or { allowed: false, retryAfterSeconds }.
 */
export async function checkRateLimit(
  db: DrizzleD1Database<typeof schema>,
  key: string,
  maxAttempts = 10,
  windowMs = 15 * 60 * 1000
): Promise<{ allowed: boolean; retryAfterSeconds: number }> {
  const now = Date.now();
  const row = await db
    .select()
    .from(schema.rateLimits)
    .where(eq(schema.rateLimits.key, key))
    .get();

  if (!row || row.resetAt <= now) {
    await db
      .insert(schema.rateLimits)
      .values({ key, count: 1, resetAt: now + windowMs })
      .onConflictDoUpdate({
        target: schema.rateLimits.key,
        set: { count: 1, resetAt: now + windowMs },
      });
    return { allowed: true, retryAfterSeconds: 0 };
  }

  if (row.count >= maxAttempts) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((row.resetAt - now) / 1000)),
    };
  }

  await db
    .update(schema.rateLimits)
    .set({ count: row.count + 1 })
    .where(eq(schema.rateLimits.key, key));

  return { allowed: true, retryAfterSeconds: 0 };
}
