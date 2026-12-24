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
    organizationId: user.organizationId,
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
      organizationId:
        typeof payload.organizationId === "number"
          ? payload.organizationId
          : 1,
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

  const db = drizzle(c.env.DB, { schema });
  const dbUser = await db
    .select({
      id: schema.users.id,
      organizationId: schema.users.organizationId,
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
    organizationId: dbUser.organizationId,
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
 * Ensures organization #1 (CAFMP) and default settings exist, and seeds initial admin
 * only when ADMIN_SEED_EMAIL & ADMIN_SEED_PASSWORD are explicitly configured in env.
 */
export async function ensureBootstrapData(env: Env): Promise<void> {
  const db = drizzle(env.DB, { schema });
  const now = Date.now();

  await db
    .insert(schema.organizations)
    .values({
      id: 1,
      slug: "cafmp",
      name: "CAFMP",
      subtitle: "Centro de Acondicionamiento Físico Mulita Pérez",
      logoUrl: "/logo-cafmp.jpg",
      bannerUrl: "/banner-cafmp.jpg",
      facebookUrl: "https://www.facebook.com/search/top?q=COACH%20MULITA",
      facebookLabel: "COACH MULITA",
      instagramUrl: "https://www.instagram.com/coach.mulitaperez/",
      instagramLabel: "@coach.mulitaperez",
      isActive: true,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing();

  const existingAdmin = await db
    .select({ id: schema.users.id })
    .from(schema.users)
    .where(eq(schema.users.role, "admin"))
    .get();

  if (!existingAdmin && env.ADMIN_SEED_EMAIL && env.ADMIN_SEED_PASSWORD) {
    const email = env.ADMIN_SEED_EMAIL.trim().toLowerCase();
    const passwordHash = await hashPassword(env.ADMIN_SEED_PASSWORD);

    await db
      .insert(schema.users)
      .values({
        organizationId: 1,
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
    .insert(schema.organizationSettings)
    .values([
      {
        organizationId: 1,
        key: "cancellation_hours_before",
        value: "2",
        updatedAt: now,
      },
      {
        organizationId: 1,
        key: "gym_whatsapp",
        value: "3115412303",
        updatedAt: now,
      },
      {
        organizationId: 1,
        key: "default_monthly_price_cop",
        value: "80000",
        updatedAt: now,
      },
    ])
    .onConflictDoNothing();
}
