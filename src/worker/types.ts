export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  JWT_SECRET: string;
  ADMIN_SEED_EMAIL?: string;
  ADMIN_SEED_PASSWORD?: string;
}

export interface AuthUser {
  id: number;
  email: string;
  role: "admin" | "client";
  fullName: string;
  clientId?: number;
}

export interface AppVariables {
  user: AuthUser;
}
