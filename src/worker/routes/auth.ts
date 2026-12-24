import { Hono } from "hono";
import { z } from "zod";
import { and, desc, eq, gt, isNull } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import { SignJWT, jwtVerify } from "jose";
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
import { checkRateLimit } from "../lib/rateLimit";
import { generateNextClientCode } from "../lib/clientCode";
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

const forgotSchema = z.object({
  email: z.string().trim().email("Correo electrónico inválido"),
});

const resetSchema = z.object({
  email: z.string().trim().email("Correo electrónico inválido"),
  code: z.string().trim().length(6, "El código debe tener 6 dígitos"),
  newPassword: z
    .string()
    .min(6, "La nueva contraseña debe tener al menos 6 caracteres"),
});

const googleCompleteSchema = z.object({
  documentNumber: z
    .string()
    .trim()
    .min(4, "El número de documento es requerido"),
  phone: z.string().trim().min(7, "El teléfono / WhatsApp es requerido"),
});

async function sha256Hex(value: string): Promise<string> {
  const data = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function getClientIp(c: { req: { header: (name: string) => string | undefined } }): string {
  return c.req.header("cf-connecting-ip") || c.req.header("x-forwarded-for") || "unknown";
}

export const authRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

authRoutes.post("/login", async (c) => {
  await ensureBootstrapData(c.env);

  const db = drizzle(c.env.DB, { schema });
  const ip = getClientIp(c);
  const rl = await checkRateLimit(db, `login:${ip}`, 12, 15 * 60 * 1000);
  if (!rl.allowed) {
    return c.json(
      {
        error: `Demasiados intentos. Intenta de nuevo en ${Math.ceil(rl.retryAfterSeconds / 60)} min.`,
      },
      429
    );
  }

  const body = await c.req.json().catch(() => null);
  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message ?? "Datos inválidos" },
      400
    );
  }

  const email = parsed.data.email.toLowerCase();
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
      .select({ id: schema.clients.id })
      .from(schema.clients)
      .where(eq(schema.clients.userId, user.id))
      .get();
    clientId = clientRow?.id;
  }

  const authUser = {
    id: user.id,
    organizationId: user.organizationId,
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

  const db = drizzle(c.env.DB, { schema });
  const ip = getClientIp(c);
  const rl = await checkRateLimit(db, `register:${ip}`, 8, 15 * 60 * 1000);
  if (!rl.allowed) {
    return c.json(
      { error: "Demasiados registros desde esta conexión. Intenta más tarde." },
      429
    );
  }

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
  const orgId = 1;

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
  const clientCode = await generateNextClientCode(db, orgId);

  const insertedUser = await db
    .insert(schema.users)
    .values({
      organizationId: orgId,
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
      organizationId: orgId,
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
    organizationId: orgId,
    actorUserId: insertedUser.id,
    action: "CLIENT_SELF_REGISTERED",
    entityType: "client",
    entityId: insertedClient.id,
    details: { clientCode, fullName: data.fullName },
  });

  const authUser = {
    id: insertedUser.id,
    organizationId: orgId,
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
    organizationId: authUser.organizationId,
    actorUserId: authUser.id,
    action: "PASSWORD_CHANGED",
    entityType: "user",
    entityId: authUser.id,
  });

  return c.json({ ok: true });
});

/**
 * Forgot password (ready for Resend HTTP API when RESEND_API_KEY is configured).
 */
authRoutes.post("/forgot-password", async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const ip = getClientIp(c);
  const rl = await checkRateLimit(db, `forgot:${ip}`, 5, 15 * 60 * 1000);
  if (!rl.allowed) {
    return c.json(
      { error: "Demasiadas solicitudes. Intenta más tarde." },
      429
    );
  }

  const body = await c.req.json().catch(() => null);
  const parsed = forgotSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message ?? "Correo inválido" },
      400
    );
  }

  if (!c.env.RESEND_API_KEY) {
    return c.json(
      {
        error:
          "El envío automático por correo aún no está configurado. Solicita el cambio al entrenador mientras se activa.",
      },
      503
    );
  }

  const email = parsed.data.email.toLowerCase();
  const user = await db
    .select()
    .from(schema.users)
    .where(eq(schema.users.email, email))
    .get();

  if (user && user.isActive) {
    const codeBytes = new Uint32Array(1);
    crypto.getRandomValues(codeBytes);
    const code = String(100000 + (codeBytes[0] % 900000));
    const tokenHash = await sha256Hex(code);
    const now = Date.now();

    await db.insert(schema.passwordResetTokens).values({
      userId: user.id,
      tokenHash,
      expiresAt: now + 15 * 60 * 1000,
      createdAt: now,
    });

    await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${c.env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: c.env.RESEND_FROM_EMAIL || "FÚTEA <onboarding@resend.dev>",
        to: [email],
        subject: "Código de recuperación de contraseña",
        html: `<p>Hola ${user.fullName},</p><p>Tu código de recuperación es: <strong style="font-size:20px">${code}</strong></p><p>Expira en 15 minutos.</p>`,
      }),
    });
  }

  return c.json({
    ok: true,
    message:
      "Si el correo existe en el sistema, recibirás un código de 6 dígitos en unos segundos.",
  });
});

authRoutes.post("/reset-password", async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const ip = getClientIp(c);
  const rl = await checkRateLimit(db, `reset:${ip}`, 8, 15 * 60 * 1000);
  if (!rl.allowed) {
    return c.json({ error: "Demasiados intentos. Intenta más tarde." }, 429);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = resetSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message ?? "Datos inválidos" },
      400
    );
  }

  const email = parsed.data.email.toLowerCase();
  const user = await db
    .select()
    .from(schema.users)
    .where(eq(schema.users.email, email))
    .get();

  if (!user) {
    return c.json({ error: "Código inválido o expirado" }, 400);
  }

  const now = Date.now();
  const codeHash = await sha256Hex(parsed.data.code);
  const tokenRow = await db
    .select()
    .from(schema.passwordResetTokens)
    .where(
      and(
        eq(schema.passwordResetTokens.userId, user.id),
        eq(schema.passwordResetTokens.tokenHash, codeHash),
        isNull(schema.passwordResetTokens.usedAt),
        gt(schema.passwordResetTokens.expiresAt, now)
      )
    )
    .orderBy(desc(schema.passwordResetTokens.id))
    .limit(1)
    .get();

  if (!tokenRow) {
    return c.json({ error: "Código inválido o expirado" }, 400);
  }

  const newHash = await hashPassword(parsed.data.newPassword);
  await db
    .update(schema.users)
    .set({ passwordHash: newHash, updatedAt: now })
    .where(eq(schema.users.id, user.id));

  await db
    .update(schema.passwordResetTokens)
    .set({ usedAt: now })
    .where(eq(schema.passwordResetTokens.id, tokenRow.id));

  await logAudit(db, {
    organizationId: user.organizationId,
    actorUserId: user.id,
    action: "PASSWORD_RESET_BY_CODE",
    entityType: "user",
    entityId: user.id,
  });

  return c.json({ ok: true });
});

/**
 * Google OAuth 2.0 routes (active when GOOGLE_CLIENT_ID & GOOGLE_CLIENT_SECRET are set).
 */
authRoutes.get("/google", (c) => {
  if (!c.env.GOOGLE_CLIENT_ID || !c.env.GOOGLE_CLIENT_SECRET) {
    return c.json({ error: "Google Login no está configurado" }, 503);
  }

  const url = new URL(c.req.url);
  const redirectUri = `${url.origin}/api/auth/google/callback`;
  const state = crypto.randomUUID();

  setCookie(c, "google_oauth_state", state, {
    httpOnly: true,
    secure: url.protocol === "https:",
    sameSite: "Lax",
    path: "/",
    maxAge: 600,
  });

  const authUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  authUrl.searchParams.set("client_id", c.env.GOOGLE_CLIENT_ID);
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("scope", "openid email profile");
  authUrl.searchParams.set("state", state);

  return c.redirect(authUrl.toString());
});

authRoutes.get("/google/callback", async (c) => {
  if (!c.env.GOOGLE_CLIENT_ID || !c.env.GOOGLE_CLIENT_SECRET || !c.env.JWT_SECRET) {
    return c.redirect("/?auth_error=google_not_configured");
  }

  const url = new URL(c.req.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const storedState = getCookie(c, "google_oauth_state");
  deleteCookie(c, "google_oauth_state", { path: "/" });

  if (!code || !state || !storedState || state !== storedState) {
    return c.redirect("/?auth_error=invalid_state");
  }

  const redirectUri = `${url.origin}/api/auth/google/callback`;
  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: c.env.GOOGLE_CLIENT_ID,
      client_secret: c.env.GOOGLE_CLIENT_SECRET,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    }),
  });

  const tokenData = (await tokenRes.json().catch(() => ({}))) as {
    id_token?: string;
  };
  if (!tokenRes.ok || !tokenData.id_token) {
    return c.redirect("/?auth_error=google_token_failed");
  }

  const infoRes = await fetch(
    `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(tokenData.id_token)}`
  );
  const info = (await infoRes.json().catch(() => ({}))) as {
    sub?: string;
    email?: string;
    email_verified?: string;
    name?: string;
    aud?: string;
  };

  if (
    !infoRes.ok ||
    !info.sub ||
    !info.email ||
    info.email_verified !== "true" ||
    info.aud !== c.env.GOOGLE_CLIENT_ID
  ) {
    return c.redirect("/?auth_error=google_unverified");
  }

  await ensureBootstrapData(c.env);
  const db = drizzle(c.env.DB, { schema });
  const email = info.email.toLowerCase();

  const existingUser = await db
    .select()
    .from(schema.users)
    .where(eq(schema.users.email, email))
    .get();

  if (existingUser) {
    if (!existingUser.isActive) {
      return c.redirect("/?auth_error=inactive");
    }
    if (!existingUser.googleSub) {
      await db
        .update(schema.users)
        .set({ googleSub: info.sub, updatedAt: Date.now() })
        .where(eq(schema.users.id, existingUser.id));
    }

    let clientId: number | undefined;
    if (existingUser.role === "client") {
      const clientRow = await db
        .select({ id: schema.clients.id })
        .from(schema.clients)
        .where(eq(schema.clients.userId, existingUser.id))
        .get();
      clientId = clientRow?.id;
    }

    const token = await signSessionToken(
      {
        id: existingUser.id,
        organizationId: existingUser.organizationId,
        email: existingUser.email,
        role: existingUser.role,
        fullName: existingUser.fullName,
        clientId,
      },
      c.env.JWT_SECRET
    );
    setSessionCookie(c, token);
    return c.redirect("/");
  }

  // New Gmail user -> store short-lived pending cookie and ask for document & phone
  const pendingJwt = await new SignJWT({
    sub: info.sub,
    email,
    name: info.name || email.split("@")[0],
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("10m")
    .sign(new TextEncoder().encode(c.env.JWT_SECRET));

  setCookie(c, "google_pending", pendingJwt, {
    httpOnly: true,
    secure: url.protocol === "https:",
    sameSite: "Lax",
    path: "/",
    maxAge: 600,
  });

  return c.redirect("/?google_complete=1");
});

authRoutes.post("/google/complete", async (c) => {
  const pendingToken = getCookie(c, "google_pending");
  if (!pendingToken || !c.env.JWT_SECRET) {
    return c.json({ error: "Sesión de Google expirada" }, 401);
  }

  let pending: { sub: string; email: string; name: string };
  try {
    const { payload } = await jwtVerify(
      pendingToken,
      new TextEncoder().encode(c.env.JWT_SECRET)
    );
    pending = {
      sub: String(payload.sub),
      email: String(payload.email).toLowerCase(),
      name: String(payload.name),
    };
  } catch {
    return c.json({ error: "Sesión de Google expirada" }, 401);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = googleCompleteSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message ?? "Datos inválidos" },
      400
    );
  }

  const db = drizzle(c.env.DB, { schema });
  const existingDoc = await db
    .select({ id: schema.clients.id })
    .from(schema.clients)
    .where(eq(schema.clients.documentNumber, parsed.data.documentNumber))
    .get();
  if (existingDoc) {
    return c.json(
      { error: "Ya existe un cliente registrado con ese número de documento" },
      409
    );
  }

  const now = Date.now();
  const orgId = 1;
  const clientCode = await generateNextClientCode(db, orgId);
  const randomHash = await hashPassword(crypto.randomUUID());

  const insertedUser = await db
    .insert(schema.users)
    .values({
      organizationId: orgId,
      email: pending.email,
      passwordHash: randomHash,
      googleSub: pending.sub,
      role: "client",
      fullName: pending.name,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    })
    .returning({ id: schema.users.id })
    .get();

  const insertedClient = await db
    .insert(schema.clients)
    .values({
      organizationId: orgId,
      userId: insertedUser.id,
      clientCode,
      fullName: pending.name,
      documentNumber: parsed.data.documentNumber,
      phone: parsed.data.phone,
      email: pending.email,
      enrolledAt: formatBogotaDate(now),
      status: "active",
      previousDebtCop: 0,
      createdAt: now,
      updatedAt: now,
    })
    .returning({ id: schema.clients.id })
    .get();

  deleteCookie(c, "google_pending", { path: "/" });

  const authUser = {
    id: insertedUser.id,
    organizationId: orgId,
    email: pending.email,
    role: "client" as const,
    fullName: pending.name,
    clientId: insertedClient.id,
  };

  const token = await signSessionToken(authUser, c.env.JWT_SECRET);
  setSessionCookie(c, token);

  await logAudit(db, {
    organizationId: orgId,
    actorUserId: insertedUser.id,
    action: "CLIENT_GOOGLE_REGISTERED",
    entityType: "client",
    entityId: insertedClient.id,
    details: { clientCode },
  });

  return c.json({ user: authUser }, 201);
});
