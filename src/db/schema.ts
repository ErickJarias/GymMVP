import {
  sqliteTable,
  integer,
  text,
  index,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

export const users = sqliteTable(
  "users",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    email: text("email").notNull().unique(),
    passwordHash: text("password_hash").notNull(),
    role: text("role", { enum: ["admin", "client"] }).notNull(),
    fullName: text("full_name").notNull(),
    isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [index("idx_users_role").on(table.role)]
);

export const clients = sqliteTable(
  "clients",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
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
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [
    index("idx_clients_full_name").on(table.fullName),
    index("idx_clients_status").on(table.status),
  ]
);

export const memberships = sqliteTable(
  "memberships",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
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
  (table) => [index("idx_memberships_client_expires").on(table.clientId, table.expiresAt)]
);

export const payments = sqliteTable(
  "payments",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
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
  ]
);

export const classSchedules = sqliteTable("class_schedules", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  daysOfWeek: text("days_of_week").notNull(), // JSON array e.g. [1,2,3,4,5]
  startTime: text("start_time").notNull(), // HH:mm
  endTime: text("end_time").notNull(), // HH:mm
  maxCapacity: integer("max_capacity").notNull(),
  isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export const classSessions = sqliteTable(
  "class_sessions",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    scheduleId: integer("schedule_id")
      .notNull()
      .references(() => classSchedules.id, { onDelete: "cascade" }),
    className: text("class_name").notNull(),
    sessionDate: text("session_date").notNull(), // YYYY-MM-DD (America/Bogota)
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
    uniqueIndex("uq_session_schedule_date").on(table.scheduleId, table.sessionDate),
    index("idx_sessions_date_starts").on(table.sessionDate, table.startsAt),
  ]
);

export const reservations = sqliteTable(
  "reservations",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    sessionId: integer("session_id")
      .notNull()
      .references(() => classSessions.id, { onDelete: "cascade" }),
    clientId: integer("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "cascade" }),
    status: text("status", { enum: ["confirmed", "cancelled"] })
      .notNull()
      .default("confirmed"),
    reservedAt: integer("reserved_at").notNull(),
    cancelledAt: integer("cancelled_at"),
    cancelledByUserId: integer("cancelled_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    cancellationReason: text("cancellation_reason"),
  },
  (table) => [
    index("idx_reservations_session_status").on(table.sessionId, table.status),
    index("idx_reservations_client_status").on(table.clientId, table.status),
  ]
);

export const auditLogs = sqliteTable(
  "audit_logs",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    actorUserId: integer("actor_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id").notNull(),
    details: text("details"),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [index("idx_audit_logs_created").on(table.createdAt)]
);

export const appSettings = sqliteTable("app_settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: integer("updated_at").notNull(),
});
