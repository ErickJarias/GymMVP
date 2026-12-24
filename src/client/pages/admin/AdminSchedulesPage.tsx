import { useEffect, useState, type FormEvent } from "react";
import {
  CalendarDays,
  Clock,
  Plus,
  Pencil,
  Users,
  X,
  Loader2,
  AlertCircle,
  Settings,
  CheckCircle2,
  Trash2,
} from "lucide-react";
import { apiFetch, ApiError } from "../../lib/api";
import { formatDateTimeBogota } from "../../lib/format";

interface ScheduleItem {
  id: number;
  name: string;
  daysOfWeek: number[];
  startTime: string;
  endTime: string;
  maxCapacity: number;
  isActive: boolean;
}

interface SessionItem {
  id: number;
  scheduleId: number;
  className: string;
  sessionDate: string;
  startTime: string;
  endTime: string;
  startsAt: number;
  endsAt: number;
  maxCapacity: number;
  bookedCount: number;
  status: "scheduled" | "cancelled";
}

interface SessionReservationItem {
  id: number;
  status: "confirmed" | "cancelled";
  attended: boolean;
  reservedAt: number;
  cancelledAt: number | null;
  cancellationReason: string | null;
  clientId: number;
  clientCode: string;
  clientName: string;
  clientDocument: string;
  clientPhone: string;
}

const DAY_LABELS = [
  { id: 1, short: "Lun" },
  { id: 2, short: "Mar" },
  { id: 3, short: "Mié" },
  { id: 4, short: "Jue" },
  { id: 5, short: "Vie" },
  { id: 6, short: "Sáb" },
  { id: 0, short: "Dom" },
];

function formatDays(days: number[]): string {
  const map = new Map(DAY_LABELS.map((d) => [d.id, d.short]));
  const ordered = DAY_LABELS.filter((d) => days.includes(d.id)).map((d) =>
    map.get(d.id)
  );
  return ordered.join(", ");
}

interface AdminSchedulesPageProps {
  initialSubTab?: "schedules" | "sessions";
  onConsumeSubTab?: () => void;
}

export function AdminSchedulesPage({
  initialSubTab,
  onConsumeSubTab,
}: AdminSchedulesPageProps) {
  const [subTab, setSubTab] = useState<"schedules" | "sessions">(
    initialSubTab ?? "schedules"
  );
  const [schedules, setSchedules] = useState<ScheduleItem[]>([]);
  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [cancellationHours, setCancellationHours] = useState("2");
  const [gymWhatsapp, setGymWhatsapp] = useState("");
  const [defaultMonthlyPriceCop, setDefaultMonthlyPriceCop] = useState("80000");
  const [savingPolicy, setSavingPolicy] = useState(false);
  const [policySaved, setPolicySaved] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Schedule modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingSchedule, setEditingSchedule] = useState<ScheduleItem | null>(
    null
  );
  const [name, setName] = useState("");
  const [daysOfWeek, setDaysOfWeek] = useState<number[]>([1, 2, 3, 4, 5]);
  const [startTime, setStartTime] = useState("06:00");
  const [endTime, setEndTime] = useState("07:00");
  const [maxCapacity, setMaxCapacity] = useState("15");
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Session reservations modal state
  const [selectedSession, setSelectedSession] = useState<SessionItem | null>(
    null
  );
  const [sessionReservations, setSessionReservations] = useState<
    SessionReservationItem[]
  >([]);
  const [loadingReservations, setLoadingReservations] = useState(false);

  useEffect(() => {
    if (initialSubTab) {
      setSubTab(initialSubTab);
      onConsumeSubTab?.();
    }
  }, [initialSubTab, onConsumeSubTab]);

  async function loadAll() {
    setLoading(true);
    setError(null);
    try {
      const [schedRes, sessRes, settingsRes] = await Promise.all([
        apiFetch<{ schedules: ScheduleItem[] }>("/api/admin/schedules"),
        apiFetch<{ sessions: SessionItem[] }>("/api/admin/schedules/sessions"),
        apiFetch<{
          cancellationHoursBefore: number;
          gymWhatsapp: string;
          defaultMonthlyPriceCop: number;
        }>("/api/admin/schedules/settings"),
      ]);
      setSchedules(schedRes.schedules);
      setSessions(sessRes.sessions);
      setCancellationHours(String(settingsRes.cancellationHoursBefore));
      setGymWhatsapp(settingsRes.gymWhatsapp ?? "");
      setDefaultMonthlyPriceCop(
        String(settingsRes.defaultMonthlyPriceCop ?? 80000)
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Error cargando horarios"
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAll();
  }, []);

  function openCreateModal() {
    setEditingSchedule(null);
    setName("");
    setDaysOfWeek([1, 2, 3, 4, 5]);
    setStartTime("06:00");
    setEndTime("07:00");
    setMaxCapacity("15");
    setIsActive(true);
    setFormError(null);
    setModalOpen(true);
  }

  function openEditModal(item: ScheduleItem) {
    setEditingSchedule(item);
    setName(item.name);
    setDaysOfWeek(item.daysOfWeek);
    setStartTime(item.startTime);
    setEndTime(item.endTime);
    setMaxCapacity(String(item.maxCapacity));
    setIsActive(item.isActive);
    setFormError(null);
    setModalOpen(true);
  }

  function toggleDay(dayId: number) {
    setDaysOfWeek((prev) =>
      prev.includes(dayId)
        ? prev.filter((d) => d !== dayId)
        : [...prev, dayId]
    );
  }

  async function handleSaveSchedule(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (daysOfWeek.length === 0) {
      setFormError("Selecciona al menos un día de la semana");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name,
        daysOfWeek,
        startTime,
        endTime,
        maxCapacity: Number(maxCapacity),
        isActive,
      };
      if (editingSchedule) {
        await apiFetch(`/api/admin/schedules/${editingSchedule.id}`, {
          method: "PUT",
          body: JSON.stringify(payload),
        });
      } else {
        await apiFetch("/api/admin/schedules", {
          method: "POST",
          body: JSON.stringify(payload),
        });
      }
      setModalOpen(false);
      await loadAll();
    } catch (err) {
      setFormError(
        err instanceof ApiError ? err.message : "Error guardando horario"
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleSavePolicy(e: FormEvent) {
    e.preventDefault();
    setSavingPolicy(true);
    setPolicySaved(false);
    try {
      await apiFetch("/api/admin/schedules/settings", {
        method: "PUT",
        body: JSON.stringify({
          cancellationHoursBefore: Number(cancellationHours),
          gymWhatsapp: gymWhatsapp.trim(),
          defaultMonthlyPriceCop: Math.max(
            0,
            parseInt(defaultMonthlyPriceCop || "0", 10) || 0
          ),
        }),
      });
      setPolicySaved(true);
      setTimeout(() => setPolicySaved(false), 2500);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Error guardando política"
      );
    } finally {
      setSavingPolicy(false);
    }
  }

  async function openSessionReservations(session: SessionItem) {
    setSelectedSession(session);
    setLoadingReservations(true);
    try {
      const res = await apiFetch<{
        session: SessionItem;
        reservations: SessionReservationItem[];
      }>(`/api/admin/schedules/sessions/${session.id}/reservations`);
      setSelectedSession(res.session);
      setSessionReservations(res.reservations);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Error cargando inscritos"
      );
    } finally {
      setLoadingReservations(false);
    }
  }

  async function handleAdminCancelReservation(reservationId: number) {
    if (!selectedSession) return;
    try {
      await apiFetch(`/api/admin/schedules/reservations/${reservationId}/cancel`, {
        method: "POST",
      });
      await openSessionReservations(selectedSession);
      await loadAll();
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Error cancelando reserva"
      );
    }
  }

  async function handleToggleAttendance(reservationId: number) {
    try {
      const res = await apiFetch<{ ok: boolean; attended: boolean }>(
        `/api/admin/schedules/reservations/${reservationId}/attendance`,
        { method: "POST" }
      );
      setSessionReservations((prev) =>
        prev.map((r) =>
          r.id === reservationId ? { ...r, attended: res.attended } : r
        )
      );
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Error marcando asistencia"
      );
    }
  }

  async function handleDeleteSchedule(scheduleId: number) {
    try {
      await apiFetch(`/api/admin/schedules/${scheduleId}`, {
        method: "DELETE",
      });
      setModalOpen(false);
      await loadAll();
    } catch (err) {
      setFormError(
        err instanceof ApiError ? err.message : "Error eliminando horario"
      );
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Horarios y Reservas
          </h1>
          <p className="text-sm text-slate-500">
            Programación fija semanal, sesiones generadas e inscritos
          </p>
        </div>

        <button
          onClick={openCreateModal}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          Nuevo horario fijo
        </button>
      </div>

      {/* Sub-tabs */}
      <div className="inline-flex rounded-xl border border-slate-300 bg-white p-1">
        <button
          onClick={() => setSubTab("schedules")}
          className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
            subTab === "schedules"
              ? "bg-slate-900 text-white"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <Clock className="h-3.5 w-3.5" />
          Horarios fijos ({schedules.length})
        </button>
        <button
          onClick={() => setSubTab("sessions")}
          className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
            subTab === "sessions"
              ? "bg-slate-900 text-white"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <CalendarDays className="h-3.5 w-3.5" />
          Sesiones próximas ({sessions.length})
        </button>
      </div>

      {error && (
        <div className="rounded-xl bg-red-50 border border-red-200 p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl bg-white border border-slate-200 p-12 flex items-center justify-center text-slate-500 text-sm gap-2">
          <Loader2 className="h-4 w-4 animate-spin text-emerald-600" />
          Cargando programación...
        </div>
      ) : subTab === "schedules" ? (
        <div className="space-y-4">
          {/* Schedules list */}
          <div className="rounded-2xl bg-white border border-slate-200 shadow-sm overflow-hidden">
            {schedules.length === 0 ? (
              <div className="text-center py-12 px-4">
                <p className="text-sm font-medium text-slate-700">
                  No hay horarios configurados
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  Crea un horario fijo (ej. Lunes a Viernes 6:00 a.m.) para
                  generar sesiones automáticamente.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {schedules.map((s) => (
                  <div
                    key={s.id}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-900">
                          {s.name}
                        </span>
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                            s.isActive
                              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                              : "bg-slate-100 text-slate-600 border border-slate-200"
                          }`}
                        >
                          {s.isActive ? "Activo" : "Inactivo"}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 mt-1">
                        {formatDays(s.daysOfWeek)} · {s.startTime} - {s.endTime}{" "}
                        · Cupo máximo: <strong>{s.maxCapacity}</strong>
                      </p>
                    </div>
                    <button
                      onClick={() => openEditModal(s)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer self-start sm:self-center"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Editar
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="rounded-2xl bg-white border border-slate-200 shadow-sm overflow-hidden">
          {sessions.length === 0 ? (
            <div className="text-center py-12 px-4">
              <p className="text-sm font-medium text-slate-700">
                No hay sesiones generadas para los próximos 14 días
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Activa al menos un horario fijo para generar sesiones.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {sessions.map((s) => {
                const pct = Math.min(
                  100,
                  Math.round((s.bookedCount / Math.max(1, s.maxCapacity)) * 100)
                );
                return (
                  <div
                    key={s.id}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-900 text-sm">
                          {s.className}
                        </span>
                        <span className="text-xs font-medium text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">
                          {s.sessionDate}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600">
                        {s.startTime} - {s.endTime} ·{" "}
                        <strong>
                          {s.bookedCount}/{s.maxCapacity}
                        </strong>{" "}
                        cupos ocupados
                      </p>
                      <div className="w-48 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            pct >= 100 ? "bg-red-500" : "bg-emerald-500"
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>

                    <button
                      onClick={() => void openSessionReservations(s)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer self-start sm:self-center"
                    >
                      <Users className="h-3.5 w-3.5" />
                      Ver inscritos ({s.bookedCount})
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Create/Edit Schedule Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 overflow-y-auto">
          <div className="w-full max-w-md rounded-2xl bg-white shadow-xl border border-slate-200 overflow-hidden my-auto">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">
                {editingSchedule ? "Editar horario fijo" : "Nuevo horario fijo"}
              </h2>
              <button
                onClick={() => setModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveSchedule} className="p-6 space-y-4">
              {formError && (
                <div className="flex items-start gap-2 rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-red-700">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nombre de la clase *
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ej. Entrenamiento Funcional"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Días de la semana *
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {DAY_LABELS.map((d) => {
                    const active = daysOfWeek.includes(d.id);
                    return (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => toggleDay(d.id)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                          active
                            ? "bg-emerald-600 text-white border-emerald-600"
                            : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
                        }`}
                      >
                        {d.short}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Hora inicio *
                  </label>
                  <input
                    type="time"
                    required
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Hora fin *
                  </label>
                  <input
                    type="time"
                    required
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Cupo máximo *
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    max={200}
                    value={maxCapacity}
                    onChange={(e) => setMaxCapacity(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Estado
                  </label>
                  <select
                    value={isActive ? "active" : "inactive"}
                    onChange={(e) => setIsActive(e.target.value === "active")}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                  >
                    <option value="active">Activo</option>
                    <option value="inactive">Inactivo</option>
                  </select>
                </div>
              </div>

              <div className="pt-2 flex items-center justify-between gap-2">
                <div>
                  {editingSchedule && (
                    <button
                      type="button"
                      onClick={() => void handleDeleteSchedule(editingSchedule.id)}
                      className="inline-flex items-center gap-1 rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 px-3 py-2 text-xs font-semibold text-red-700 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Eliminar
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 px-4 py-2 text-sm font-semibold text-white cursor-pointer"
                  >
                    {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                    Guardar horario
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Session Reservations Modal */}
      {selectedSession && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 overflow-y-auto">
          <div className="w-full max-w-lg rounded-2xl bg-white shadow-xl border border-slate-200 overflow-hidden my-auto">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Inscritos: {selectedSession.className}
                </h2>
                <p className="text-xs text-slate-500">
                  {selectedSession.sessionDate} · {selectedSession.startTime} -{" "}
                  {selectedSession.endTime} ({selectedSession.bookedCount}/
                  {selectedSession.maxCapacity} cupos)
                </p>
              </div>
              <button
                onClick={() => setSelectedSession(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-6 max-h-[65vh] overflow-y-auto">
              {loadingReservations ? (
                <div className="flex items-center justify-center py-8 text-slate-500 text-sm gap-2">
                  <Loader2 className="h-4 w-4 animate-spin text-emerald-600" />
                  Cargando inscritos...
                </div>
              ) : sessionReservations.length === 0 ? (
                <p className="text-sm text-slate-500 text-center py-6">
                  Aún no hay reservas para esta sesión.
                </p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {sessionReservations.map((r) => (
                    <div
                      key={r.id}
                      className="py-3 flex items-center justify-between gap-3"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs text-slate-500">
                            {r.clientCode}
                          </span>
                          <span className="font-semibold text-sm text-slate-900">
                            {r.clientName}
                          </span>
                          <span
                            className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                              r.status === "confirmed"
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-slate-100 text-slate-500"
                            }`}
                          >
                            {r.status === "confirmed"
                              ? "Confirmada"
                              : "Cancelada"}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Doc: {r.clientDocument} · Tel: {r.clientPhone} ·{" "}
                          {formatDateTimeBogota(r.reservedAt)}
                        </p>
                      </div>

                      {r.status === "confirmed" && (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            onClick={() => void handleToggleAttendance(r.id)}
                            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold cursor-pointer ${
                              r.attended
                                ? "bg-emerald-600 text-white"
                                : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                            }`}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            {r.attended ? "Asistió" : "Asistencia"}
                          </button>
                          <button
                            onClick={() => void handleAdminCancelReservation(r.id)}
                            className="rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 px-2.5 py-1.5 text-xs font-semibold text-red-700 cursor-pointer"
                          >
                            Cancelar
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
