import { formatBogotaDate, formatBogotaDateTime } from "@/shared/time";

const copFormatter = new Intl.NumberFormat("es-CO", {
  style: "currency",
  currency: "COP",
  maximumFractionDigits: 0,
});

export function formatCop(amount: number): string {
  return copFormatter.format(amount);
}

export function formatDateBogota(epochMs: number | null | undefined): string {
  if (!epochMs) return "—";
  return formatBogotaDate(epochMs);
}

export function formatDateTimeBogota(epochMs: number | null | undefined): string {
  if (!epochMs) return "—";
  return formatBogotaDateTime(epochMs);
}
