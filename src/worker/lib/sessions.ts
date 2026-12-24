import { eq } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import * as schema from "@/db/schema";
import {
  addDaysMs,
  bogotaDateTimeToEpochMs,
  formatBogotaDate,
  getBogotaDayOfWeek,
} from "@/shared/time";

export const SESSION_GENERATION_DAYS = 14;

/**
 * Generates class_sessions for the next `daysAhead` days (in America/Bogota)
 * for all active class_schedules. Uses ON CONFLICT DO NOTHING on (schedule_id, session_date)
 * so existing sessions and their booked_count are never overwritten.
 */
export async function generateUpcomingSessions(
  db: DrizzleD1Database<typeof schema>,
  daysAhead = SESSION_GENERATION_DAYS,
  nowMs = Date.now(),
  organizationId = 1
): Promise<number> {
  const activeSchedules = await db
    .select()
    .from(schema.classSchedules)
    .where(
      eq(schema.classSchedules.organizationId, organizationId)
    )
    .all()
    .then((rows) => rows.filter((r) => r.isActive));

  if (activeSchedules.length === 0) return 0;

  const toInsert: (typeof schema.classSessions.$inferInsert)[] = [];

  for (let offset = 0; offset < daysAhead; offset++) {
    const dateStr = formatBogotaDate(addDaysMs(nowMs, offset));
    const dow = getBogotaDayOfWeek(dateStr);

    for (const sched of activeSchedules) {
      let days: number[] = [];
      try {
        days = JSON.parse(sched.daysOfWeek) as number[];
      } catch {
        continue;
      }
      if (!days.includes(dow)) continue;

      const startsAt = bogotaDateTimeToEpochMs(dateStr, sched.startTime);
      const endsAt = bogotaDateTimeToEpochMs(dateStr, sched.endTime);

      toInsert.push({
        organizationId,
        scheduleId: sched.id,
        className: sched.name,
        sessionDate: dateStr,
        startTime: sched.startTime,
        endTime: sched.endTime,
        startsAt,
        endsAt,
        maxCapacity: sched.maxCapacity,
        bookedCount: 0,
        status: "scheduled",
        createdAt: nowMs,
      });
    }
  }

  if (toInsert.length === 0) return 0;

  // Insert in small batches to stay under D1's 100-parameter limit per query (11 cols * 8 = 88)
  const CHUNK_SIZE = 8;
  for (let i = 0; i < toInsert.length; i += CHUNK_SIZE) {
    const chunk = toInsert.slice(i, i + CHUNK_SIZE);
    await db.insert(schema.classSessions).values(chunk).onConflictDoNothing();
  }

  return toInsert.length;
}
