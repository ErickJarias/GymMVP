export interface AuthUser {
  id: number;
  organizationId: number;
  email: string;
  role: "admin" | "client";
  fullName: string;
  clientId?: number;
}

export interface PublicOrgInfo {
  id: number;
  slug: string;
  name: string;
  subtitle: string;
  logoUrl: string;
  bannerUrl: string;
  facebookUrl: string;
  facebookLabel: string;
  instagramUrl: string;
  instagramLabel: string;
}

export interface OrgCapabilities {
  googleLoginEnabled: boolean;
  emailResetEnabled: boolean;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const res = await fetch(path, {
    ...options,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(options.headers ?? {}),
    },
  });

  const data = (await res.json().catch(() => ({}))) as {
    error?: string;
  } & T;

  if (!res.ok) {
    throw new ApiError(data.error || "Error en la solicitud", res.status);
  }

  return data;
}
