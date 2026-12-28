import { describe, it, expect } from "vitest";

/**
 * Simula la lógica atómica de cancelación de reservas (portal.ts y schedules.ts):
 * solo decrementa booked_count si el UPDATE condicional (WHERE status = 'confirmed')
 * realmente modificó 1 fila.
 */
function createInMemorySessionStore(initialBooked: number) {
  let reservationStatus: "confirmed" | "cancelled" = "confirmed";
  let bookedCount = initialBooked;

  function cancelOnce(): { status: number; bookedCount: number } {
    // UPDATE reservations SET status = 'cancelled' WHERE id = ? AND status = 'confirmed'
    const changes = reservationStatus === "confirmed" ? 1 : 0;
    if (changes === 1) {
      reservationStatus = "cancelled";
    }

    if (changes === 0) {
      return { status: 409, bookedCount };
    }

    // UPDATE class_sessions SET booked_count = max(0, booked_count - 1) WHERE id = ?
    bookedCount = Math.max(0, bookedCount - 1);
    return { status: 200, bookedCount };
  }

  function bookOnce(maxCapacity: number): { status: number; bookedCount: number } {
    // UPDATE class_sessions SET booked_count = booked_count + 1 WHERE booked_count < max_capacity
    if (bookedCount >= maxCapacity) {
      return { status: 409, bookedCount };
    }
    bookedCount += 1;
    return { status: 201, bookedCount };
  }

  return {
    cancelOnce,
    bookOnce,
    getBookedCount: () => bookedCount,
  };
}

describe("Reservas y cupos — atomicidad", () => {
  it("evita la doble liberación de cupos si se cancela la misma reserva dos veces", () => {
    const store = createInMemorySessionStore(5);
    const first = store.cancelOnce();
    const second = store.cancelOnce();

    expect(first.status).toBe(200);
    expect(second.status).toBe(409);
    expect(store.getBookedCount()).toBe(4);
  });

  it("impide sobrecupo al intentar reservar cuando se alcanzó el cupo máximo", () => {
    const store = createInMemorySessionStore(14);
    const lastSpot = store.bookOnce(15);
    const overflow = store.bookOnce(15);

    expect(lastSpot.status).toBe(201);
    expect(overflow.status).toBe(409);
    expect(store.getBookedCount()).toBe(15);
  });
});
