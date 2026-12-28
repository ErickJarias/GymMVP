import {
  sqliteTable,
  integer,
  real,
  text,
  index,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

export const organizations = sqliteTable("organizations", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  subtitle: text("subtitle").notNull().default(""),
  logoUrl: text("logo_url").notNull().default("/logo-cafmp.jpg"),
  bannerUrl: text("banner_url").notNull().default("/banner-cafmp.jpg"),
  facebookUrl: text("facebook_url").notNull().default(""),
  facebookLabel: text("facebook_label").notNull().default(""),
  instagramUrl: text("instagram_url").notNull().default(""),
  instagramLabel: text("instagram_label").notNull().default(""),
  isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export const users = sqliteTable(
  "users",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    organizationId: integer("organization_id")
      .notNull()
      .default(1)
      .references(() => organizations.id, { onDelete: "cascade" }),
    email: text("email").notNull().unique(),
    passwordHash: text("password_hash").notNull(),
    googleSub: text("google_sub"),
    role: text("role", { enum: ["admin", "client"] }).notNull(),
    fullName: text("full_name").notNull(),
    isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [
    index("idx_users_role").on(table.role),
    index("idx_users_org").on(table.organizationId),
  ]
);

export const clients = sqliteTable(
  "clients",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    organizationId: integer("organization_id")
      .notNull()
      .default(1)
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId: integer("user_id")
      .notNull()
      .unique()
      .references(() => users.id, { onDelete: "cascade" }),
    clientCode: text("client_code").notNull().unique(),
    fullName: text("full_name").notNull(),
    documentNumber: text("document_number").notNull().unique(),
    phone: text("phone").notNull(),
    email: text("email").notNull().unique(),
    enrolledAt: text("enrolled_at").notNull(),
    status: text("status", { enum: ["active", "inactive"] })
      .notNull()
      .default("active"),
    previousDebtCop: integer("previous_debt_cop").notNull().default(0),
    debtNote: text("debt_note"),
    birthDate: text("birth_date"),
    gender: text("gender", { enum: ["M", "F", "other"] }),
    fitnessGoal: text("fitness_goal"),
    emergencyContact: text("emergency_contact"),
    archivedAt: integer("archived_at"),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [
    index("idx_clients_full_name").on(table.fullName),
    index("idx_clients_status").on(table.status),
    index("idx_clients_org_status").on(table.organizationId, table.status),
  ]
);

export const memberships = sqliteTable(
  "memberships",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    organizationId: integer("organization_id")
      .notNull()
      .default(1)
      .references(() => organizations.id, { onDelete: "cascade" }),
    clientId: integer("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "cascade" }),
    startsAt: integer("starts_at").notNull(),
    expiresAt: integer("expires_at").notNull(),
    status: text("status", { enum: ["active", "expired"] })
      .notNull()
      .default("active"),
    paymentId: integer("payment_id"),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [
    index("idx_memberships_client_expires").on(table.clientId, table.expiresAt),
    index("idx_memberships_org").on(table.organizationId),
  ]
);

export const payments = sqliteTable(
  "payments",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    organizationId: integer("organization_id")
      .notNull()
      .default(1)
      .references(() => organizations.id, { onDelete: "cascade" }),
    clientId: integer("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "restrict" }),
    amountCop: integer("amount_cop").notNull(),
    paymentMethod: text("payment_method", {
      enum: ["efectivo", "nequi", "daviplata", "transferencia", "otros"],
    }).notNull(),
    paidAt: integer("paid_at").notNull(),
    periodStart: integer("period_start").notNull(),
    periodEnd: integer("period_end").notNull(),
    confirmedByUserId: integer("confirmed_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    idempotencyKey: text("idempotency_key").notNull().unique(),
    notes: text("notes"),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [
    index("idx_payments_client").on(table.clientId),
    index("idx_payments_paid_at").on(table.paidAt),
    index("idx_payments_org_paid").on(table.organizationId, table.paidAt),
  ]
);

export const classSchedules = sqliteTable(
  "class_schedules",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    organizationId: integer("organization_id")
      .notNull()
      .default(1)
      .references(() => organizations.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    daysOfWeek: text("days_of_week").notNull(),
    startTime: text("start_time").notNull(),
    endTime: text("end_time").notNull(),
    maxCapacity: integer("max_capacity").notNull(),
    isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [index("idx_schedules_org").on(table.organizationId)]
);

export const classSessions = sqliteTable(
  "class_sessions",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    organizationId: integer("organization_id")
      .notNull()
      .default(1)
      .references(() => organizations.id, { onDelete: "cascade" }),
    scheduleId: integer("schedule_id")
      .notNull()
      .references(() => classSchedules.id, { onDelete: "cascade" }),
    className: text("class_name").notNull(),
    sessionDate: text("session_date").notNull(),
    startTime: text("start_time").notNull(),
    endTime: text("end_time").notNull(),
    startsAt: integer("starts_at").notNull(),
    endsAt: integer("ends_at").notNull(),
    maxCapacity: integer("max_capacity").notNull(),
    bookedCount: integer("booked_count").notNull().default(0),
    status: text("status", { enum: ["scheduled", "cancelled"] })
      .notNull()
      .default("scheduled"),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [
    uniqueIndex("uq_session_schedule_date").on(
      table.scheduleId,
      table.sessionDate
    ),
    index("idx_sessions_date_starts").on(table.sessionDate, table.startsAt),
    index("idx_sessions_org_date").on(table.organizationId, table.sessionDate),
  ]
);

export const reservations = sqliteTable(
  "reservations",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    organizationId: integer("organization_id")
      .notNull()
      .default(1)
      .references(() => organizations.id, { onDelete: "cascade" }),
    sessionId: integer("session_id")
      .notNull()
      .references(() => classSessions.id, { onDelete: "cascade" }),
    clientId: integer("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "cascade" }),
    status: text("status", { enum: ["confirmed", "cancelled"] })
      .notNull()
      .default("confirmed"),
    attended: integer("attended", { mode: "boolean" }).notNull().default(false),
    reservedAt: integer("reserved_at").notNull(),
    cancelledAt: integer("cancelled_at"),
    cancelledByUserId: integer("cancelled_by_user_id").references(
      () => users.id,
      { onDelete: "set null" }
    ),
    cancellationReason: text("cancellation_reason"),
  },
  (table) => [
    index("idx_reservations_session_status").on(table.sessionId, table.status),
    index("idx_reservations_client_status").on(table.clientId, table.status),
    index("idx_reservations_org").on(table.organizationId),
  ]
);

export const auditLogs = sqliteTable(
  "audit_logs",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    organizationId: integer("organization_id")
      .notNull()
      .default(1)
      .references(() => organizations.id, { onDelete: "cascade" }),
    actorUserId: integer("actor_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id").notNull(),
    details: text("details"),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [
    index("idx_audit_logs_created").on(table.createdAt),
    index("idx_audit_logs_org").on(table.organizationId),
  ]
);

export const appSettings = sqliteTable("app_settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export const organizationSettings = sqliteTable(
  "organization_settings",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    organizationId: integer("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    value: text("value").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("uq_org_settings_key").on(table.organizationId, table.key),
  ]
);

export const rateLimits = sqliteTable("rate_limits", {
  key: text("key").primaryKey(),
  count: integer("count").notNull(),
  resetAt: integer("reset_at").notNull(),
});

export const passwordResetTokens = sqliteTable(
  "password_reset_tokens",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull(),
    expiresAt: integer("expires_at").notNull(),
    usedAt: integer("used_at"),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [index("idx_reset_tokens_user").on(table.userId)]
);

export const physicalEvaluations = sqliteTable(
  "physical_evaluations",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    organizationId: integer("organization_id")
      .notNull()
      .default(1)
      .references(() => organizations.id, { onDelete: "cascade" }),
    clientId: integer("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "cascade" }),
    evaluatorUserId: integer("evaluator_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    evaluatedAt: text("evaluated_at").notNull(), // YYYY-MM-DD (America/Bogota)
    weightKg: real("weight_kg"),
    heightCm: real("height_cm"),
    chestCm: real("chest_cm"),
    waistCm: real("waist_cm"),
    hipCm: real("hip_cm"),
    armCm: real("arm_cm"),
    thighCm: real("thigh_cm"),
    bodyFatPct: real("body_fat_pct"),
    notes: text("notes"),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [
    index("idx_evaluations_client_date").on(table.clientId, table.evaluatedAt),
    index("idx_evaluations_org").on(table.organizationId),
  ]
);
