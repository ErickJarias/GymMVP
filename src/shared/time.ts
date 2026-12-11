/**
 * Timezone utilities for America/Bogota (UTC-5, no DST).
 * All business date/time comparisons (membership expiry, class start, cancellation window)
 * use these helpers so Cloudflare Workers (which run in UTC) behave consistently.
 */

export const BOGOTA_OFFSET_MS = -5 * 60 * 60 * 1000;
export const DAY_MS = 24 * 60 * 60 * 1000;
export const MEMBERSHIP_DAYS = 30;

/**
 * Returns a Date shifted so its UTC getters represent America/Bogota local wall-clock time.
 */
function toBogotaShiftedDate(epochMs: number): Date {
  return new Date(epochMs + BOGOTA_OFFSET_MS);
}

/**
 * Formats an epoch ms timestamp as YYYY-MM-DD in America/Bogota.
 */
export function formatBogotaDate(epochMs: number): string {
  const d = toBogotaShiftedDate(epochMs);
  const year = d.getUTCFullYear();
  const month = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Formats an epoch ms timestamp as YYYY-MM-DD HH:mm in America/Bogota.
 */
export function formatBogotaDateTime(epochMs: number): string {
  const d = toBogotaShiftedDate(epochMs);
  const date = formatBogotaDate(epochMs);
  const hours = String(d.getUTCHours()).padStart(2, "0");
  const minutes = String(d.getUTCMinutes()).padStart(2, "0");
  return `${date} ${hours}:${minutes}`;
}

/**
 * Parses a YYYY-MM-DD and HH:mm in America/Bogota into an exact UTC epoch ms timestamp.
 */
export function bogotaDateTimeToEpochMs(dateStr: string, timeStr = "00:00"): number {
  const [year, month, day] = dateStr.split("-").map(Number);
  const [hour, minute] = timeStr.split(":").map(Number);
  return Date.UTC(year, month - 1, day, hour, minute, 0, 0) - BOGOTA_OFFSET_MS;
}

/**
 * Returns the day of week (0 = Sunday .. 6 = Saturday) in America/Bogota for a YYYY-MM-DD string.
 */
export function getBogotaDayOfWeek(dateStr: string): number {
  const [year, month, day] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

/**
 * Returns the start and end epoch ms of the current month in America/Bogota.
 */
export function getBogotaMonthRange(nowMs = Date.now()): { startMs: number; endMs: number } {
  const d = toBogotaShiftedDate(nowMs);
  const year = d.getUTCFullYear();
  const month = d.getUTCMonth();
  const startMs = Date.UTC(year, month, 1, 0, 0, 0, 0) - BOGOTA_OFFSET_MS;
  const endMs = Date.UTC(year, month + 1, 1, 0, 0, 0, 0) - BOGOTA_OFFSET_MS - 1;
  return { startMs, endMs };
}

/**
 * Adds N days to an epoch ms timestamp.
 */
export function addDaysMs(epochMs: number, days: number): number {
  return epochMs + days * DAY_MS;
}
