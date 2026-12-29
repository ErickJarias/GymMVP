import { useEffect, useState } from "react";
import {
  Users,
  CheckCircle2,
  AlertTriangle,
  CreditCard,
  DollarSign,
  CalendarClock,
  UserPlus,
  Loader2,
  RefreshCw,
  MessageCircle,
  UserCheck,
  Plus,
} from "lucide-react";
import { apiFetch } from "../../lib/api";
import { formatCop, formatDateBogota } from "../../lib/format";
import { buildWhatsAppUrl } from "../../lib/whatsapp";

interface DashboardResponse {
  metrics: {
    totalClients: number;
    activeMemberships: number;
    expiredMemberships: number;
    pendingClients?: number;
    inactiveClients: number;
    monthlyPaymentsCount: number;
    monthlyRevenueCop: number;
    todayPaymentsCount: number;
    todayRevenueCop: number;
    previousMonthPaymentsCount: number;
    previousMonthRevenueCop: number;
    todayReservationsCount: number;
    todayTotalCapacity: number;
    todayTotalBooked: number;
    debtorsCount?: number;
    totalDebtCop?: number;
  };
  revenueByMethod: {
    method: "efectivo" | "nequi" | "daviplata" | "transferencia" | "otros";
    count: number;
    totalCop: number;
  }[];
  todaySessions?: {
    id: number;
    className: string;
    sessionDate: string;
    startTime: string;
    endTime: string;
    maxCapacity: number;
    bookedCount: number;
    reservations: {
      id: number;
      clientId: number;
      clientCode: string;
      clientName: string;
      attended: boolean;
    }[];
  }[];
  upcomingSessions: {
    id: number;
    className: string;
    sessionDate: string;
    startTime: string;
    endTime: string;
    maxCapacity: number;
    bookedCount: number;
  }[];
  expiringSoon: {
    id: number;
    clientCode: string;
    fullName: string;
    phone: string;
    expiresAt: number;
    daysLeft: number;
  }[];
}

interface AdminDashboardPageProps {
  onGoToClients: (openCreate?: boolean) => void;
  onGoToPayments: (
    openRegister?: boolean,
    subTab?: "history" | "overdue" | "reminders",
    clientId?: number
  ) => void;
  onGoToSchedules: (subTab?: "schedules" | "sessions") => void;
}

export function AdminDashboardPage({
  onGoToClients,
  onGoToPayments,
  onGoToSchedules,
}: AdminDashboardPageProps) {
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [togglingAttendanceId, setTogglingAttendanceId] = useState<
    number | null
  >(null);

  async function handleToggleAttendance(reservationId: number) {
    setTogglingAttendanceId(reservationId);
    try {
      const res = await apiFetch<{ ok: boolean; attended: boolean }>(
        `/api/admin/schedules/reservations/${reservationId}/attendance`,
        { method: "POST" }
      );
      setData((prev) => {
        if (!prev?.todaySessions) return prev;
        return {
          ...prev,
          todaySessions: prev.todaySessions.map((session) => ({
            ...session,
            reservations: session.reservations.map((r) =>
              r.id === reservationId
                ? { ...r, attended: res.attended }
                : r
            ),
          })),
        };
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudo actualizar asistencia"
      );
    } finally {
      setTogglingAttendanceId(null);
    }
  }

  async function loadDashboard() {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<DashboardResponse>("/api/admin/dashboard");
      setData(res);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Error cargando el dashboard"
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadDashboard();
  }, []);

  if (loading && !data) {
    return (
      <div className="flex items-center justify-center py-20 text-slate-500 text-sm gap-2">
        <Loader2 className="h-5 w-5 animate-spin text-emerald-600" />
        Cargando resumen del gimnasio...
      </div>
    );
  }

  const m = data?.metrics;

  const cards = [
    {
      label: "Total de clientes",
      value: String(m?.totalClients ?? 0),
      sub: `${m?.inactiveClients ?? 0} inactivos`,
      icon: Users,
      accent: "text-slate-700 bg-slate-100",
    },
    {
      label: "Membresías activas",
      value: String(m?.activeMemberships ?? 0),
      sub: "Vigencia al día",
      icon: CheckCircle2,
      accent: "text-emerald-700 bg-emerald-100",
    },
    {
      label: "Membresías vencidas",
      value: String(m?.expiredMemberships ?? 0),
      sub: `${m?.pendingClients ?? 0} pendientes de 1.er pago`,
      icon: AlertTriangle,
      accent: "text-red-700 bg-red-100",
    },
    {
      label: "Pagos del mes",
      value: String(m?.monthlyPaymentsCount ?? 0),
      sub: "Confirmados",
      icon: CreditCard,
      accent: "text-slate-700 bg-slate-100",
    },
    {
      label: "Recaudado en el mes",
      value: formatCop(m?.monthlyRevenueCop ?? 0),
      sub: `Hoy: ${formatCop(m?.todayRevenueCop ?? 0)} (${m?.todayPaymentsCount ?? 0} pago/s)`,
      icon: DollarSign,
      accent: "text-emerald-700 bg-emerald-100",
    },
    {
      label: "Reservas de hoy",
      value: String(m?.todayReservationsCount ?? 0),
      sub:
        (m?.todayTotalCapacity ?? 0) > 0
          ? `Ocupación: ${m?.todayTotalBooked ?? 0}/${m?.todayTotalCapacity ?? 0} cupos`
          : "Sesiones del día",
      icon: CalendarClock,
      accent: "text-amber-700 bg-amber-100",
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Dashboard</h1>
          <p className="text-sm text-slate-500">
            Resumen general de clientes, mensualidades y clases
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => void loadDashboard()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className="h-4 w-4" />
            Actualizar
          </button>
          <button
            onClick={() => onGoToClients(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-4 py-2 text-sm font-semibold text-white transition-colors cursor-pointer"
          >
            <UserPlus className="h-4 w-4" />
            Registrar cliente
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl bg-red-50 border border-red-200 p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Resumen operativo de hoy */}
      {data && (
        <div className="rounded-2xl bg-slate-900 text-white p-4 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">
              Resumen operativo de hoy
            </p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-200 mt-1">
              <span>
                <strong>{data.todaySessions?.length ?? 0}</strong> clase(s) hoy ·{" "}
                <strong>{m?.todayReservationsCount ?? 0}</strong> inscrito(s)
              </span>
              <span>
                <strong>{data.expiringSoon.length}</strong> por vencer (5 días)
              </span>
              <span>
                <strong>{m?.debtorsCount ?? 0}</strong> con deuda (
                {formatCop(m?.totalDebtCop ?? 0)})
              </span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              onClick={() => onGoToPayments(true)}
              className="inline-flex items-center gap-1 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 px-3 py-1.5 text-xs font-bold cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Cobrar
            </button>
            {(m?.debtorsCount ?? 0) > 0 && (
              <button
                onClick={() => onGoToPayments(false, "overdue")}
                className="inline-flex items-center gap-1 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 px-3 py-1.5 text-xs font-semibold cursor-pointer"
              >
                Ver deudas
              </button>
            )}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="rounded-2xl bg-white border border-slate-200 p-5 shadow-sm flex items-start justify-between"
            >
              <div>
                <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">
                  {card.label}
                </p>
                <p className="text-2xl font-bold text-slate-900 mt-1.5">
                  {card.value}
                </p>
                <p className="text-xs text-slate-500 mt-1">{card.sub}</p>
              </div>
              <div className={`p-2.5 rounded-xl ${card.accent}`}>
                <Icon className="h-5 w-5" />
              </div>
            </div>
          );
        })}
      </div>

      {/* Compact Reminder Summary + Quick Cobrar */}
      {data &&
        (data.expiringSoon.length > 0 ||
          (m?.expiredMemberships ?? 0) > 0) && (
          <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 shadow-sm space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start sm:items-center gap-3">
                <div className="p-2 rounded-xl bg-amber-100 text-amber-700 shrink-0">
                  <MessageCircle className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-sm font-bold text-amber-950">
                    Recordatorios y cobros pendientes
                  </p>
                  <p className="text-xs text-amber-800 mt-0.5">
                    <strong>{data.expiringSoon.length}</strong> por vencer
                    (próximos 5 días) ·{" "}
                    <strong>{m?.expiredMemberships ?? 0}</strong> con mes vencido
                  </p>
                </div>
              </div>
              <button
                onClick={() => onGoToPayments(false, "reminders")}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-zinc-950 hover:bg-emerald-600 px-4 py-2 text-xs font-bold text-white transition-colors cursor-pointer shrink-0"
              >
                Ver todos los recordatorios →
              </button>
            </div>

            {data.expiringSoon.length > 0 && (
              <div className="rounded-xl bg-white/90 border border-amber-200/80 divide-y divide-amber-100">
                {data.expiringSoon.slice(0, 5).map((c) => {
                  const waUrl = buildWhatsAppUrl(
                    c.phone,
                    `Hola ${c.fullName}, te saludamos de CAFMP Mulita Pérez. Tu mensualidad vence en ${c.daysLeft} día(s) (${formatDateBogota(c.expiresAt)}). ¡Renueva a tiempo para seguir entrenando!`
                  );
                  return (
                    <div
                      key={c.id}
                      className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <span className="font-mono text-slate-500 mr-1.5">
                          {c.clientCode}
                        </span>
                        <span className="font-semibold text-slate-900">
                          {c.fullName}
                        </span>
                        <span className="ml-2 text-amber-800 font-medium">
                          · Vence en {c.daysLeft} d ({formatDateBogota(c.expiresAt)})
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {waUrl && (
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white px-2.5 py-1.5 text-xs font-semibold"
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                            WhatsApp
                          </a>
                        )}
                        <button
                          onClick={() => onGoToPayments(true, "reminders", c.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 px-2.5 py-1.5 text-xs font-semibold cursor-pointer"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Cobrar
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

      {/* Asistencia rápida de hoy */}
      {data?.todaySessions && data.todaySessions.length > 0 && (
        <div className="rounded-2xl bg-white border border-slate-200 p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <UserCheck className="h-4 w-4 text-emerald-600" />
                Asistencia rápida de hoy
              </h2>
              <p className="text-xs text-slate-500">
                Marca con un toque quién llegó a clase (cuenta para su historial mensual)
              </p>
            </div>
            <button
              onClick={() => onGoToSchedules("sessions")}
              className="text-xs font-semibold text-emerald-700 hover:underline cursor-pointer shrink-0"
            >
              Ver todas →
            </button>
          </div>

          <div className="space-y-3">
            {data.todaySessions.map((session) => (
              <div
                key={session.id}
                className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold text-slate-900">
                    {session.className}{" "}
                    <span className="font-normal text-slate-500">
                      · {session.startTime} - {session.endTime}
                    </span>
                  </p>
                  <span className="text-[11px] font-semibold text-slate-600 bg-white border border-slate-200 px-2 py-0.5 rounded-full">
                    {session.reservations.filter((r) => r.attended).length}/
                    {session.reservations.length} presentes
                  </span>
                </div>

                {session.reservations.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    Sin inscritos todavía en este horario.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {session.reservations.map((r) => {
                      const attended = r.attended;
                      return (
                        <button
                          key={r.id}
                          type="button"
                          disabled={togglingAttendanceId === r.id}
                          onClick={() => void handleToggleAttendance(r.id)}
                          className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold border transition-colors cursor-pointer disabled:opacity-60 ${
                            attended
                              ? "bg-emerald-600 border-emerald-600 text-white"
                              : "bg-white border-slate-300 text-slate-700 hover:border-emerald-400"
                          }`}
                        >
                          {togglingAttendanceId === r.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          )}
                          <span>{r.clientName}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Monthly Financial Breakdown */}
      <div className="rounded-2xl bg-white border border-slate-200 p-5 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Cuentas del mes por método de pago
            </h2>
            <p className="text-xs text-slate-500">
              Mes anterior: {formatCop(m?.previousMonthRevenueCop ?? 0)} (
              {m?.previousMonthPaymentsCount ?? 0} pagos)
            </p>
          </div>
          <button
            onClick={() => onGoToPayments(false, "history")}
            className="text-xs font-semibold text-emerald-700 hover:underline self-start sm:self-center cursor-pointer"
          >
            Ver historial completo →
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {(
            [
              { key: "efectivo", label: "Efectivo" },
              { key: "nequi", label: "Nequi" },
              { key: "daviplata", label: "Daviplata" },
              { key: "transferencia", label: "Transferencia" },
              { key: "otros", label: "Otros" },
            ] as const
          ).map((item) => {
            const found = data?.revenueByMethod.find(
              (r) => r.method === item.key
            );
            return (
              <div
                key={item.key}
                className="rounded-xl border border-slate-200 bg-slate-50/70 p-3"
              >
                <p className="text-[11px] font-semibold text-slate-500 uppercase">
                  {item.label}
                </p>
                <p className="text-base font-bold text-slate-900 mt-1">
                  {formatCop(found?.totalCop ?? 0)}
                </p>
                <p className="text-[11px] text-slate-500">
                  {found?.count ?? 0} pago(s)
                </p>
              </div>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-2xl bg-white border border-slate-200 p-5 shadow-sm">
          <h2 className="text-base font-semibold text-slate-900 mb-3">
            Accesos rápidos
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              onClick={() => onGoToClients(true)}
              className="flex items-center gap-3 p-3.5 rounded-xl border border-slate-200 hover:border-emerald-300 hover:bg-emerald-50/50 text-left transition-colors cursor-pointer"
            >
              <div className="p-2 rounded-lg bg-emerald-100 text-emerald-700">
                <UserPlus className="h-4 w-4" />
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-900">
                  Registrar cliente
                </p>
                <p className="text-xs text-slate-500">
                  Crear cuenta y código único
                </p>
              </div>
            </button>

            <button
              onClick={() => onGoToPayments(true)}
              className="flex items-center gap-3 p-3.5 rounded-xl border border-slate-200 hover:border-emerald-300 hover:bg-emerald-50/50 text-left transition-colors cursor-pointer"
            >
              <div className="p-2 rounded-lg bg-emerald-100 text-emerald-700">
                <CreditCard className="h-4 w-4" />
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-900">
                  Registrar pago
                </p>
                <p className="text-xs text-slate-500">
                  Activar 30 días de vigencia
                </p>
              </div>
            </button>

            <button
              onClick={() => onGoToSchedules("schedules")}
              className="flex items-center gap-3 p-3.5 rounded-xl border border-slate-200 hover:border-emerald-300 hover:bg-emerald-50/50 text-left transition-colors cursor-pointer"
            >
              <div className="p-2 rounded-lg bg-emerald-100 text-emerald-700">
                <CalendarClock className="h-4 w-4" />
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-900">
                  Crear horario
                </p>
                <p className="text-xs text-slate-500">
                  Clases fijas semanales
                </p>
              </div>
            </button>

            <button
              onClick={() => onGoToSchedules("sessions")}
              className="flex items-center gap-3 p-3.5 rounded-xl border border-slate-200 hover:border-slate-300 hover:bg-slate-50 text-left transition-colors cursor-pointer"
            >
              <div className="p-2 rounded-lg bg-slate-100 text-slate-700">
                <Users className="h-4 w-4" />
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-900">
                  Consultar reservas
                </p>
                <p className="text-xs text-slate-500">
                  Inscritos por sesión
                </p>
              </div>
            </button>
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-slate-200 p-5 shadow-sm">
          <h2 className="text-base font-semibold text-slate-900 mb-3">
            Próximas clases
          </h2>
          {!data?.upcomingSessions.length ? (
            <p className="text-sm text-slate-500 py-4">
              Aún no hay sesiones programadas. Configura tus horarios fijos en
              Horarios y Reservas.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {data.upcomingSessions.map((s) => (
                <li
                  key={s.id}
                  className="py-2.5 flex items-center justify-between text-sm"
                >
                  <div>
                    <p className="font-medium text-slate-900">{s.className}</p>
                    <p className="text-xs text-slate-500">
                      {s.sessionDate} · {s.startTime} - {s.endTime}
                    </p>
                  </div>
                  <span className="text-xs font-semibold text-slate-700 bg-slate-100 px-2.5 py-1 rounded-full">
                    {s.bookedCount}/{s.maxCapacity} cupos
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
