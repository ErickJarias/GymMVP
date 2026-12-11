import { Hono } from "hono";
import { z } from "zod";
import { and, desc, eq, gte, like, or, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "@/db/schema";
import type { AppVariables, Env } from "../types";
import { requireAuth, requireRole } from "../lib/auth";
import { hashPassword } from "../lib/crypto";
import { logAudit } from "../lib/audit";
import { computeLogicalMembership } from "../lib/membership";
import { formatBogotaDate } from "@/shared/time";

const createClientSchema = z.object({
  fullName: z.string().trim().min(2, "El nombre completo es requerido"),
  documentNumber: z.string().trim().min(4, "El número de documento es requerido"),
  phone: z.string().trim().min(7, "El teléfono es requerido"),
  email: z.string().trim().email("Correo electrónico inválido"),
  password: z
    .string()
    .min(6, "La contraseña debe tener al menos 6 caracteres"),
  enrolledAt: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha de inscripción inválida (YYYY-MM-DD)")
    .optional(),
  status: z.enum(["active", "inactive"]).default("active"),
  previousDebtCop: z.number().int().min(0).default(0),
  debtNote: z.string().trim().max(300).optional(),
});

const updateClientSchema = z.object({
  fullName: z.string().trim().min(2, "El nombre completo es requerido"),
  documentNumber: z.string().trim().min(4, "El número de documento es requerido"),
  phone: z.string().trim().min(7, "El teléfono es requerido"),
  email: z.string().trim().email("Correo electrónico inválido"),
  password: z
    .string()
    .min(6, "La contraseña debe tener al menos 6 caracteres")
    .optional()
    .or(z.literal("")),
  enrolledAt: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha de inscripción inválida (YYYY-MM-DD)"),
  status: z.enum(["active", "inactive"]),
  previousDebtCop: z.number().int().min(0).default(0),
  debtNote: z.string().trim().max(300).optional().nullable(),
});

export const adminClientsRoutes = new Hono<{
  Bindings: Env;
  Variables: AppVariables;
}>();

adminClientsRoutes.use("*", requireAuth, requireRole("admin"));

async function generateNextClientCode(
  db: ReturnType<typeof drizzle<typeof schema>>
): Promise<string> {
  const row = await db
    .select({ maxId: sql<number>`coalesce(max(${schema.clients.id}), 0)` })
    .from(schema.clients)
    .get();
  const nextNum = Number(row?.maxId ?? 0) + 1;
  return `MG-${String(nextNum).padStart(4, "0")}`;
}

adminClientsRoutes.get("/", async (c) => {
  const q = (c.req.query("q") ?? "").trim();
  const status = c.req.query("status") ?? "all";
  const db = drizzle(c.env.DB, { schema });

  const filters = [];
  if (status === "active" || status === "inactive") {
    filters.push(eq(schema.clients.status, status));
  }
  if (q.length > 0) {
    const pattern = `%${q}%`;
    filters.push(
      or(
        like(schema.clients.fullName, pattern),
        like(schema.clients.documentNumber, pattern),
        like(schema.clients.clientCode, pattern),
        like(schema.clients.email, pattern)
      )
    );
  }

  const rows = await db
    .select()
    .from(schema.clients)
    .where(filters.length > 0 ? and(...filters) : undefined)
    .orderBy(desc(schema.clients.id))
    .all();

  const now = Date.now();
  // Fetch latest membership per client
  const activeOrLatestMemberships = await db
    .select({
      clientId: schema.memberships.clientId,
      startsAt: schema.memberships.startsAt,
      expiresAt: schema.memberships.expiresAt,
    })
    .from(schema.memberships)
    .orderBy(desc(schema.memberships.expiresAt))
    .all();

  const latestByClient = new Map<
    number,
    { startsAt: number; expiresAt: number }
  >();
  for (const m of activeOrLatestMemberships) {
    if (!latestByClient.has(m.clientId)) {
      latestByClient.set(m.clientId, {
        startsAt: m.startsAt,
        expiresAt: m.expiresAt,
      });
    }
  }

  const clientsWithMembership = rows.map((client) => {
    const membership = computeLogicalMembership(
      client.status,
      latestByClient.get(client.id),
      now
    );
    return {
      ...client,
      membership,
    };
  });

  return c.json({ clients: clientsWithMembership });
});

adminClientsRoutes.post("/", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = createClientSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message ?? "Datos inválidos" },
      400
    );
  }

  const data = parsed.data;
  const email = data.email.toLowerCase();
  const db = drizzle(c.env.DB, { schema });

  const existingEmail = await db
    .select({ id: schema.users.id })
    .from(schema.users)
    .where(eq(schema.users.email, email))
    .get();
  if (existingEmail) {
    return c.json({ error: "Ya existe un usuario con ese correo electrónico" }, 409);
  }

  const existingDoc = await db
    .select({ id: schema.clients.id })
    .from(schema.clients)
    .where(eq(schema.clients.documentNumber, data.documentNumber))
    .get();
  if (existingDoc) {
    return c.json(
      { error: "Ya existe un cliente registrado con ese número de documento" },
      409
    );
  }

  const now = Date.now();
  const enrolledAt = data.enrolledAt ?? formatBogotaDate(now);
  const passwordHash = await hashPassword(data.password);
  const clientCode = await generateNextClientCode(db);

  const insertedUser = await db
    .insert(schema.users)
    .values({
      email,
      passwordHash,
      role: "client",
      fullName: data.fullName,
      isActive: data.status === "active",
      createdAt: now,
      updatedAt: now,
    })
    .returning({ id: schema.users.id })
    .get();

  const insertedClient = await db
    .insert(schema.clients)
    .values({
      userId: insertedUser.id,
      clientCode,
      fullName: data.fullName,
      documentNumber: data.documentNumber,
      phone: data.phone,
      email,
      enrolledAt,
      status: data.status,
      previousDebtCop: data.previousDebtCop,
      debtNote: data.debtNote || null,
      createdAt: now,
      updatedAt: now,
    })
    .returning()
    .get();

  const adminUser = c.get("user");
  await logAudit(db, {
    actorUserId: adminUser.id,
    action: "CLIENT_CREATED",
    entityType: "client",
    entityId: insertedClient.id,
    details: {
      clientCode: insertedClient.clientCode,
      fullName: insertedClient.fullName,
      status: insertedClient.status,
    },
  });

  return c.json(
    {
      client: {
        ...insertedClient,
        membership: computeLogicalMembership(insertedClient.status, null, now),
      },
    },
    201
  );
});

adminClientsRoutes.put("/:id", async (c) => {
  const clientId = Number(c.req.param("id"));
  if (!Number.isInteger(clientId) || clientId <= 0) {
    return c.json({ error: "ID de cliente inválido" }, 400);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = updateClientSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message ?? "Datos inválidos" },
      400
    );
  }

  const db = drizzle(c.env.DB, { schema });
  const existing = await db
    .select()
    .from(schema.clients)
    .where(eq(schema.clients.id, clientId))
    .get();

  if (!existing) {
    return c.json({ error: "Cliente no encontrado" }, 404);
  }

  const data = parsed.data;
  const email = data.email.toLowerCase();

  if (email !== existing.email) {
    const emailConflict = await db
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(eq(schema.users.email, email))
      .get();
    if (emailConflict && emailConflict.id !== existing.userId) {
      return c.json({ error: "Ese correo ya pertenece a otro usuario" }, 409);
    }
  }

  if (data.documentNumber !== existing.documentNumber) {
    const docConflict = await db
      .select({ id: schema.clients.id })
      .from(schema.clients)
      .where(eq(schema.clients.documentNumber, data.documentNumber))
      .get();
    if (docConflict && docConflict.id !== clientId) {
      return c.json(
        { error: "Ese número de documento ya pertenece a otro cliente" },
        409
      );
    }
  }

  const now = Date.now();
  const userUpdates: {
    email: string;
    fullName: string;
    isActive: boolean;
    updatedAt: number;
    passwordHash?: string;
  } = {
    email,
    fullName: data.fullName,
    isActive: data.status === "active",
    updatedAt: now,
  };

  if (data.password && data.password.length >= 6) {
    userUpdates.passwordHash = await hashPassword(data.password);
  }

  await db
    .update(schema.users)
    .set(userUpdates)
    .where(eq(schema.users.id, existing.userId));

  const updatedClient = await db
    .update(schema.clients)
    .set({
      fullName: data.fullName,
      documentNumber: data.documentNumber,
      phone: data.phone,
      email,
      enrolledAt: data.enrolledAt,
      status: data.status,
      previousDebtCop: data.previousDebtCop,
      debtNote: data.debtNote || null,
      updatedAt: now,
    })
    .where(eq(schema.clients.id, clientId))
    .returning()
    .get();

  const adminUser = c.get("user");
  await logAudit(db, {
    actorUserId: adminUser.id,
    action: "CLIENT_UPDATED",
    entityType: "client",
    entityId: clientId,
    details: {
      clientCode: updatedClient.clientCode,
      status: updatedClient.status,
      passwordReset: Boolean(userUpdates.passwordHash),
    },
  });

  const latestMembership = await db
    .select({
      startsAt: schema.memberships.startsAt,
      expiresAt: schema.memberships.expiresAt,
    })
    .from(schema.memberships)
    .where(eq(schema.memberships.clientId, clientId))
    .orderBy(desc(schema.memberships.expiresAt))
    .limit(1)
    .get();

  return c.json({
    client: {
      ...updatedClient,
      membership: computeLogicalMembership(
        updatedClient.status,
        latestMembership,
        now
      ),
    },
  });
});
