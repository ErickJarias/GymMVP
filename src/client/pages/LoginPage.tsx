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
} from "lucide-react";
import { apiFetch, ApiError, type AuthUser } from "../lib/api";
import { PoweredByFutea } from "../components/PoweredByFutea";

interface LoginPageProps {
  onLoginSuccess: (user: AuthUser) => void;
}

export function LoginPage({ onLoginSuccess }: LoginPageProps) {
  const [mode, setMode] = useState<"login" | "register">(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get("registro") === "1" ? "register" : "login";
  });

  const [fullName, setFullName] = useState("");
  const [documentNumber, setDocumentNumber] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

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
      } else {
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

  return (
    <div className="min-h-screen flex items-center justify-center bg-zinc-950 px-4 py-8 relative overflow-hidden">
      <img
        src="/banner-cafmp.jpg"
        alt=""
        aria-hidden="true"
        className="absolute inset-0 h-full w-full object-cover opacity-25 pointer-events-none"
      />
      <div className="absolute inset-0 bg-gradient-to-b from-zinc-950/75 via-zinc-950/70 to-zinc-950/95 pointer-events-none" />

      <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl p-6 sm:p-8 border border-zinc-800/10 relative z-10">
        <div className="flex flex-col items-center text-center mb-5">
          <div className="h-20 w-20 rounded-2xl bg-black overflow-hidden shadow-lg mb-3 ring-2 ring-emerald-500/40 flex items-center justify-center">
            <img
              src="/logo-cafmp.jpg"
              alt="CAFMP — Centro de Acondicionamiento Físico Mulita Pérez"
              className="h-full w-full object-cover"
            />
          </div>
          <h1 className="text-xl font-extrabold tracking-tight text-zinc-900">
            CAFMP
          </h1>
          <p className="text-[11px] font-bold uppercase tracking-wide text-emerald-700">
            Centro de Acondicionamiento Físico Mulita Pérez
          </p>
        </div>

        {/* Prominent 2-tab switcher */}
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

        {error && (
          <div className="mb-4 flex items-start gap-2.5 rounded-xl bg-red-50 border border-red-200 p-3.5 text-xs text-red-700">
            <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {mode === "register" && (
            <>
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
            </>
          )}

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
            <label
              htmlFor="password"
              className="block text-xs font-bold uppercase tracking-wide text-zinc-600 mb-1"
            >
              Contraseña
            </label>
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

          <button
            type="submit"
            disabled={loading}
            className={`w-full flex items-center justify-center gap-2 rounded-xl disabled:opacity-60 text-white font-bold py-3 px-4 text-sm transition-colors cursor-pointer shadow-md ${
              mode === "register"
                ? "bg-emerald-600 hover:bg-emerald-500"
                : "bg-zinc-950 hover:bg-emerald-600"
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
                : "Crear mi cuenta"}
          </button>
        </form>

        {/* Social Media Links with Brand Icons (no phone number) */}
        <div className="mt-6 pt-4 border-t border-zinc-200 flex items-center justify-center gap-3">
          <a
            href="https://www.facebook.com/search/top?q=COACH%20MULITA"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-zinc-50 hover:bg-blue-50 hover:border-blue-200 px-3 py-2 text-xs font-semibold text-zinc-700 transition-colors"
          >
            <svg className="h-4 w-4 text-[#1877F2]" viewBox="0 0 24 24" fill="currentColor">
              <path d="M22 12c0-5.523-4.477-10-10-10S2 6.477 2 12c0 4.991 3.657 9.128 8.438 9.878v-6.987h-2.54V12h2.54V9.797c0-2.506 1.492-3.89 3.777-3.89 1.094 0 2.238.195 2.238.195v2.46h-1.26c-1.243 0-1.63.771-1.63 1.562V12h2.773l-.443 2.89h-2.33v6.988C18.343 21.128 22 16.991 22 12z" />
            </svg>
            COACH MULITA
          </a>

          <a
            href="https://www.instagram.com/coach.mulitaperez/"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-zinc-50 hover:bg-pink-50 hover:border-pink-200 px-3 py-2 text-xs font-semibold text-zinc-700 transition-colors"
          >
            <svg className="h-4 w-4 text-[#E4405F]" viewBox="0 0 24 24" fill="currentColor">
              <path d="M7.75 2h8.5A5.75 5.75 0 0 1 22 7.75v8.5A5.75 5.75 0 0 1 16.25 22h-8.5A5.75 5.75 0 0 1 2 16.25v-8.5A5.75 5.75 0 0 1 7.75 2zm0 1.75A4 4 0 0 0 3.75 7.75v8.5a4 4 0 0 0 4 4h8.5a4 4 0 0 0 4-4v-8.5a4 4 0 0 0-4-4h-8.5zm8.75 2a1.25 1.25 0 1 1 0 2.5 1.25 1.25 0 0 1 0-2.5zM12 7a5 5 0 1 1 0 10 5 5 0 0 1 0-10zm0 1.75a3.25 3.25 0 1 0 0 6.5 3.25 3.25 0 0 0 0-6.5z" />
            </svg>
            @coach.mulitaperez
          </a>
        </div>

        <div className="mt-4">
          <PoweredByFutea />
        </div>
      </div>
    </div>
  );
}
