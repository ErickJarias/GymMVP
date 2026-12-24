import { useState, type FormEvent } from "react";
import {
  Lock,
  Mail,
  AlertCircle,
  Loader2,
  User,
  Phone,
  IdCard,
  UserPlus,
  CheckCircle2,
  X,
} from "lucide-react";
import {
  apiFetch,
  ApiError,
  type AuthUser,
  type OrgCapabilities,
  type PublicOrgInfo,
} from "../lib/api";
import { PoweredByFutea } from "../components/PoweredByFutea";

interface LoginPageProps {
  org: PublicOrgInfo;
  capabilities: OrgCapabilities;
  onLoginSuccess: (user: AuthUser) => void;
}

export function LoginPage({
  org,
  capabilities,
  onLoginSuccess,
}: LoginPageProps) {
  const [mode, setMode] = useState<"login" | "register" | "google_complete">(
    () => {
      const params = new URLSearchParams(window.location.search);
      if (params.get("google_complete") === "1") return "google_complete";
      return params.get("registro") === "1" ? "register" : "login";
    }
  );

  const [fullName, setFullName] = useState("");
  const [documentNumber, setDocumentNumber] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    const err = params.get("auth_error");
    if (err === "inactive") return "Tu cuenta se encuentra inactiva.";
    if (err) return "No se pudo completar el inicio con Google. Intenta de nuevo.";
    return null;
  });
  const [loading, setLoading] = useState(false);

  // Forgot password modal state
  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotStep, setForgotStep] = useState<"email" | "code">("email");
  const [forgotEmail, setForgotEmail] = useState("");
  const [resetCode, setResetCode] = useState("");
  const [resetNewPass, setResetNewPass] = useState("");
  const [forgotMsg, setForgotMsg] = useState<string | null>(null);
  const [forgotErr, setForgotErr] = useState<string | null>(null);
  const [forgotLoading, setForgotLoading] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (mode === "login") {
        const res = await apiFetch<{ user: AuthUser }>("/api/auth/login", {
          method: "POST",
          body: JSON.stringify({ email, password }),
        });
        onLoginSuccess(res.user);
      } else if (mode === "register") {
        const res = await apiFetch<{ user: AuthUser }>("/api/auth/register", {
          method: "POST",
          body: JSON.stringify({
            fullName,
            documentNumber,
            phone,
            email,
            password,
          }),
        });
        onLoginSuccess(res.user);
      } else {
        const res = await apiFetch<{ user: AuthUser }>(
          "/api/auth/google/complete",
          {
            method: "POST",
            body: JSON.stringify({ documentNumber, phone }),
          }
        );
        window.history.replaceState({}, "", "/");
        onLoginSuccess(res.user);
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError("No se pudo conectar con el servidor");
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleSendResetCode(e: FormEvent) {
    e.preventDefault();
    setForgotErr(null);
    setForgotMsg(null);
    setForgotLoading(true);
    try {
      const res = await apiFetch<{ message: string }>(
        "/api/auth/forgot-password",
        {
          method: "POST",
          body: JSON.stringify({ email: forgotEmail }),
        }
      );
      setForgotMsg(res.message);
      setForgotStep("code");
    } catch (err) {
      setForgotErr(
        err instanceof ApiError
          ? err.message
          : "No se pudo enviar el código de recuperación"
      );
    } finally {
      setForgotLoading(false);
    }
  }

  async function handleResetWithCode(e: FormEvent) {
    e.preventDefault();
    setForgotErr(null);
    setForgotLoading(true);
    try {
      await apiFetch("/api/auth/reset-password", {
        method: "POST",
        body: JSON.stringify({
          email: forgotEmail,
          code: resetCode,
          newPassword: resetNewPass,
        }),
      });
      setForgotMsg("¡Contraseña actualizada! Ya puedes iniciar sesión.");
      setTimeout(() => {
        setForgotOpen(false);
        setForgotStep("email");
        setForgotMsg(null);
      }, 1500);
    } catch (err) {
      setForgotErr(
        err instanceof ApiError ? err.message : "Código inválido o expirado"
      );
    } finally {
      setForgotLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-zinc-950 px-4 py-8 relative overflow-hidden">
      <img
        src={org.bannerUrl}
        alt=""
        aria-hidden="true"
        className="absolute inset-0 h-full w-full object-cover opacity-25 pointer-events-none"
      />
      <div className="absolute inset-0 bg-gradient-to-b from-zinc-950/75 via-zinc-950/70 to-zinc-950/95 pointer-events-none" />

      <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl p-6 sm:p-8 border border-zinc-800/10 relative z-10">
        <div className="flex flex-col items-center text-center mb-5">
          <div className="h-20 w-20 rounded-2xl bg-black overflow-hidden shadow-lg mb-3 ring-2 ring-emerald-500/40 flex items-center justify-center">
            <img
              src={org.logoUrl}
              alt={`${org.name} — ${org.subtitle}`}
              className="h-full w-full object-cover"
            />
          </div>
          <h1 className="text-xl font-extrabold tracking-tight text-zinc-900">
            {org.name}
          </h1>
          {org.subtitle && (
            <p className="text-[11px] font-bold uppercase tracking-wide text-emerald-700">
              {org.subtitle}
            </p>
          )}
        </div>

        {mode !== "google_complete" && (
          <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-zinc-100 p-1.5 mb-5">
            <button
              type="button"
              onClick={() => {
                setError(null);
                setMode("login");
              }}
              className={`py-2.5 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                mode === "login"
                  ? "bg-zinc-950 text-white shadow-sm"
                  : "text-zinc-600 hover:text-zinc-900"
              }`}
            >
              Iniciar sesión
            </button>
            <button
              type="button"
              onClick={() => {
                setError(null);
                setMode("register");
              }}
              className={`py-2.5 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                mode === "register"
                  ? "bg-emerald-600 text-white shadow-sm"
                  : "text-emerald-700 hover:bg-emerald-50"
              }`}
            >
              <UserPlus className="h-3.5 w-3.5" />
              Registrarme
            </button>
          </div>
        )}

        {mode === "google_complete" && (
          <div className="mb-4 rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-900">
            <strong>¡Casi listo!</strong> Completa tu documento y WhatsApp para
            terminar tu registro en {org.name}.
          </div>
        )}

        {error && (
          <div className="mb-4 flex items-start gap-2.5 rounded-xl bg-red-50 border border-red-200 p-3.5 text-xs text-red-700">
            <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {mode === "register" && (
            <div>
              <label className="block text-xs font-bold uppercase tracking-wide text-zinc-600 mb-1">
                Nombre completo
              </label>
              <div className="relative">
                <User className="h-4 w-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Tu nombre y apellido"
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-zinc-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            </div>
          )}

          {(mode === "register" || mode === "google_complete") && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wide text-zinc-600 mb-1">
                  Documento
                </label>
                <div className="relative">
                  <IdCard className="h-4 w-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    value={documentNumber}
                    onChange={(e) => setDocumentNumber(e.target.value)}
                    placeholder="Cédula"
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-zinc-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold uppercase tracking-wide text-zinc-600 mb-1">
                  WhatsApp
                </label>
                <div className="relative">
                  <Phone className="h-4 w-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="3001234567"
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-zinc-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>
            </div>
          )}

          {mode !== "google_complete" && (
            <>
              <div>
                <label
                  htmlFor="email"
                  className="block text-xs font-bold uppercase tracking-wide text-zinc-600 mb-1"
                >
                  Correo electrónico
                </label>
                <div className="relative">
                  <Mail className="h-4 w-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="tu@correo.com"
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-zinc-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label
                    htmlFor="password"
                    className="block text-xs font-bold uppercase tracking-wide text-zinc-600"
                  >
                    Contraseña
                  </label>
                  {mode === "login" && (
                    <button
                      type="button"
                      onClick={() => {
                        setForgotErr(null);
                        setForgotMsg(null);
                        setForgotStep("email");
                        setForgotEmail(email);
                        setForgotOpen(true);
                      }}
                      className="text-[11px] font-semibold text-emerald-700 hover:underline cursor-pointer"
                    >
                      ¿Olvidaste tu contraseña?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="h-4 w-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="password"
                    type="password"
                    required
                    minLength={mode === "register" ? 6 : 1}
                    autoComplete={
                      mode === "login" ? "current-password" : "new-password"
                    }
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Mínimo 6 caracteres"
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-zinc-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500"
                  />
                </div>
              </div>
            </>
          )}

          <button
            type="submit"
            disabled={loading}
            className={`w-full flex items-center justify-center gap-2 rounded-xl disabled:opacity-60 text-white font-bold py-3 px-4 text-sm transition-colors cursor-pointer shadow-md ${
              mode === "login"
                ? "bg-zinc-950 hover:bg-emerald-600"
                : "bg-emerald-600 hover:bg-emerald-500"
            }`}
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : mode === "register" ? (
              <UserPlus className="h-4 w-4" />
            ) : null}
            {loading
              ? "Procesando..."
              : mode === "login"
                ? "Iniciar sesión"
                : mode === "register"
                  ? "Crear mi cuenta"
                  : "Completar registro"}
          </button>
        </form>

        {capabilities.googleLoginEnabled && mode !== "google_complete" && (
          <div className="mt-3">
            <a
              href="/api/auth/google"
              className="w-full flex items-center justify-center gap-2 rounded-xl border border-zinc-300 bg-white hover:bg-zinc-50 py-2.5 px-4 text-xs font-bold text-zinc-800 transition-colors"
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24">
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                />
              </svg>
              Continuar con Google
            </a>
          </div>
        )}

        {/* Social Media Links with Brand Icons */}
        {(org.facebookUrl || org.instagramUrl) && (
          <div className="mt-6 pt-4 border-t border-zinc-200 flex items-center justify-center gap-3">
            {org.facebookUrl && (
              <a
                href={org.facebookUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-zinc-50 hover:bg-blue-50 hover:border-blue-200 px-3 py-2 text-xs font-semibold text-zinc-700 transition-colors"
              >
                <svg
                  className="h-4 w-4 text-[#1877F2]"
                  viewBox="0 0 24 24"
                  fill="currentColor"
                >
                  <path d="M22 12c0-5.523-4.477-10-10-10S2 6.477 2 12c0 4.991 3.657 9.128 8.438 9.878v-6.987h-2.54V12h2.54V9.797c0-2.506 1.492-3.89 3.777-3.89 1.094 0 2.238.195 2.238.195v2.46h-1.26c-1.243 0-1.63.771-1.63 1.562V12h2.773l-.443 2.89h-2.33v6.988C18.343 21.128 22 16.991 22 12z" />
                </svg>
                {org.facebookLabel || "Facebook"}
              </a>
            )}

            {org.instagramUrl && (
              <a
                href={org.instagramUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-zinc-50 hover:bg-pink-50 hover:border-pink-200 px-3 py-2 text-xs font-semibold text-zinc-700 transition-colors"
              >
                <svg
                  className="h-4 w-4 text-[#E4405F]"
                  viewBox="0 0 24 24"
                  fill="currentColor"
                >
                  <path d="M7.75 2h8.5A5.75 5.75 0 0 1 22 7.75v8.5A5.75 5.75 0 0 1 16.25 22h-8.5A5.75 5.75 0 0 1 2 16.25v-8.5A5.75 5.75 0 0 1 7.75 2zm0 1.75A4 4 0 0 0 3.75 7.75v8.5a4 4 0 0 0 4 4h8.5a4 4 0 0 0 4-4v-8.5a4 4 0 0 0-4-4h-8.5zm8.75 2a1.25 1.25 0 1 1 0 2.5 1.25 1.25 0 0 1 0-2.5zM12 7a5 5 0 1 1 0 10 5 5 0 0 1 0-10zm0 1.75a3.25 3.25 0 1 0 0 6.5 3.25 3.25 0 0 0 0-6.5z" />
                </svg>
                {org.instagramLabel || "Instagram"}
              </a>
            )}
          </div>
        )}

        <div className="mt-4">
          <PoweredByFutea />
        </div>
      </div>

      {/* Forgot Password Modal */}
      {forgotOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
          <div className="w-full max-w-sm rounded-3xl bg-white shadow-xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">
                Recuperar contraseña
              </h2>
              <button
                onClick={() => setForgotOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-5 space-y-3.5">
              {!capabilities.emailResetEnabled ? (
                <div className="space-y-3 text-xs text-slate-600">
                  <p>
                    El envío automático de códigos por correo aún no está
                    habilitado en este servidor.
                  </p>
                  <p>
                    Si ingresaste con tu correo y olvidaste tu clave, solicita
                    al entrenador que la restablezca temporalmente.
                  </p>
                  <button
                    type="button"
                    onClick={() => setForgotOpen(false)}
                    className="w-full rounded-xl bg-zinc-950 text-white font-bold py-2.5 text-xs cursor-pointer"
                  >
                    Entendido
                  </button>
                </div>
              ) : (
                <>
                  {forgotErr && (
                    <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-red-700">
                      {forgotErr}
                    </div>
                  )}
                  {forgotMsg && (
                    <div className="flex items-start gap-2 rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-800">
                      <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                      <span>{forgotMsg}</span>
                    </div>
                  )}

                  {forgotStep === "email" ? (
                    <form onSubmit={handleSendResetCode} className="space-y-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Correo registrado *
                        </label>
                        <input
                          type="email"
                          required
                          value={forgotEmail}
                          onChange={(e) => setForgotEmail(e.target.value)}
                          placeholder="tu@correo.com"
                          className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={forgotLoading}
                        className="w-full rounded-xl bg-zinc-950 hover:bg-emerald-600 text-white font-bold py-2.5 text-xs cursor-pointer"
                      >
                        {forgotLoading
                          ? "Enviando..."
                          : "Enviar código al correo"}
                      </button>
                    </form>
                  ) : (
                    <form onSubmit={handleResetWithCode} className="space-y-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Código de 6 dígitos *
                        </label>
                        <input
                          type="text"
                          required
                          maxLength={6}
                          value={resetCode}
                          onChange={(e) => setResetCode(e.target.value)}
                          placeholder="123456"
                          className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm tracking-widest text-center font-bold"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Nueva contraseña *
                        </label>
                        <input
                          type="password"
                          required
                          minLength={6}
                          value={resetNewPass}
                          onChange={(e) => setResetNewPass(e.target.value)}
                          placeholder="Mínimo 6 caracteres"
                          className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={forgotLoading}
                        className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-2.5 text-xs cursor-pointer"
                      >
                        {forgotLoading
                          ? "Actualizando..."
                          : "Restablecer contraseña"}
                      </button>
                    </form>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
