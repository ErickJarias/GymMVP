import { describe, it, expect } from "vitest";
import {
  computeLogicalMembership,
  computeRenewalPeriod,
} from "../worker/lib/membership";
import { computeBmi } from "../worker/routes/evaluations";
import {
  addDaysMs,
  bogotaDateTimeToEpochMs,
  DAY_MS,
  formatBogotaDate,
  formatBogotaDateTime,
  getBogotaMonthRange,
  MEMBERSHIP_DAYS,
} from "../shared/time";

describe("Membresías — computeLogicalMembership", () => {
  const now = bogotaDateTimeToEpochMs("2026-01-15", "12:00");

  it("retorna INACTIVA cuando el cliente está inactivo, aunque tenga vigencia", () => {
    const res = computeLogicalMembership(
      "inactive",
      { startsAt: now - DAY_MS, expiresAt: now + 10 * DAY_MS },
      now
    );
    expect(res.logicalState).toBe("INACTIVA");
  });

  it("retorna PENDIENTE cuando el cliente está activo pero nunca ha tenido membresía", () => {
    const res = computeLogicalMembership("active", null, now);
    expect(res.logicalState).toBe("PENDIENTE");
    expect(res.startsAt).toBeNull();
    expect(res.expiresAt).toBeNull();
  });

  it("retorna ACTIVA cuando expiresAt es mayor o igual a ahora", () => {
    const exact = computeLogicalMembership(
      "active",
      { startsAt: now - 30 * DAY_MS, expiresAt: now },
      now
    );
    expect(exact.logicalState).toBe("ACTIVA");

    const future = computeLogicalMembership(
      "active",
      { startsAt: now - 5 * DAY_MS, expiresAt: now + 25 * DAY_MS },
      now
    );
    expect(future.logicalState).toBe("ACTIVA");
  });

  it("retorna VENCIDA cuando expiresAt es anterior a ahora", () => {
    const res = computeLogicalMembership(
      "active",
      { startsAt: now - 31 * DAY_MS, expiresAt: now - 1 },
      now
    );
    expect(res.logicalState).toBe("VENCIDA");
  });
});

describe("Renovaciones — computeRenewalPeriod", () => {
  const now = bogotaDateTimeToEpochMs("2026-01-15", "10:00");

  it("extiende 30 días desde el vencimiento actual si la membresía sigue vigente", () => {
    const currentExpiry = now + 5 * DAY_MS;
    const { periodStart, periodEnd } = computeRenewalPeriod({
      latestExpiresAt: currentExpiry,
      nowMs: now,
      durationDays: MEMBERSHIP_DAYS,
    });
    expect(periodStart).toBe(currentExpiry);
    expect(periodEnd).toBe(addDaysMs(currentExpiry, 30));
  });

  it("inicia 30 días desde la confirmación si la membresía está vencida", () => {
    const expiredAt = now - 3 * DAY_MS;
    const { periodStart, periodEnd } = computeRenewalPeriod({
      latestExpiresAt: expiredAt,
      nowMs: now,
      durationDays: MEMBERSHIP_DAYS,
    });
    expect(periodStart).toBe(now);
    expect(periodEnd).toBe(addDaysMs(now, 30));
  });

  it("inicia 30 días desde la confirmación si es el primer pago", () => {
    const { periodStart, periodEnd } = computeRenewalPeriod({
      latestExpiresAt: null,
      nowMs: now,
      durationDays: MEMBERSHIP_DAYS,
    });
    expect(periodStart).toBe(now);
    expect(periodEnd).toBe(addDaysMs(now, 30));
  });

  it("respeta una fecha de inicio personalizada (cliente que pagó días atrás)", () => {
    const { periodStart, periodEnd } = computeRenewalPeriod({
      latestExpiresAt: null,
      nowMs: now,
      startDate: "2026-01-05",
      durationDays: MEMBERSHIP_DAYS,
    });
    expect(formatBogotaDate(periodStart)).toBe("2026-01-05");
    expect(formatBogotaDate(periodEnd)).toBe("2026-02-04");
  });

  it("soporta duraciones personalizadas (ej. pago por 7 días)", () => {
    const { periodStart, periodEnd } = computeRenewalPeriod({
      latestExpiresAt: null,
      nowMs: now,
      durationDays: 7,
    });
    expect(periodEnd - periodStart).toBe(7 * DAY_MS);
  });
});

describe("Evaluaciones — computeBmi", () => {
  it("calcula el IMC redondeado a 1 decimal", () => {
    expect(computeBmi(75, 175)).toBe(24.5);
  });

  it("retorna null si falta peso o estatura o es cero", () => {
    expect(computeBmi(null, 175)).toBeNull();
    expect(computeBmi(75, null)).toBeNull();
    expect(computeBmi(75, 0)).toBeNull();
  });
});

describe("Zona horaria America/Bogota", () => {
  it("convierte fechas y horas sin desfase por UTC", () => {
    const ts = bogotaDateTimeToEpochMs("2026-03-10", "23:30");
    expect(formatBogotaDate(ts)).toBe("2026-03-10");
    expect(formatBogotaDateTime(ts)).toBe("2026-03-10 23:30");
  });

  it("calcula correctamente el rango mensual de Bogotá", () => {
    const midMonth = bogotaDateTimeToEpochMs("2026-02-15", "18:00");
    const { startMs, endMs } = getBogotaMonthRange(midMonth);
    expect(formatBogotaDateTime(startMs)).toBe("2026-02-01 00:00");
    expect(formatBogotaDate(endMs)).toBe("2026-02-28");
  });
});
