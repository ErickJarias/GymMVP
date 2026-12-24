export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  JWT_SECRET: string;
  ADMIN_SEED_EMAIL?: string;
  ADMIN_SEED_PASSWORD?: string;
  RESEND_API_KEY?: string;
  RESEND_FROM_EMAIL?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
}

export interface AuthUser {
  id: number;
  organizationId: number;
  email: string;
  role: "admin" | "client";
  fullName: string;
  clientId?: number;
}

export interface AppVariables {
  user: AuthUser;
}
