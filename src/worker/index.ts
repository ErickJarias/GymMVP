import { Hono } from "hono";
import type { AppVariables, Env } from "./types";
import { authRoutes } from "./routes/auth";
import { adminClientsRoutes } from "./routes/clients";
import { adminDashboardRoutes } from "./routes/dashboard";
import { adminPaymentsRoutes } from "./routes/payments";
import { adminSchedulesRoutes } from "./routes/schedules";
import { portalRoutes } from "./routes/portal";
import { formatBogotaDateTime } from "@/shared/time";

const app = new Hono<{ Bindings: Env; Variables: AppVariables }>();

app.get("/api/health", (c) => {
  return c.json({
    ok: true,
    service: "mulita-gym",
    bogotaTime: formatBogotaDateTime(Date.now()),
  });
});

app.route("/api/auth", authRoutes);
app.route("/api/admin/clients", adminClientsRoutes);
app.route("/api/admin/dashboard", adminDashboardRoutes);
app.route("/api/admin/payments", adminPaymentsRoutes);
app.route("/api/admin/schedules", adminSchedulesRoutes);
app.route("/api/portal", portalRoutes);

// Fallback to static SPA assets when running in Workers with [assets]
app.all("*", async (c) => {
  if (c.env.ASSETS) {
    return c.env.ASSETS.fetch(c.req.raw);
  }
  return c.text("Not Found", 404);
});

export default app;
