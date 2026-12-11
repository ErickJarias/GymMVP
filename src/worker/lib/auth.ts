import { SignJWT, jwtVerify } from "jose";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import type { Context, Next } from "hono";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "@/db/schema";
import type { AuthUser, Env, AppVariables } from "../types";
import { hashPassword } from "./crypto";

export const SESSION_COOKIE_NAME = "mulita_session";
const TOKEN_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

function getJwtSecretKey(secret: string): Uint8Array {
  return new TextEncoder().encode(secret);
}

export async function signSessionToken(
  user: AuthUser,
  secret: string
): Promise<string> {
  return new SignJWT({
    sub: String(user.id),
    email: user.email,
    role: user.role,
    fullName: user.fullName,
    clientId: user.clientId,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${TOKEN_TTL_SECONDS}s`)
    .sign(getJwtSecretKey(secret));
}

export async function verifySessionToken(
  token: string,
  secret: string
): Promise<AuthUser | null> {
  try {
    const { payload } = await jwtVerify(token, getJwtSecretKey(secret));
    const id = Number(payload.sub);
    if (!Number.isFinite(id)) return null;
    const role = payload.role;
    if (role !== "admin" && role !== "client") return null;
    return {
      id,
      email: String(payload.email ?? ""),
      role,
      fullName: String(payload.fullName ?? ""),
      clientId:
        typeof payload.clientId === "number" ? payload.clientId : undefined,
    };
  } catch {
    return null;
  }
}

export function setSessionCookie(c: Context, token: string): void {
  const isHttps = new URL(c.req.url).protocol === "https:";
  setCookie(c, SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: isHttps,
    sameSite: "Lax",
    path: "/",
    maxAge: TOKEN_TTL_SECONDS,
  });
}

export function clearSessionCookie(c: Context): void {
  deleteCookie(c, SESSION_COOKIE_NAME, { path: "/" });
}

export async function requireAuth(
  c: Context<{ Bindings: Env; Variables: AppVariables }>,
  next: Next
) {
  const token = getCookie(c, SESSION_COOKIE_NAME);
  if (!token) {
    return c.json({ error: "No autenticado" }, 401);
  }
  const secret = c.env.JWT_SECRET;
  if (!secret) {
    return c.json({ error: "Error de configuración de seguridad" }, 500);
  }
  const payload = await verifySessionToken(token, secret);
  if (!payload) {
    clearSessionCookie(c);
    return c.json({ error: "Sesión inválida o expirada" }, 401);
  }

  // Verify user still exists and is active in DB
  const db = drizzle(c.env.DB, { schema });
  const dbUser = await db
    .select({
      id: schema.users.id,
      email: schema.users.email,
      role: schema.users.role,
      fullName: schema.users.fullName,
      isActive: schema.users.isActive,
    })
    .from(schema.users)
    .where(eq(schema.users.id, payload.id))
    .get();

  if (!dbUser || !dbUser.isActive) {
    clearSessionCookie(c);
    return c.json({ error: "Cuenta inactiva o inexistente" }, 401);
  }

  let clientId: number | undefined;
  if (dbUser.role === "client") {
    const clientRow = await db
      .select({ id: schema.clients.id })
      .from(schema.clients)
      .where(eq(schema.clients.userId, dbUser.id))
      .get();
    clientId = clientRow?.id;
  }

  c.set("user", {
    id: dbUser.id,
    email: dbUser.email,
    role: dbUser.role,
    fullName: dbUser.fullName,
    clientId,
  });

  await next();
}

export function requireRole(role: "admin" | "client") {
  return async (
    c: Context<{ Bindings: Env; Variables: AppVariables }>,
    next: Next
  ) => {
    const user = c.get("user");
    if (!user || user.role !== role) {
      return c.json({ error: "No tienes permisos para esta acción" }, 403);
    }
    await next();
  };
}

/**
 * Ensures there is at least one admin user and default app_settings on first boot.
 */
export async function ensureBootstrapData(env: Env): Promise<void> {
  const db = drizzle(env.DB, { schema });
  const existingAdmin = await db
    .select({ id: schema.users.id })
    .from(schema.users)
    .where(eq(schema.users.role, "admin"))
    .get();

  const now = Date.now();

  if (!existingAdmin) {
    const email = (env.ADMIN_SEED_EMAIL || "admin@mulitagym.com")
      .trim()
      .toLowerCase();
    const password = env.ADMIN_SEED_PASSWORD || "Admin1234!";
    const passwordHash = await hashPassword(password);

    await db
      .insert(schema.users)
      .values({
        email,
        passwordHash,
        role: "admin",
        fullName: "Administrador Principal",
        isActive: true,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoNothing();
  }

  await db
    .insert(schema.appSettings)
    .values([
      {
        key: "cancellation_hours_before",
        value: "2",
        updatedAt: now,
      },
      {
        key: "gym_whatsapp",
        value: "3115412303",
        updatedAt: now,
      },
    ])
    .onConflictDoNothing();
}
