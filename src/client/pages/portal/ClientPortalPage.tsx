import { useEffect, useState } from "react";
import {
  Dumbbell,
  LogOut,
  CalendarDays,
  Home,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  XCircle,
  MessageCircle,
  Download,
  Flame,
  KeyRound,
  Sparkles,
  Smartphone,
  X,
  Activity,
} from "lucide-react";
import {
  apiFetch,
  ApiError,
  type AuthUser,
  type PublicOrgInfo,
} from "../../lib/api";
import { formatCop, formatDateBogota } from "../../lib/format";
import { buildWhatsAppUrl } from "../../lib/whatsapp";
import { getTodayTip } from "../../lib/tips";
import { ChangePasswordModal } from "../../components/ChangePasswordModal";
import { ClientProgressTab } from "../../components/ClientProgressTab";
import { PoweredByFutea } from "../../components/PoweredByFutea";
import {
  MembershipBadge,
  type LogicalMembershipState,
} from "../../components/StatusBadge";
import {
  addDaysMs,
  DAY_MS,
  formatBogotaDate,
  getBogotaDayOfWeek,
  MEMBERSHIP_DAYS,
} from "@/shared/time";

interface PortalSummary {
  client: {
    id: number;
    clientCode: string;
    fullName: string;
    status: "active" | "inactive";
    enrolledAt: string;
    previousDebtCop?: number;
    debtNote?: string | null;
  };
  membership: {
    logicalState: LogicalMembershipState;
    startsAt: number | null;
    expiresAt: number | null;
  };
  cancellationHoursBefore: number;
  gymWhatsapp?: string;
  upcomingReservations: {
    id: number;
    sessionId: number;
    reservedAt: number;
    className: string;
    sessionDate: string;
    startTime: string;
    endTime: string;
    startsAt: number;
    endsAt: number;
  }[];
}

interface PortalSession {
  id: number;
  className: string;
  sessionDate: string;
  startTime: string;
  endTime: string;
  startsAt: number;
  endsAt: number;
  maxCapacity: number;
  bookedCount: number;
  availableSpots: number;
  isBookedByMe: boolean;
  myReservationId: number | null;
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const WEEKDAY_SHORT = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];

function buildWeekDays(): { dateStr: string; label: string; dayNum: string }[] {
  const now = Date.now();
  const days = [];
  for (let i = 0; i < 7; i++) {
    const dateStr = formatBogotaDate(addDaysMs(now, i));
    const dow = getBogotaDayOfWeek(dateStr);
    const dayNum = dateStr.split("-")[2];
    days.push({
      dateStr,
      label: i === 0 ? "Hoy" : WEEKDAY_SHORT[dow],
      dayNum,
    });
  }
  return days;
}

interface ClientPortalPageProps {
  user: AuthUser;
  org: PublicOrgInfo;
  onLogout: () => void;
}

export function ClientPortalPage({
  user,
  org,
  onLogout,
}: ClientPortalPageProps) {
  const [tab, setTab] = useState<"home" | "classes" | "progress">("home");
  const [summary, setSummary] = useState<PortalSummary | null>(null);
  const [sessions, setSessions] = useState<PortalSession[]>([]);
  const [selectedDate, setSelectedDate] = useState(() =>
    formatBogotaDate(Date.now())
  );
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [installModalOpen, setInstallModalOpen] = useState(false);
  const [isStandalone] = useState(() =>
    typeof window !== "undefined"
      ? window.matchMedia("(display-mode: standalone)").matches
      : false
  );
  const [installPrompt, setInstallPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const weekDays = buildWeekDays();

  useEffect(() => {
    function onBeforeInstall(e: Event) {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    }
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    return () =>
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
  }, []);

  async function handleInstallApp() {
    if (installPrompt) {
      await installPrompt.prompt();
      const res = await installPrompt.userChoice;
      if (res.outcome === "accepted") {
        setInstallPrompt(null);
      }
      return;
    }
    setInstallModalOpen(true);
  }

  async function loadPortalData() {
    setLoading(true);
    try {
      const [sumRes, sessRes] = await Promise.all([
        apiFetch<PortalSummary>("/api/portal/summary"),
        apiFetch<{ sessions: PortalSession[] }>("/api/portal/sessions"),
      ]);
      setSummary(sumRes);
      setSessions(sessRes.sessions);
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Error cargando tu portal",
      });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadPortalData();
  }, []);

  async function handleBook(sessionId: number) {
    setFeedback(null);
    setBusyId(sessionId);
    try {
      await apiFetch("/api/portal/reservations", {
        method: "POST",
        body: JSON.stringify({ sessionId }),
      });
      setFeedback({
        type: "success",
        text: "¡Reserva confirmada! Nos vemos en clase.",
      });
      await loadPortalData();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof ApiError ? err.message : "No se pudo reservar",
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleCancel(reservationId: number) {
    setFeedback(null);
    setBusyId(reservationId);
    try {
      await apiFetch(`/api/portal/reservations/${reservationId}/cancel`, {
        method: "POST",
      });
      setFeedback({
        type: "success",
        text: "Reserva cancelada y cupo liberado.",
      });
      await loadPortalData();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof ApiError ? err.message : "No se pudo cancelar",
      });
    } finally {
      setBusyId(null);
    }
  }

  const membershipState = summary?.membership.logicalState ?? "VENCIDA";
  const isMembershipActive = membershipState === "ACTIVA";
  const nowMs = Date.now();
  const expiresAt = summary?.membership.expiresAt ?? null;
  const daysRemaining =
    isMembershipActive && expiresAt
      ? Math.max(0, Math.ceil((expiresAt - nowMs) / DAY_MS))
      : 0;
  const progressPct = Math.min(
    100,
    Math.round((daysRemaining / MEMBERSHIP_DAYS) * 100)
  );
  const expiringSoon = isMembershipActive && daysRemaining <= 5;

  const gymWaUrl = summary?.gymWhatsapp
    ? buildWhatsAppUrl(
        summary.gymWhatsapp,
        `Hola, soy ${summary.client.fullName} (${summary.client.clientCode}) y quiero renovar mi mensualidad en MulitaGym.`
      )
    : null;

  const daySessions = sessions.filter((s) => s.sessionDate === selectedDate);
  const minNoticeMs = (summary?.cancellationHoursBefore ?? 2) * 3600 * 1000;

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col pb-20 sm:pb-8 overflow-x-hidden">
      {/* Sporty Dark Header */}
      <header className="bg-zinc-950 text-white px-3 sm:px-4 h-16 flex items-center justify-between gap-2 sticky top-0 z-30 shadow-md">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <img
            src={org.logoUrl}
            alt={org.name}
            className="h-9 w-9 rounded-xl object-cover ring-1 ring-emerald-500/50 bg-black shrink-0"
          />
          <div className="min-w-0">
            <span className="font-extrabold tracking-tight block leading-none truncate">
              {org.name}
            </span>
            <span className="text-[11px] text-emerald-400 font-semibold block truncate">
              {summary?.client.clientCode ?? "Atleta"}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <div className="hidden sm:flex items-center gap-1 mr-1">
            <button
              onClick={() => setTab("home")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                tab === "home"
                  ? "bg-emerald-600 text-white"
                  : "text-zinc-300 hover:bg-zinc-800"
              }`}
            >
              Inicio
            </button>
            <button
              onClick={() => setTab("classes")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                tab === "classes"
                  ? "bg-emerald-600 text-white"
                  : "text-zinc-300 hover:bg-zinc-800"
              }`}
            >
              Clases
            </button>
            <button
              onClick={() => setTab("progress")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                tab === "progress"
                  ? "bg-emerald-600 text-white"
                  : "text-zinc-300 hover:bg-zinc-800"
              }`}
            >
              Mi Progreso
            </button>
          </div>

          {!isStandalone && (
            <button
              onClick={() => void handleInstallApp()}
              className="inline-flex items-center gap-1 rounded-lg bg-lime-400 text-zinc-950 px-2 sm:px-2.5 py-1.5 text-xs font-bold hover:bg-lime-300 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden xs:inline sm:inline">Instalar</span>
            </button>
          )}

          <button
            onClick={() => setPasswordModalOpen(true)}
            title="Cambiar contraseña"
            className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2 sm:px-2.5 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800 cursor-pointer"
          >
            <KeyRound className="h-3.5 w-3.5 shrink-0" />
            <span className="hidden sm:inline">Clave</span>
          </button>

          <button
            onClick={onLogout}
            title="Cerrar sesión"
            className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2 sm:px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800 cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5 shrink-0" />
            <span className="hidden sm:inline">Salir</span>
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-lg w-full mx-auto p-4 space-y-5">
        {feedback && (
          <div
            className={`rounded-2xl border p-3.5 text-xs font-semibold flex items-start gap-2 shadow-sm ${
              feedback.type === "success"
                ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                : "bg-red-50 border-red-200 text-red-700"
            }`}
          >
            {feedback.type === "success" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}

        {loading && !summary ? (
          <div className="flex items-center justify-center py-16 text-slate-500 text-sm gap-2">
            <Loader2 className="h-5 w-5 animate-spin text-emerald-600" />
            Cargando tu pase...
          </div>
        ) : tab === "home" ? (
          <>
            {/* Digital Membership Pass */}
            <div className="rounded-3xl bg-zinc-950 text-white p-5 shadow-xl relative overflow-hidden border border-zinc-800 space-y-4">
              <div className="absolute -right-12 -top-12 h-40 w-40 rounded-full bg-emerald-500/20 blur-2xl pointer-events-none" />

              <div className="flex items-start justify-between gap-3 relative z-10">
                <div>
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-widest text-lime-400">
                    <Flame className="h-3 w-3" />
                    Tu pase CAFMP · Mulita Pérez
                  </span>
                  <h1 className="text-xl font-extrabold mt-0.5">
                    Hola, {summary?.client.fullName ?? user.fullName}
                  </h1>
                </div>
                <MembershipBadge state={membershipState} />
              </div>

              {membershipState === "ACTIVA" ? (
                <div className="space-y-2.5 relative z-10">
                  <div className="flex items-baseline justify-between">
                    <span className="text-xs text-zinc-400">
                      Vence el{" "}
                      <strong className="text-white">
                        {formatDateBogota(expiresAt)}
                      </strong>
                    </span>
                    <span className="text-sm font-extrabold text-lime-400">
                      {daysRemaining} día(s) restantes
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-zinc-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        expiringSoon ? "bg-amber-400" : "bg-emerald-500"
                      }`}
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                  {expiringSoon && (
                    <div className="rounded-xl bg-amber-500/15 border border-amber-400/30 p-3 text-xs text-amber-200 flex items-center justify-between gap-2">
                      <span>
                        Tu mensualidad vence pronto. Renueva a tiempo para
                        seguir entrenando.
                      </span>
                      {gymWaUrl && (
                        <a
                          href={gymWaUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="shrink-0 rounded-lg bg-amber-400 text-zinc-950 font-bold px-2.5 py-1.5 text-[11px]"
                        >
                          Renovar
                        </a>
                      )}
                    </div>
                  )}
                </div>
              ) : membershipState === "PENDIENTE" ? (
                <div className="rounded-2xl bg-amber-500/15 border border-amber-400/30 p-4 text-xs text-amber-100 space-y-3 relative z-10">
                  <p className="font-medium leading-relaxed">
                    Tu cuenta está lista, pero aún no tienes una mensualidad
                    activa. Contacta al administrador del gimnasio para activar
                    tu primer mes y empezar a reservar clases.
                  </p>
                  {gymWaUrl && (
                    <a
                      href={gymWaUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center justify-center gap-2 w-full rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-bold py-2.5 px-4 text-xs transition-colors"
                    >
                      <MessageCircle className="h-4 w-4" />
                      Escribir por WhatsApp al gimnasio
                    </a>
                  )}
                </div>
              ) : membershipState === "VENCIDA" ? (
                <div className="rounded-2xl bg-red-500/15 border border-red-400/30 p-4 text-xs text-red-200 space-y-3 relative z-10">
                  <p className="font-medium leading-relaxed">
                    Tu mensualidad se encuentra vencida. Contacta al
                    administrador del gimnasio para renovar tu acceso y volver a
                    reservar clases.
                  </p>
                  {gymWaUrl && (
                    <a
                      href={gymWaUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center justify-center gap-2 w-full rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-bold py-2.5 px-4 text-xs transition-colors"
                    >
                      <MessageCircle className="h-4 w-4" />
                      Escribir por WhatsApp al gimnasio
                    </a>
                  )}
                </div>
              ) : (
                <div className="rounded-2xl bg-zinc-800/80 border border-zinc-700 p-4 text-xs text-zinc-300 relative z-10">
                  Tu cuenta se encuentra inactiva. Contacta al administrador del
                  gimnasio.
                </div>
              )}

              <button
                onClick={() => setTab("classes")}
                className="w-full flex items-center justify-center gap-2 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-3 px-4 text-sm transition-colors cursor-pointer relative z-10 shadow-md"
              >
                <CalendarDays className="h-4 w-4" />
                Consultar clases disponibles
              </button>

              {(summary?.client.previousDebtCop ?? 0) > 0 && (
                <div className="rounded-xl bg-amber-500/15 border border-amber-400/35 p-3 text-xs text-amber-200 relative z-10 flex items-center justify-between gap-2">
                  <span>
                    Saldo pendiente por pagar:{" "}
                    <strong className="text-white">
                      {formatCop(summary!.client.previousDebtCop!)}
                    </strong>
                    {summary?.client.debtNote
                      ? ` (${summary.client.debtNote})`
                      : ""}
                  </span>
                </div>
              )}
            </div>

            {/* Daily Tip / Motivation Card */}
            {(() => {
              const tip = getTodayTip(nowMs);
              return (
                <div className="rounded-3xl bg-gradient-to-br from-emerald-950 via-zinc-900 to-zinc-950 text-white p-5 shadow-lg border border-emerald-500/25 relative overflow-hidden">
                  <div className="absolute -right-8 -bottom-8 h-28 w-28 rounded-full bg-lime-400/15 blur-2xl pointer-events-none" />
                  <div className="flex items-start gap-3.5 relative z-10">
                    <div className="h-10 w-10 rounded-2xl bg-gradient-to-br from-emerald-500 to-lime-400 text-zinc-950 flex items-center justify-center shrink-0 shadow-md">
                      <Sparkles className="h-5 w-5" />
                    </div>
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2">
                        <span className="inline-flex items-center rounded-full bg-lime-400/15 border border-lime-400/30 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-lime-300">
                          {tip.category}
                        </span>
                        <span className="text-[11px] font-semibold text-zinc-400">
                          Tip del día · CAFMP
                        </span>
                      </div>
                      <p className="text-sm text-zinc-100 leading-relaxed font-medium">
                        “{tip.text}”
                      </p>
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* Upcoming Reservations */}
            <div className="rounded-2xl bg-white border border-slate-200 p-5 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-900">
                  Mis próximas reservas
                </h2>
                <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full">
                  {summary?.upcomingReservations.length ?? 0} activa(s)
                </span>
              </div>

              {!summary?.upcomingReservations.length ? (
                <p className="text-xs text-slate-500 py-4 text-center">
                  No tienes clases reservadas todavía. ¡Agenda tu próximo
                  entrenamiento!
                </p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {summary.upcomingReservations.map((r) => {
                    const canCancel = r.startsAt - nowMs >= minNoticeMs;
                    return (
                      <div
                        key={r.id}
                        className="py-3 flex items-center justify-between gap-3"
                      >
                        <div>
                          <p className="font-bold text-sm text-slate-900">
                            {r.className}
                          </p>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {r.sessionDate} · {r.startTime} - {r.endTime}
                          </p>
                        </div>

                        {canCancel ? (
                          <button
                            onClick={() => void handleCancel(r.id)}
                            disabled={busyId === r.id}
                            className="inline-flex items-center gap-1 rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 px-3 py-1.5 text-xs font-semibold text-red-700 cursor-pointer shrink-0"
                          >
                            {busyId === r.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <XCircle className="h-3.5 w-3.5" />
                            )}
                            Cancelar
                          </button>
                        ) : (
                          <span className="text-[11px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-lg shrink-0">
                            Plazo cerrado
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        ) : (
          /* Classes Weekly Calendar Tab */
          <div className="space-y-4">
            {!isMembershipActive && (
              <div
                className={`rounded-2xl border p-4 text-xs font-medium space-y-2.5 ${
                  membershipState === "PENDIENTE"
                    ? "bg-amber-50 border-amber-200 text-amber-900"
                    : "bg-red-50 border-red-200 text-red-800"
                }`}
              >
                <p className="leading-relaxed">
                  {membershipState === "PENDIENTE"
                    ? "Aún no tienes una mensualidad activa. Contacta al administrador del gimnasio para activar tu acceso y empezar a reservar clases."
                    : "Tu mensualidad se encuentra vencida. Contacta al administrador del gimnasio para renovar tu acceso y volver a reservar clases."}
                </p>
                {gymWaUrl && (
                  <a
                    href={gymWaUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 text-white font-bold px-3.5 py-2 text-xs"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    {membershipState === "PENDIENTE"
                      ? "Activar por WhatsApp"
                      : "Renovar por WhatsApp"}
                  </a>
                )}
              </div>
            )}

            {/* 7-day selector */}
            <div className="flex gap-2 overflow-x-auto pb-1">
              {weekDays.map((d) => {
                const active = selectedDate === d.dateStr;
                return (
                  <button
                    key={d.dateStr}
                    onClick={() => setSelectedDate(d.dateStr)}
                    className={`flex-1 min-w-[54px] rounded-2xl py-2.5 px-2 text-center border transition-all cursor-pointer ${
                      active
                        ? "bg-zinc-950 text-lime-400 border-zinc-950 shadow-md"
                        : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                    }`}
                  >
                    <span className="block text-[11px] opacity-85">
                      {d.label}
                    </span>
                    <span className="block text-sm font-extrabold mt-0.5">
                      {d.dayNum}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Day sessions */}
            <div className="space-y-3">
              {daySessions.length === 0 ? (
                <div className="rounded-2xl bg-white border border-slate-200 p-8 text-center">
                  <p className="text-sm font-medium text-slate-700">
                    No hay clases disponibles para este día
                  </p>
                </div>
              ) : (
                daySessions.map((s) => {
                  const full = s.availableSpots <= 0;
                  return (
                    <div
                      key={s.id}
                      className="rounded-2xl bg-white border border-slate-200 p-4 shadow-sm flex items-center justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <p className="font-extrabold text-slate-900 text-sm">
                          {s.className}
                        </p>
                        <div className="flex items-center gap-1.5 text-xs text-slate-500">
                          <Clock className="h-3.5 w-3.5" />
                          <span>
                            {s.startTime} - {s.endTime}
                          </span>
                        </div>
                        <p
                          className={`text-xs font-bold ${
                            full ? "text-red-600" : "text-emerald-700"
                          }`}
                        >
                          {full
                            ? "Cupo completo"
                            : `${s.availableSpots} cupo(s) disponibles`}
                        </p>
                      </div>

                      {s.isBookedByMe ? (
                        <span className="inline-flex items-center gap-1 rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs font-bold text-emerald-700 shrink-0">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Reservada
                        </span>
                      ) : isMembershipActive && !full ? (
                        <button
                          onClick={() => void handleBook(s.id)}
                          disabled={busyId === s.id}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 px-4 py-2.5 text-xs font-bold text-white cursor-pointer shrink-0 shadow-sm"
                        >
                          {busyId === s.id && (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          )}
                          Reservar
                        </button>
                      ) : null}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {tab === "progress" && <ClientProgressTab />}

        <footer className="pt-2 pb-4 text-center text-[11px] text-slate-500 space-y-2">
          <p className="font-semibold text-slate-600">
            {org.subtitle || org.name}
          </p>
          {(org.facebookUrl || org.instagramUrl) && (
            <div className="flex items-center justify-center gap-3">
              {org.facebookUrl && (
                <a
                  href={org.facebookUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-blue-50"
                >
                  <svg className="h-3.5 w-3.5 text-[#1877F2]" viewBox="0 0 24 24" fill="currentColor">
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
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-pink-50"
                >
                  <svg className="h-3.5 w-3.5 text-[#E4405F]" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M7.75 2h8.5A5.75 5.75 0 0 1 22 7.75v8.5A5.75 5.75 0 0 1 16.25 22h-8.5A5.75 5.75 0 0 1 2 16.25v-8.5A5.75 5.75 0 0 1 7.75 2zm0 1.75A4 4 0 0 0 3.75 7.75v8.5a4 4 0 0 0 4 4h8.5a4 4 0 0 0 4-4v-8.5a4 4 0 0 0-4-4h-8.5zm8.75 2a1.25 1.25 0 1 1 0 2.5 1.25 1.25 0 0 1 0-2.5zM12 7a5 5 0 1 1 0 10 5 5 0 0 1 0-10zm0 1.75a3.25 3.25 0 1 0 0 6.5 3.25 3.25 0 0 0 0-6.5z" />
                  </svg>
                  {org.instagramLabel || "Instagram"}
                </a>
              )}
            </div>
          )}
          <div className="pt-1">
            <PoweredByFutea />
          </div>
        </footer>
      </main>

      {/* Mobile Bottom Navigation */}
      <nav className="sm:hidden fixed bottom-0 inset-x-0 bg-zinc-950 border-t border-zinc-800 h-16 flex items-center justify-around z-30">
        <button
          onClick={() => setTab("home")}
          className={`flex flex-col items-center gap-0.5 text-xs font-bold ${
            tab === "home" ? "text-lime-400" : "text-zinc-400"
          }`}
        >
          <Home className="h-5 w-5" />
          Inicio
        </button>
        <button
          onClick={() => setTab("classes")}
          className={`flex flex-col items-center gap-0.5 text-xs font-bold ${
            tab === "classes" ? "text-lime-400" : "text-zinc-400"
          }`}
        >
          <CalendarDays className="h-5 w-5" />
          Clases
        </button>
        <button
          onClick={() => setTab("progress")}
          className={`flex flex-col items-center gap-0.5 text-xs font-bold ${
            tab === "progress" ? "text-lime-400" : "text-zinc-400"
          }`}
        >
          <Activity className="h-5 w-5" />
          Progreso
        </button>
      </nav>
      <ChangePasswordModal
        open={passwordModalOpen}
        onClose={() => setPasswordModalOpen(false)}
      />

      {installModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-sm rounded-3xl bg-white shadow-xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Smartphone className="h-4 w-4 text-emerald-600" />
                <h2 className="text-base font-bold text-slate-900">
                  Instalar CAFMP en tu celular
                </h2>
              </div>
              <button
                onClick={() => setInstallModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs text-slate-700">
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-1">
                <p className="font-bold text-slate-900">En Android (Chrome):</p>
                <p>
                  Toca el menú <strong>⋮</strong> arriba a la derecha y elige{" "}
                  <strong>“Instalar aplicación”</strong> o{" "}
                  <strong>“Agregar a pantalla principal”</strong>.
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-1">
                <p className="font-bold text-slate-900">En iPhone (Safari):</p>
                <p>
                  Toca el botón <strong>Compartir</strong> (cuadro con flecha
                  arriba) y selecciona{" "}
                  <strong>“Agregar a pantalla de inicio”</strong>.
                </p>
              </div>
              <button
                onClick={() => setInstallModalOpen(false)}
                className="w-full rounded-xl bg-zinc-950 text-white font-bold py-2.5 text-xs cursor-pointer"
              >
                Entendido
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
