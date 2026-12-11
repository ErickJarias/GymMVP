import { useEffect, useState, type FormEvent } from "react";
import {
  CreditCard,
  AlertTriangle,
  Plus,
  X,
  Loader2,
  AlertCircle,
  CheckCircle2,
  MessageCircle,
  Download,
} from "lucide-react";
import { apiFetch, ApiError } from "../../lib/api";
import {
  formatCop,
  formatDateBogota,
  formatDateTimeBogota,
} from "../../lib/format";
import { buildWhatsAppUrl } from "../../lib/whatsapp";
import { MembershipBadge } from "../../components/StatusBadge";
import type { ClientItem } from "./AdminClientsPage";
import { formatBogotaDate } from "@/shared/time";

interface PaymentRecord {
  id: number;
  clientId: number;
  clientCode: string;
  clientName: string;
  clientDocument: string;
  amountCop: number;
  paymentMethod: "efectivo" | "nequi" | "daviplata" | "transferencia" | "otros";
  paidAt: number;
  periodStart: number;
  periodEnd: number;
  confirmedByName: string;
  notes: string | null;
}

const METHOD_LABELS: Record<PaymentRecord["paymentMethod"], string> = {
  efectivo: "Efectivo",
  nequi: "Nequi",
  daviplata: "Daviplata",
  transferencia: "Transferencia",
  otros: "Otros",
};

interface ReminderClientItem {
  id: number;
  clientCode: string;
  fullName: string;
  phone: string;
  expiresAt: number | null;
  daysLeft: number;
  remindedToday: boolean;
  remindedAt: number | null;
}

interface AdminPaymentsPageProps {
  initialOpenRegister?: boolean;
  initialSubTab?: "history" | "overdue" | "reminders";
  onConsumeOpenRegister?: () => void;
}

export function AdminPaymentsPage({
  initialOpenRegister = false,
  initialSubTab,
  onConsumeOpenRegister,
}: AdminPaymentsPageProps) {
  const [subTab, setSubTab] = useState<"history" | "overdue" | "reminders">(
    initialSubTab ?? "history"
  );
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [overdueClients, setOverdueClients] = useState<ClientItem[]>([]);
  const [remindersExpiring, setRemindersExpiring] = useState<
    ReminderClientItem[]
  >([]);
  const [remindersExpired, setRemindersExpired] = useState<
    ReminderClientItem[]
  >([]);
  const [allClients, setAllClients] = useState<ClientItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedClientId, setSelectedClientId] = useState<string>("");
  const [amountCop, setAmountCop] = useState("");
  const [paymentMethod, setPaymentMethod] =
    useState<PaymentRecord["paymentMethod"]>("efectivo");
  const [startDate, setStartDate] = useState(() =>
    formatBogotaDate(Date.now())
  );
  const [notes, setNotes] = useState("");
  const [idempotencyKey, setIdempotencyKey] = useState("");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  async function loadAll() {
    setLoading(true);
    setError(null);
    try {
      const [payRes, overdueRes, remindersRes, clientsRes] = await Promise.all([
        apiFetch<{ payments: PaymentRecord[] }>("/api/admin/payments"),
        apiFetch<{ overdue: ClientItem[] }>("/api/admin/payments/overdue"),
        apiFetch<{
          expiringSoon: ReminderClientItem[];
          expired: ReminderClientItem[];
        }>("/api/admin/payments/reminders"),
        apiFetch<{ clients: ClientItem[] }>("/api/admin/clients"),
      ]);
      setPayments(payRes.payments);
      setOverdueClients(overdueRes.overdue);
      setRemindersExpiring(remindersRes.expiringSoon);
      setRemindersExpired(remindersRes.expired);
      setAllClients(clientsRes.clients);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error cargando pagos");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAll();
  }, []);

  useEffect(() => {
    if (initialSubTab) {
      setSubTab(initialSubTab);
      onConsumeOpenRegister?.();
    }
  }, [initialSubTab, onConsumeOpenRegister]);

  useEffect(() => {
    if (initialOpenRegister) {
      openRegisterModal();
      onConsumeOpenRegister?.();
    }
  }, [initialOpenRegister, onConsumeOpenRegister]);

  async function handleSendReminder(clientId: number) {
    await apiFetch(`/api/admin/payments/reminders/${clientId}/mark-sent`, {
      method: "POST",
    }).catch(() => null);
    setRemindersExpiring((prev) =>
      prev.map((c) =>
        c.id === clientId
          ? { ...c, remindedToday: true, remindedAt: Date.now() }
          : c
      )
    );
    setRemindersExpired((prev) =>
      prev.map((c) =>
        c.id === clientId
          ? { ...c, remindedToday: true, remindedAt: Date.now() }
          : c
      )
    );
  }

  function openRegisterModal(preselectedClientId?: number) {
    setSelectedClientId(
      preselectedClientId
        ? String(preselectedClientId)
        : allClients[0]
          ? String(allClients[0].id)
          : ""
    );
    setAmountCop("");
    setPaymentMethod("efectivo");
    setStartDate(formatBogotaDate(Date.now()));
    setNotes("");
    setIdempotencyKey(crypto.randomUUID());
    setFormError(null);
    setModalOpen(true);
  }

  const selectedClient = allClients.find(
    (c) => String(c.id) === selectedClientId
  );

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!selectedClientId) {
      setFormError("Selecciona un cliente");
      return;
    }
    const parsedAmount = parseInt(amountCop, 10);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setFormError("Ingresa un valor válido mayor a 0 en pesos colombianos");
      return;
    }

    setFormError(null);
    setSaving(true);
    try {
      await apiFetch("/api/admin/payments", {
        method: "POST",
        body: JSON.stringify({
          clientId: Number(selectedClientId),
          amountCop: parsedAmount,
          paymentMethod,
          startDate:
            selectedClient?.membership.logicalState === "ACTIVA"
              ? undefined
              : startDate,
          idempotencyKey,
          notes: notes.trim() || undefined,
        }),
      });
      setModalOpen(false);
      await loadAll();
    } catch (err) {
      setFormError(
        err instanceof ApiError ? err.message : "Error registrando el pago"
      );
    } finally {
      setSaving(false);
    }
  }

  function handleExportCsv() {
    const header = [
      "Fecha y hora",
      "Codigo",
      "Cliente",
      "Documento",
      "Valor COP",
      "Metodo",
      "Inicio vigencia",
      "Vencimiento",
      "Confirmado por",
      "Notas",
    ];
    const rows = payments.map((p) => [
      formatDateTimeBogota(p.paidAt),
      p.clientCode,
      `"${p.clientName.replace(/"/g, '""')}"`,
      p.clientDocument,
      String(p.amountCop),
      METHOD_LABELS[p.paymentMethod],
      formatDateBogota(p.periodStart),
      formatDateBogota(p.periodEnd),
      `"${p.confirmedByName.replace(/"/g, '""')}"`,
      `"${(p.notes ?? "").replace(/"/g, '""')}"`,
    ]);
    const csv = [header.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob(["\uFEFF" + csv], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `pagos-cafmp-${formatBogotaDate(Date.now())}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Pagos y Mensualidades
          </h1>
          <p className="text-sm text-slate-500">
            Confirma pagos para activar o extender 30 días de membresía
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {payments.length > 0 && (
            <button
              onClick={handleExportCsv}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-700 transition-colors cursor-pointer"
            >
              <Download className="h-4 w-4" />
              Exportar CSV
            </button>
          )}
          <button
            onClick={() => openRegisterModal()}
            disabled={allClients.length === 0}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 px-4 py-2.5 text-sm font-semibold text-white transition-colors cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            Registrar pago
          </button>
        </div>
      </div>

      {/* Sub-tabs */}
      <div className="inline-flex flex-wrap rounded-xl border border-slate-300 bg-white p-1 gap-1">
        <button
          onClick={() => setSubTab("history")}
          className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
            subTab === "history"
              ? "bg-slate-900 text-white"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <CreditCard className="h-3.5 w-3.5" />
          Historial ({payments.length})
        </button>
        <button
          onClick={() => setSubTab("reminders")}
          className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
            subTab === "reminders"
              ? "bg-slate-900 text-white"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <MessageCircle className="h-3.5 w-3.5" />
          Recordatorios ({remindersExpiring.length + remindersExpired.length})
        </button>
        <button
          onClick={() => setSubTab("overdue")}
          className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
            subTab === "overdue"
              ? "bg-slate-900 text-white"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <AlertTriangle className="h-3.5 w-3.5" />
          Vencidos y deudas ({overdueClients.length})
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
          Cargando información financiera...
        </div>
      ) : subTab === "history" ? (
        <div className="rounded-2xl bg-white border border-slate-200 shadow-sm overflow-hidden">
          {payments.length === 0 ? (
            <div className="text-center py-12 px-4">
              <p className="text-sm font-medium text-slate-700">
                No hay pagos registrados todavía
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Usa el botón "Registrar pago" para activar la primera
                mensualidad de 30 días.
              </p>
            </div>
          ) : (
            <>
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500 uppercase tracking-wide">
                      <th className="py-3 px-4">Fecha y hora</th>
                      <th className="py-3 px-4">Cliente</th>
                      <th className="py-3 px-4">Valor</th>
                      <th className="py-3 px-4">Método</th>
                      <th className="py-3 px-4">Vigencia (30 días)</th>
                      <th className="py-3 px-4">Confirmado por</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {payments.map((p) => (
                      <tr key={p.id} className="hover:bg-slate-50/80">
                        <td className="py-3.5 px-4 text-xs text-slate-600">
                          {formatDateTimeBogota(p.paidAt)}
                        </td>
                        <td className="py-3.5 px-4">
                          <p className="font-semibold text-slate-900">
                            {p.clientName}
                          </p>
                          <p className="text-xs text-slate-500">
                            {p.clientCode} · Doc: {p.clientDocument}
                          </p>
                        </td>
                        <td className="py-3.5 px-4 font-bold text-emerald-700">
                          {formatCop(p.amountCop)}
                        </td>
                        <td className="py-3.5 px-4">
                          <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                            {METHOD_LABELS[p.paymentMethod]}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-xs text-slate-700">
                          {formatDateBogota(p.periodStart)} →{" "}
                          <span className="font-semibold">
                            {formatDateBogota(p.periodEnd)}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-xs text-slate-600">
                          {p.confirmedByName}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="md:hidden divide-y divide-slate-100">
                {payments.map((p) => (
                  <div key={p.id} className="p-4 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-900 text-sm">
                        {p.clientName}
                      </span>
                      <span className="font-bold text-emerald-700 text-sm">
                        {formatCop(p.amountCop)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500">
                      {p.clientCode} · {METHOD_LABELS[p.paymentMethod]} ·{" "}
                      {formatDateTimeBogota(p.paidAt)}
                    </p>
                    <p className="text-xs text-slate-700">
                      Vigencia: {formatDateBogota(p.periodStart)} →{" "}
                      {formatDateBogota(p.periodEnd)}
                    </p>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      ) : subTab === "reminders" ? (
        <div className="space-y-5">
          {/* Group 1: Expiring within 5 days */}
          <div className="rounded-2xl bg-white border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-5 py-3.5 bg-amber-50 border-b border-amber-200 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-amber-950">
                  Por vencer pronto (próximos 5 días)
                </h2>
                <p className="text-xs text-amber-800">
                  Escríbeles antes de que se les venza el mes
                </p>
              </div>
              <span className="rounded-full bg-amber-200/80 px-2.5 py-0.5 text-xs font-bold text-amber-950">
                {remindersExpiring.length}
              </span>
            </div>
            {remindersExpiring.length === 0 ? (
              <p className="text-xs text-slate-500 text-center py-8">
                No hay mensualidades por vencer en los próximos 5 días.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {remindersExpiring.map((c) => {
                  const waUrl = buildWhatsAppUrl(
                    c.phone,
                    `Hola ${c.fullName}, te saludamos de CAFMP Mulita Pérez. Tu mensualidad vence en ${c.daysLeft} día(s) (${formatDateBogota(c.expiresAt)}). ¡Renueva a tiempo para seguir entrenando y reservar tus clases!`
                  );
                  function handleExportCsv() {
    const header = [
      "Fecha y hora",
      "Codigo",
      "Cliente",
      "Documento",
      "Valor COP",
      "Metodo",
      "Inicio vigencia",
      "Vencimiento",
      "Confirmado por",
      "Notas",
    ];
    const rows = payments.map((p) => [
      formatDateTimeBogota(p.paidAt),
      p.clientCode,
      `"${p.clientName.replace(/"/g, '""')}"`,
      p.clientDocument,
      String(p.amountCop),
      METHOD_LABELS[p.paymentMethod],
      formatDateBogota(p.periodStart),
      formatDateBogota(p.periodEnd),
      `"${p.confirmedByName.replace(/"/g, '""')}"`,
      `"${(p.notes ?? "").replace(/"/g, '""')}"`,
    ]);
    const csv = [header.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob(["\uFEFF" + csv], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `pagos-cafmp-${formatBogotaDate(Date.now())}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
                    <div
                      key={c.id}
                      className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs text-slate-500">
                            {c.clientCode}
                          </span>
                          <span className="font-semibold text-sm text-slate-900">
                            {c.fullName}
                          </span>
                          <span className="rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                            Vence en {c.daysLeft} d ({formatDateBogota(c.expiresAt)})
                          </span>
                          {c.remindedToday && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                              <CheckCircle2 className="h-3 w-3" />
                              Enviado hoy
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">
                          WhatsApp: {c.phone}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {waUrl && (
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noreferrer"
                            onClick={() => void handleSendReminder(c.id)}
                            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold ${
                              c.remindedToday
                                ? "border border-emerald-300 bg-emerald-50 text-emerald-700"
                                : "bg-emerald-600 hover:bg-emerald-500 text-white"
                            }`}
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                            {c.remindedToday ? "Reenviar" : "Enviar WhatsApp"}
                          </a>
                        )}
                        <button
                          onClick={() => openRegisterModal(c.id)}
                          className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 cursor-pointer"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Pagar
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Group 2: Expired active clients */}
          <div className="rounded-2xl bg-white border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-5 py-3.5 bg-red-50 border-b border-red-200 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-red-950">
                  Mensualidad vencida (clientes activos)
                </h2>
                <p className="text-xs text-red-800">
                  No incluye cuentas marcadas como inactivas
                </p>
              </div>
              <span className="rounded-full bg-red-200/80 px-2.5 py-0.5 text-xs font-bold text-red-950">
                {remindersExpired.length}
              </span>
            </div>
            {remindersExpired.length === 0 ? (
              <p className="text-xs text-slate-500 text-center py-8">
                No hay clientes activos con mensualidad vencida.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {remindersExpired.map((c) => {
                  const waUrl = buildWhatsAppUrl(
                    c.phone,
                    `Hola ${c.fullName}, te saludamos de CAFMP Mulita Pérez. Tu mensualidad se encuentra vencida; renueva tu acceso para volver a reservar tus clases y seguir entrenando.`
                  );
                  function handleExportCsv() {
    const header = [
      "Fecha y hora",
      "Codigo",
      "Cliente",
      "Documento",
      "Valor COP",
      "Metodo",
      "Inicio vigencia",
      "Vencimiento",
      "Confirmado por",
      "Notas",
    ];
    const rows = payments.map((p) => [
      formatDateTimeBogota(p.paidAt),
      p.clientCode,
      `"${p.clientName.replace(/"/g, '""')}"`,
      p.clientDocument,
      String(p.amountCop),
      METHOD_LABELS[p.paymentMethod],
      formatDateBogota(p.periodStart),
      formatDateBogota(p.periodEnd),
      `"${p.confirmedByName.replace(/"/g, '""')}"`,
      `"${(p.notes ?? "").replace(/"/g, '""')}"`,
    ]);
    const csv = [header.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob(["\uFEFF" + csv], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `pagos-cafmp-${formatBogotaDate(Date.now())}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
                    <div
                      key={c.id}
                      className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs text-slate-500">
                            {c.clientCode}
                          </span>
                          <span className="font-semibold text-sm text-slate-900">
                            {c.fullName}
                          </span>
                          <span className="rounded-full bg-red-50 border border-red-200 px-2 py-0.5 text-[11px] font-semibold text-red-700">
                            {c.expiresAt
                              ? `Venció ${formatDateBogota(c.expiresAt)}`
                              : "Pendiente de primer pago"}
                          </span>
                          {c.remindedToday && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                              <CheckCircle2 className="h-3 w-3" />
                              Enviado hoy
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">
                          WhatsApp: {c.phone}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {waUrl && (
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noreferrer"
                            onClick={() => void handleSendReminder(c.id)}
                            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold ${
                              c.remindedToday
                                ? "border border-emerald-300 bg-emerald-50 text-emerald-700"
                                : "bg-emerald-600 hover:bg-emerald-500 text-white"
                            }`}
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                            {c.remindedToday ? "Reenviar" : "Enviar WhatsApp"}
                          </a>
                        )}
                        <button
                          onClick={() => openRegisterModal(c.id)}
                          className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 cursor-pointer"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Pagar
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="rounded-2xl bg-white border border-slate-200 shadow-sm overflow-hidden">
          {overdueClients.length === 0 ? (
            <div className="text-center py-12 px-4">
              <CheckCircle2 className="h-8 w-8 text-emerald-500 mx-auto mb-2" />
              <p className="text-sm font-medium text-slate-700">
                No hay clientes con mensualidad vencida o deuda pendiente
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {overdueClients.map((c) => (
                <div
                  key={c.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-slate-500">
                        {c.clientCode}
                      </span>
                      <span className="font-semibold text-slate-900 text-sm">
                        {c.fullName}
                      </span>
                      <MembershipBadge state={c.membership.logicalState} />
                    </div>
                    <p className="text-xs text-slate-500 mt-1">
                      Doc: {c.documentNumber} · Tel: {c.phone} · Venció:{" "}
                      {formatDateBogota(c.membership.expiresAt)}
                    </p>
                    {c.previousDebtCop > 0 && (
                      <p className="text-xs text-amber-700 font-medium mt-0.5">
                        Deuda histórica: {formatCop(c.previousDebtCop)}
                        {c.debtNote ? ` (${c.debtNote})` : ""}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {(() => {
                      const waUrl = buildWhatsAppUrl(
                        c.phone,
                        `Hola ${c.fullName}, te saludamos de MulitaGym. Te recordamos que tu mensualidad se encuentra vencida; renueva tu acceso para seguir entrenando y reservar tus clases.`
                      );
                      return waUrl ? (
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 px-3 py-2 text-xs font-semibold text-emerald-700"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          WhatsApp
                        </a>
                      ) : null;
                    })()}
                    <button
                      onClick={() => openRegisterModal(c.id)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Registrar pago
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Register Payment Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 overflow-y-auto">
          <div className="w-full max-w-md rounded-2xl bg-white shadow-xl border border-slate-200 overflow-hidden my-auto">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">
                Confirmar pago (30 días)
              </h2>
              <button
                onClick={() => setModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              {formError && (
                <div className="flex items-start gap-2 rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-red-700">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Cliente *
                </label>
                <select
                  required
                  value={selectedClientId}
                  onChange={(e) => setSelectedClientId(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  <option value="">Selecciona un cliente...</option>
                  {allClients.map((c) => (
                    <option key={c.id} value={String(c.id)}>
                      {c.clientCode} — {c.fullName} ({c.membership.logicalState})
                    </option>
                  ))}
                </select>
              </div>

              {selectedClient && (
                <div className="space-y-2">
                  <div
                    className={`rounded-xl border p-3 text-xs ${
                      selectedClient.membership.logicalState === "ACTIVA"
                        ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                        : "bg-slate-50 border-slate-200 text-slate-700"
                    }`}
                  >
                    {selectedClient.membership.logicalState === "ACTIVA" ? (
                      <>
                        <strong>Pago anticipado:</strong> vence el{" "}
                        <strong>
                          {formatDateBogota(
                            selectedClient.membership.expiresAt
                          )}
                        </strong>
                        . Al confirmar, se extenderá 30 días adicionales desde
                        esa fecha.
                      </>
                    ) : (
                      <>
                        <strong>Activación desde hoy:</strong> al confirmar el
                        pago, los 30 días comenzarán desde este momento.
                      </>
                    )}
                  </div>

                  {selectedClient.previousDebtCop > 0 && (
                    <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-800">
                      <strong>Deuda histórica:</strong>{" "}
                      {formatCop(selectedClient.previousDebtCop)}
                      {selectedClient.debtNote
                        ? ` — ${selectedClient.debtNote}`
                        : ""}
                      . Esto se conserva en el historial y no impide activar la
                      nueva mensualidad.
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Valor recibido (COP) *
                </label>
                <input
                  type="number"
                  required
                  min={1000}
                  step={500}
                  value={amountCop}
                  onChange={(e) => setAmountCop(e.target.value)}
                  placeholder="Ej. 80000"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Método de pago *
                </label>
                <select
                  value={paymentMethod}
                  onChange={(e) =>
                    setPaymentMethod(
                      e.target.value as PaymentRecord["paymentMethod"]
                    )
                  }
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  <option value="efectivo">Efectivo</option>
                  <option value="nequi">Nequi</option>
                  <option value="daviplata">Daviplata</option>
                  <option value="transferencia">Transferencia</option>
                  <option value="otros">Otros</option>
                </select>
              </div>

              {selectedClient?.membership.logicalState !== "ACTIVA" && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Fecha de inicio de vigencia (30 días) *
                  </label>
                  <input
                    type="date"
                    required
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    Si ya pagó hace días (ej. hace 13 días), pon esa fecha para
                    que el sistema cuente los 30 días desde entonces.
                  </p>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Notas (opcional)
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Ej. Comprobante #1234"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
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
                  Confirmar pago
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
