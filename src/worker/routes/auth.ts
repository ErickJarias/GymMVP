import { Hono } from "hono";
import { z } from "zod";
import { eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "@/db/schema";
import type { AppVariables, Env } from "../types";
import { hashPassword, verifyPassword } from "../lib/crypto";
import {
  clearSessionCookie,
  ensureBootstrapData,
  requireAuth,
  setSessionCookie,
  signSessionToken,
} from "../lib/auth";
import { logAudit } from "../lib/audit";
import { formatBogotaDate } from "@/shared/time";

const loginSchema = z.object({
  email: z.string().trim().email("Correo electrónico inválido"),
  password: z.string().min(1, "La contraseña es requerida"),
});

const registerSchema = z.object({
  fullName: z.string().trim().min(2, "El nombre completo es requerido"),
  documentNumber: z
    .string()
    .trim()
    .min(4, "El número de documento es requerido"),
  phone: z.string().trim().min(7, "El teléfono / WhatsApp es requerido"),
  email: z.string().trim().email("Correo electrónico inválido"),
  password: z
    .string()
    .min(6, "La contraseña debe tener al menos 6 caracteres"),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Ingresa tu contraseña actual"),
  newPassword: z
    .string()
    .min(6, "La nueva contraseña debe tener al menos 6 caracteres"),
});

export const authRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

authRoutes.post("/login", async (c) => {
  await ensureBootstrapData(c.env);

  const body = await c.req.json().catch(() => null);
  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message ?? "Datos inválidos" },
      400
    );
  }

  const email = parsed.data.email.toLowerCase();
  const db = drizzle(c.env.DB, { schema });

  const user = await db
    .select()
    .from(schema.users)
    .where(eq(schema.users.email, email))
    .get();

  if (!user) {
    return c.json({ error: "Credenciales incorrectas" }, 401);
  }

  if (!user.isActive) {
    return c.json({ error: "Tu cuenta se encuentra inactiva" }, 403);
  }

  const valid = await verifyPassword(parsed.data.password, user.passwordHash);
  if (!valid) {
    return c.json({ error: "Credenciales incorrectas" }, 401);
  }

  let clientId: number | undefined;
  if (user.role === "client") {
    const clientRow = await db
      .select({ id: schema.clients.id, status: schema.clients.status })
      .from(schema.clients)
      .where(eq(schema.clients.userId, user.id))
      .get();
    clientId = clientRow?.id;
  }

  const authUser = {
    id: user.id,
    email: user.email,
    role: user.role,
    fullName: user.fullName,
    clientId,
  };

  const secret = c.env.JWT_SECRET;
  if (!secret) {
    return c.json({ error: "JWT_SECRET no configurado" }, 500);
  }

  const token = await signSessionToken(authUser, secret);
  setSessionCookie(c, token);

  return c.json({ user: authUser });
});

authRoutes.post("/register", async (c) => {
  await ensureBootstrapData(c.env);

  const body = await c.req.json().catch(() => null);
  const parsed = registerSchema.safeParse(body);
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
    return c.json(
      { error: "Ya existe una cuenta con ese correo electrónico" },
      409
    );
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
  const enrolledAt = formatBogotaDate(now);
  const passwordHash = await hashPassword(data.password);

  const row = await db
    .select({ maxId: sql<number>`coalesce(max(${schema.clients.id}), 0)` })
    .from(schema.clients)
    .get();
  const nextNum = Number(row?.maxId ?? 0) + 1;
  const clientCode = `MG-${String(nextNum).padStart(4, "0")}`;

  const insertedUser = await db
    .insert(schema.users)
    .values({
      email,
      passwordHash,
      role: "client",
      fullName: data.fullName,
      isActive: true,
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
      status: "active",
      previousDebtCop: 0,
      createdAt: now,
      updatedAt: now,
    })
    .returning({ id: schema.clients.id })
    .get();

  await logAudit(db, {
    actorUserId: insertedUser.id,
    action: "CLIENT_SELF_REGISTERED",
    entityType: "client",
    entityId: insertedClient.id,
    details: { clientCode, fullName: data.fullName },
  });

  const authUser = {
    id: insertedUser.id,
    email,
    role: "client" as const,
    fullName: data.fullName,
    clientId: insertedClient.id,
  };

  const secret = c.env.JWT_SECRET;
  if (!secret) {
    return c.json({ error: "JWT_SECRET no configurado" }, 500);
  }

  const token = await signSessionToken(authUser, secret);
  setSessionCookie(c, token);

  return c.json({ user: authUser }, 201);
});

authRoutes.post("/logout", (c) => {
  clearSessionCookie(c);
  return c.json({ ok: true });
});

authRoutes.get("/me", requireAuth, (c) => {
  return c.json({ user: c.get("user") });
});

authRoutes.post("/change-password", requireAuth, async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = changePasswordSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message ?? "Datos inválidos" },
      400
    );
  }

  const authUser = c.get("user");
  const db = drizzle(c.env.DB, { schema });
  const dbUser = await db
    .select({
      id: schema.users.id,
      passwordHash: schema.users.passwordHash,
    })
    .from(schema.users)
    .where(eq(schema.users.id, authUser.id))
    .get();

  if (!dbUser) {
    return c.json({ error: "Usuario no encontrado" }, 404);
  }

  const valid = await verifyPassword(
    parsed.data.currentPassword,
    dbUser.passwordHash
  );
  if (!valid) {
    return c.json({ error: "La contraseña actual es incorrecta" }, 400);
  }

  const now = Date.now();
  const newHash = await hashPassword(parsed.data.newPassword);
  await db
    .update(schema.users)
    .set({ passwordHash: newHash, updatedAt: now })
    .where(eq(schema.users.id, authUser.id));

  await logAudit(db, {
    actorUserId: authUser.id,
    action: "PASSWORD_CHANGED",
    entityType: "user",
    entityId: authUser.id,
  });

  return c.json({ ok: true });
});
