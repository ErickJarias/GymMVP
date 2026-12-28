import { Hono } from "hono";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "@/db/schema";
import type { AppVariables, Env } from "./types";
import { authRoutes } from "./routes/auth";
import { adminClientsRoutes } from "./routes/clients";
import { adminDashboardRoutes } from "./routes/dashboard";
import { adminPaymentsRoutes } from "./routes/payments";
import { adminSchedulesRoutes } from "./routes/schedules";
import { adminSettingsRoutes } from "./routes/settings";
import { adminEvaluationsRoutes } from "./routes/evaluations";
import { portalRoutes } from "./routes/portal";
import { ensureBootstrapData } from "./lib/auth";
import { formatBogotaDateTime } from "@/shared/time";

const app = new Hono<{ Bindings: Env; Variables: AppVariables }>();

app.get("/api/health", (c) => {
  return c.json({
    ok: true,
    service: "mulita-gym",
    bogotaTime: formatBogotaDateTime(Date.now()),
  });
});

app.get("/api/public/org", async (c) => {
  await ensureBootstrapData(c.env);
  const db = drizzle(c.env.DB, { schema });
  const org = await db
    .select({
      id: schema.organizations.id,
      slug: schema.organizations.slug,
      name: schema.organizations.name,
      subtitle: schema.organizations.subtitle,
      logoUrl: schema.organizations.logoUrl,
      bannerUrl: schema.organizations.bannerUrl,
      facebookUrl: schema.organizations.facebookUrl,
      facebookLabel: schema.organizations.facebookLabel,
      instagramUrl: schema.organizations.instagramUrl,
      instagramLabel: schema.organizations.instagramLabel,
    })
    .from(schema.organizations)
    .where(eq(schema.organizations.id, 1))
    .get();

  return c.json({
    organization: org ?? {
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
    },
    capabilities: {
      googleLoginEnabled: Boolean(
        c.env.GOOGLE_CLIENT_ID && c.env.GOOGLE_CLIENT_SECRET
      ),
      emailResetEnabled: Boolean(c.env.RESEND_API_KEY),
    },
  });
});

app.route("/api/auth", authRoutes);
app.route("/api/admin/clients", adminClientsRoutes);
app.route("/api/admin/dashboard", adminDashboardRoutes);
app.route("/api/admin/payments", adminPaymentsRoutes);
app.route("/api/admin/schedules", adminSchedulesRoutes);
app.route("/api/admin/settings", adminSettingsRoutes);
app.route("/api/admin/evaluations", adminEvaluationsRoutes);
app.route("/api/portal", portalRoutes);

// Fallback to static SPA assets when running in Workers with [assets]
app.all("*", async (c) => {
  if (c.env.ASSETS) {
    return c.env.ASSETS.fetch(c.req.raw);
  }
  return c.text("Not Found", 404);
});

export default app;
