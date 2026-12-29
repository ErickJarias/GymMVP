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
  Search,
  DollarSign,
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

const METHOD_LABELS: Record<PaymentRecord["paymentMethod"], string> = {
  efectivo: "Efectivo",
  nequi: "Nequi",
  daviplata: "Daviplata",
  transferencia: "Transferencia",
  otros: "Otros",
};

interface AdminPaymentsPageProps {
  initialOpenRegister?: boolean;
  initialClientId?: number;
  initialSubTab?: "history" | "overdue" | "reminders";
  onConsumeOpenRegister?: () => void;
}

export function AdminPaymentsPage({
  initialOpenRegister = false,
  initialClientId,
  initialSubTab,
  onConsumeOpenRegister,
}: AdminPaymentsPageProps) {
  const [subTab, setSubTab] = useState<"history" | "overdue" | "reminders">(
    initialSubTab ?? "history"
  );
  const [search, setSearch] = useState("");
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [payPage, setPayPage] = useState(1);
  const [payTotalPages, setPayTotalPages] = useState(1);
  const [overdueClients, setOverdueClients] = useState<ClientItem[]>([]);
  const [remindersExpiring, setRemindersExpiring] = useState<
    ReminderClientItem[]
  >([]);
  const [remindersExpired, setRemindersExpired] = useState<
    ReminderClientItem[]
  >([]);
  const [allClients, setAllClients] = useState<ClientItem[]>([]);
  const [defaultMonthlyPriceCop, setDefaultMonthlyPriceCop] = useState(80000);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Register payment modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [clientQuery, setClientQuery] = useState("");
  const [selectedClientId, setSelectedClientId] = useState<string>("");
  const [amountCop, setAmountCop] = useState("");
  const [paymentMethod, setPaymentMethod] =
    useState<PaymentRecord["paymentMethod"]>("efectivo");
  const [durationMode, setDurationMode] = useState<"month" | "days">("month");
  const [customDays, setCustomDays] = useState("15");
  const [startDate, setStartDate] = useState(() =>
    formatBogotaDate(Date.now())
  );
  const [hasDebtBalance, setHasDebtBalance] = useState(false);
  const [debtAddedCop, setDebtAddedCop] = useState("");
  const [notes, setNotes] = useState("");
  const [idempotencyKey, setIdempotencyKey] = useState("");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Settle existing debt modal state
  const [debtModalClient, setDebtModalClient] = useState<ClientItem | null>(
    null
  );
  const [debtPayAmount, setDebtPayAmount] = useState("");
  const [debtPayMethod, setDebtPayMethod] =
    useState<PaymentRecord["paymentMethod"]>("efectivo");
  const [debtPayNotes, setDebtPayNotes] = useState("");
  const [debtIdempotencyKey, setDebtIdempotencyKey] = useState("");
  const [debtSaving, setDebtSaving] = useState(false);
  const [debtError, setDebtError] = useState<string | null>(null);

  async function loadAll(pageNum = payPage) {
    setLoading(true);
    setError(null);
    try {
      const [payRes, overdueRes, remindersRes, clientsRes, settingsRes] =
        await Promise.all([
          apiFetch<{
            payments: PaymentRecord[];
            pagination?: { page: number; totalPages: number };
          }>(`/api/admin/payments?page=${pageNum}&limit=25`),
          apiFetch<{ overdue: ClientItem[] }>("/api/admin/payments/overdue"),
          apiFetch<{
            expiringSoon: ReminderClientItem[];
            expired: ReminderClientItem[];
          }>("/api/admin/payments/reminders"),
          apiFetch<{ clients: ClientItem[] }>(
            "/api/admin/clients?limit=100"
          ),
          apiFetch<{ defaultMonthlyPriceCop: number }>(
            "/api/admin/settings"
          ),
        ]);
      setPayments(payRes.payments);
      if (payRes.pagination) {
        setPayPage(payRes.pagination.page);
        setPayTotalPages(payRes.pagination.totalPages);
      }
      setOverdueClients(overdueRes.overdue);
      setRemindersExpiring(remindersRes.expiringSoon);
      setRemindersExpired(remindersRes.expired);
      setAllClients(clientsRes.clients);
      setDefaultMonthlyPriceCop(settingsRes.defaultMonthlyPriceCop ?? 80000);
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
    if (initialOpenRegister && !loading) {
      openRegisterModal(initialClientId);
      onConsumeOpenRegister?.();
    }
  }, [initialOpenRegister, initialClientId, loading, onConsumeOpenRegister]);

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
    setSelectedClientId(preselectedClientId ? String(preselectedClientId) : "");
    setClientQuery("");
    setAmountCop(
      defaultMonthlyPriceCop > 0 ? String(defaultMonthlyPriceCop) : ""
    );
    setPaymentMethod("efectivo");
    setDurationMode("month");
    setCustomDays("15");
    setStartDate(formatBogotaDate(Date.now()));
    setHasDebtBalance(false);
    setDebtAddedCop("");
    setNotes("");
    setIdempotencyKey(crypto.randomUUID());
    setFormError(null);
    setModalOpen(true);
  }

  function openDebtModal(client: ClientItem) {
    setDebtModalClient(client);
    setDebtPayAmount(String(client.previousDebtCop));
    setDebtPayMethod("efectivo");
    setDebtPayNotes("");
    setDebtIdempotencyKey(crypto.randomUUID());
    setDebtError(null);
  }

  const selectedClient = allClients.find(
    (c) => String(c.id) === selectedClientId
  );

  const filteredModalClients = allClients.filter((c) => {
    const q = clientQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      c.fullName.toLowerCase().includes(q) ||
      c.documentNumber.toLowerCase().includes(q) ||
      c.clientCode.toLowerCase().includes(q)
    );
  });

  function handleAmountChange(val: string) {
    setAmountCop(val);
    const num = parseInt(val, 10);
    if (
      durationMode === "month" &&
      defaultMonthlyPriceCop > 0 &&
      Number.isFinite(num) &&
      num > 0 &&
      num < defaultMonthlyPriceCop
    ) {
      setHasDebtBalance(true);
      setDebtAddedCop(String(defaultMonthlyPriceCop - num));
    } else if (
      Number.isFinite(num) &&
      num >= defaultMonthlyPriceCop &&
      hasDebtBalance
    ) {
      setHasDebtBalance(false);
      setDebtAddedCop("");
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!selectedClientId) {
      setFormError("Busca y selecciona un cliente primero");
      return;
    }
    const parsedAmount = parseInt(amountCop, 10);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setFormError("Ingresa un valor válido mayor a 0 en pesos colombianos");
      return;
    }
    const durationDays =
      durationMode === "month"
        ? 30
        : Math.max(1, parseInt(customDays || "1", 10) || 1);
    const parsedDebt = hasDebtBalance
      ? Math.max(0, parseInt(debtAddedCop || "0", 10) || 0)
      : 0;

    setFormError(null);
    setSaving(true);
    try {
      await apiFetch("/api/admin/payments", {
        method: "POST",
        body: JSON.stringify({
          clientId: Number(selectedClientId),
          amountCop: parsedAmount,
          paymentMethod,
          durationDays,
          debtAddedCop: parsedDebt,
          startDate:
            selectedClient?.membership.logicalState === "ACTIVA"
              ? undefined
              : startDate,
          idempotencyKey,
          notes:
            notes.trim() ||
            (durationDays !== 30 ? `Plan de ${durationDays} días` : undefined),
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

  async function handleSettleDebt(e: FormEvent) {
    e.preventDefault();
    if (!debtModalClient) return;
    const parsedAmount = parseInt(debtPayAmount, 10);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setDebtError("Ingresa un valor válido mayor a 0");
      return;
    }

    setDebtError(null);
    setDebtSaving(true);
    try {
      await apiFetch("/api/admin/payments/settle-debt", {
        method: "POST",
        body: JSON.stringify({
          clientId: debtModalClient.id,
          amountCop: parsedAmount,
          paymentMethod: debtPayMethod,
          idempotencyKey: debtIdempotencyKey,
          notes: debtPayNotes.trim() || undefined,
        }),
      });
      setDebtModalClient(null);
      await loadAll();
    } catch (err) {
      setDebtError(
        err instanceof ApiError ? err.message : "Error registrando abono"
      );
    } finally {
      setDebtSaving(false);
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

  const qLower = search.trim().toLowerCase();
  const filteredPayments = payments.filter(
    (p) =>
      !qLower ||
      p.clientName.toLowerCase().includes(qLower) ||
      p.clientDocument.toLowerCase().includes(qLower) ||
      p.clientCode.toLowerCase().includes(qLower)
  );
  const filteredOverdue = overdueClients.filter(
    (c) =>
      !qLower ||
      c.fullName.toLowerCase().includes(qLower) ||
      c.documentNumber.toLowerCase().includes(qLower) ||
      c.clientCode.toLowerCase().includes(qLower)
  );
  const filteredExpiring = remindersExpiring.filter(
    (c) =>
      !qLower ||
      c.fullName.toLowerCase().includes(qLower) ||
      c.clientCode.toLowerCase().includes(qLower)
  );
  const filteredExpired = remindersExpired.filter(
    (c) =>
      !qLower ||
      c.fullName.toLowerCase().includes(qLower) ||
      c.clientCode.toLowerCase().includes(qLower)
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Pagos y Mensualidades
          </h1>
          <p className="text-sm text-slate-500">
            Confirma pagos, abonos, planes por días y recordatorios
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

      {/* Search + Sub-tabs */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="inline-flex flex-wrap rounded-xl border border-slate-300 bg-white p-1 gap-1 self-start">
          <button
            onClick={() => setSubTab("history")}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              subTab === "history"
                ? "bg-slate-900 text-white"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <CreditCard className="h-3.5 w-3.5" />
            Historial ({filteredPayments.length})
          </button>
          <button
            onClick={() => setSubTab("reminders")}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              subTab === "reminders"
                ? "bg-slate-900 text-white"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <MessageCircle className="h-3.5 w-3.5" />
            Recordatorios ({filteredExpiring.length + filteredExpired.length})
          </button>
          <button
            onClick={() => setSubTab("overdue")}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              subTab === "overdue"
                ? "bg-slate-900 text-white"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <AlertTriangle className="h-3.5 w-3.5" />
            Vencidos y deudas ({filteredOverdue.length})
          </button>
        </div>

        <div className="relative w-full md:w-72">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filtrar por nombre, doc o código..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
        </div>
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
          {filteredPayments.length === 0 ? (
            <div className="text-center py-12 px-4">
              <p className="text-sm font-medium text-slate-700">
                No hay pagos que coincidan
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
                      <th className="py-3 px-4">Vigencia</th>
                      <th className="py-3 px-4">Confirmado por</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {filteredPayments.map((p) => (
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
                          {p.notes && (
                            <p className="text-[11px] text-slate-500 mt-0.5">
                              {p.notes}
                            </p>
                          )}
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
                {filteredPayments.map((p) => (
                  <div key={p.id} className="p-4 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900 text-sm truncate">
                        {p.clientName}
                      </span>
                      <span className="font-bold text-emerald-700 text-sm shrink-0">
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
                    {p.notes && (
                      <p className="text-[11px] text-slate-500">{p.notes}</p>
                    )}
                  </div>
                ))}
              </div>
              {payTotalPages > 1 && (
                <div className="flex items-center justify-between text-xs text-slate-600 border-t border-slate-200 px-4 py-3 bg-slate-50">
                  <span>
                    Página <strong>{payPage}</strong> de{" "}
                    <strong>{payTotalPages}</strong>
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      disabled={payPage <= 1}
                      onClick={() => void loadAll(payPage - 1)}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-1 font-semibold disabled:opacity-40 cursor-pointer"
                    >
                      Anterior
                    </button>
                    <button
                      disabled={payPage >= payTotalPages}
                      onClick={() => void loadAll(payPage + 1)}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-1 font-semibold disabled:opacity-40 cursor-pointer"
                    >
                      Siguiente
                    </button>
                  </div>
                </div>
              )}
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
                {filteredExpiring.length}
              </span>
            </div>
            {filteredExpiring.length === 0 ? (
              <p className="text-xs text-slate-500 text-center py-8">
                No hay mensualidades por vencer en los próximos 5 días.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {filteredExpiring.map((c) => {
                  const waUrl = buildWhatsAppUrl(
                    c.phone,
                    `Hola ${c.fullName}, te saludamos de CAFMP Mulita Pérez. Tu mensualidad vence en ${c.daysLeft} día(s) (${formatDateBogota(c.expiresAt)}). ¡Renueva a tiempo para seguir entrenando y reservar tus clases!`
                  );
                  return (
                    <div
                      key={c.id}
                      className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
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
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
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
                          Cobrar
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
                {filteredExpired.length}
              </span>
            </div>
            {filteredExpired.length === 0 ? (
              <p className="text-xs text-slate-500 text-center py-8">
                No hay clientes activos con mensualidad vencida.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {filteredExpired.map((c) => {
                  const waUrl = buildWhatsAppUrl(
                    c.phone,
                    `Hola ${c.fullName}, te saludamos de CAFMP Mulita Pérez. Tu mensualidad se encuentra vencida; renueva tu acceso para volver a reservar tus clases y seguir entrenando.`
                  );
                  return (
                    <div
                      key={c.id}
                      className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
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
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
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
                          Cobrar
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
          {filteredOverdue.length === 0 ? (
            <div className="text-center py-12 px-4">
              <CheckCircle2 className="h-8 w-8 text-emerald-500 mx-auto mb-2" />
              <p className="text-sm font-medium text-slate-700">
                No hay clientes con mensualidad vencida o deuda pendiente
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {filteredOverdue.map((c) => (
                <div
                  key={c.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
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
                      <p className="text-xs text-amber-700 font-semibold mt-0.5">
                        Deuda pendiente: {formatCop(c.previousDebtCop)}
                        {c.debtNote ? ` (${c.debtNote})` : ""}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {(() => {
                      const waUrl = buildWhatsAppUrl(
                        c.phone,
                        c.previousDebtCop > 0
                          ? `Hola ${c.fullName}, te saludamos de CAFMP Mulita Pérez. Tienes un saldo pendiente de ${formatCop(c.previousDebtCop)}. ¡Contáctanos para ponerte al día!`
                          : `Hola ${c.fullName}, te saludamos de CAFMP Mulita Pérez. Te recordamos que tu mensualidad se encuentra vencida; renueva tu acceso para seguir entrenando.`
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
                    {c.previousDebtCop > 0 && (
                      <button
                        onClick={() => openDebtModal(c)}
                        className="inline-flex items-center justify-center gap-1 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 px-3 py-2 text-xs font-semibold text-amber-800 cursor-pointer"
                      >
                        <DollarSign className="h-3.5 w-3.5" />
                        Abonar deuda
                      </button>
                    )}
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
                Confirmar pago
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

              {/* Searchable Client Picker */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Cliente *
                </label>
                {selectedClient ? (
                  <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-3 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 truncate">
                        {selectedClient.clientCode} — {selectedClient.fullName}
                      </p>
                      <p className="text-xs text-slate-600">
                        Doc: {selectedClient.documentNumber} ·{" "}
                        {selectedClient.membership.logicalState}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedClientId("")}
                      className="text-xs font-semibold text-emerald-800 hover:underline shrink-0 cursor-pointer"
                    >
                      Cambiar
                    </button>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <div className="relative">
                      <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={clientQuery}
                        onChange={(e) => setClientQuery(e.target.value)}
                        placeholder="Escribe nombre, documento o código..."
                        className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>
                    <div className="max-h-36 overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100">
                      {filteredModalClients.length === 0 ? (
                        <p className="text-xs text-slate-500 p-3 text-center">
                          Sin resultados
                        </p>
                      ) : (
                        filteredModalClients.slice(0, 25).map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => setSelectedClientId(String(c.id))}
                            className="w-full text-left px-3 py-2 hover:bg-emerald-50 flex items-center justify-between gap-2 cursor-pointer"
                          >
                            <span className="text-xs font-semibold text-slate-800 truncate">
                              {c.clientCode} · {c.fullName} ({c.documentNumber})
                            </span>
                            <MembershipBadge state={c.membership.logicalState} />
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                )}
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
                        . Se extenderá desde esa fecha.
                      </>
                    ) : (
                      <>
                        <strong>Activación:</strong> los días comenzarán desde la
                        fecha de inicio seleccionada.
                      </>
                    )}
                  </div>

                  <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 text-xs text-slate-700 flex items-center justify-between">
                    <span>Asistencias confirmadas este mes</span>
                    <span className="font-bold text-slate-900">
                      {selectedClient.monthlyAttendanceCount ?? 0} clase(s)
                    </span>
                  </div>

                  {selectedClient.previousDebtCop > 0 && (
                    <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-800">
                      <strong>Deuda histórica:</strong>{" "}
                      {formatCop(selectedClient.previousDebtCop)}. No impide esta
                      renovación.
                    </div>
                  )}
                </div>
              )}

              {/* Duration Mode: 30 days vs custom days */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Duración del acceso *
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setDurationMode("month")}
                    className={`py-2 px-3 rounded-xl text-xs font-semibold border cursor-pointer ${
                      durationMode === "month"
                        ? "bg-slate-900 text-white border-slate-900"
                        : "bg-white text-slate-700 border-slate-300"
                    }`}
                  >
                    Mes completo (30 días)
                  </button>
                  <button
                    type="button"
                    onClick={() => setDurationMode("days")}
                    className={`py-2 px-3 rounded-xl text-xs font-semibold border cursor-pointer ${
                      durationMode === "days"
                        ? "bg-slate-900 text-white border-slate-900"
                        : "bg-white text-slate-700 border-slate-300"
                    }`}
                  >
                    Solo por días
                  </button>
                </div>
                {durationMode === "days" && (
                  <div className="mt-2 flex items-center gap-2">
                    <input
                      type="number"
                      min={1}
                      max={365}
                      value={customDays}
                      onChange={(e) => setCustomDays(e.target.value)}
                      className="w-24 px-3 py-2 rounded-xl border border-slate-300 text-sm font-semibold"
                    />
                    <span className="text-xs text-slate-600">
                      días de acceso (ej. 1, 7, 15)
                    </span>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Valor recibido hoy (COP) *
                  </label>
                  <input
                    type="number"
                    required
                    min={1000}
                    step={500}
                    value={amountCop}
                    onChange={(e) => handleAmountChange(e.target.value)}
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
              </div>

              {/* Partial Payment / Pending Debt Option */}
              <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 space-y-2">
                <label className="flex items-center gap-2 text-xs font-bold text-amber-950 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={hasDebtBalance}
                    onChange={(e) => setHasDebtBalance(e.target.checked)}
                    className="rounded border-amber-400 text-amber-600"
                  />
                  ¿Queda debiendo un saldo de este mes?
                </label>
                {hasDebtBalance && (
                  <div className="space-y-1">
                    <label className="block text-[11px] font-semibold text-amber-900">
                      Saldo que queda debiendo (COP)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={500}
                      value={debtAddedCop}
                      onChange={(e) => setDebtAddedCop(e.target.value)}
                      placeholder="Ej. 30000"
                      className="w-full px-3 py-2 rounded-lg border border-amber-300 bg-white text-xs font-semibold"
                    />
                    <p className="text-[11px] text-amber-800">
                      El Dashboard sumará solo lo recibido hoy; el saldo quedará
                      en <strong>Vencidos y deudas</strong>.
                    </p>
                  </div>
                )}
              </div>

              {selectedClient?.membership.logicalState !== "ACTIVA" && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Fecha de inicio de vigencia *
                  </label>
                  <input
                    type="date"
                    required
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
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

      {/* Settle Existing Debt Modal */}
      {debtModalClient && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 overflow-y-auto">
          <div className="w-full max-w-sm rounded-2xl bg-white shadow-xl border border-slate-200 overflow-hidden my-auto">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">
                Abonar deuda ({debtModalClient.clientCode})
              </h2>
              <button
                onClick={() => setDebtModalClient(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSettleDebt} className="p-5 space-y-3.5">
              {debtError && (
                <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-red-700">
                  {debtError}
                </div>
              )}
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900">
                <strong>{debtModalClient.fullName}</strong> debe{" "}
                <strong>{formatCop(debtModalClient.previousDebtCop)}</strong>.
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Valor que abona hoy (COP) *
                </label>
                <input
                  type="number"
                  required
                  min={500}
                  step={500}
                  value={debtPayAmount}
                  onChange={(e) => setDebtPayAmount(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Método *
                </label>
                <select
                  value={debtPayMethod}
                  onChange={(e) =>
                    setDebtPayMethod(
                      e.target.value as PaymentRecord["paymentMethod"]
                    )
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                >
                  <option value="efectivo">Efectivo</option>
                  <option value="nequi">Nequi</option>
                  <option value="daviplata">Daviplata</option>
                  <option value="transferencia">Transferencia</option>
                  <option value="otros">Otros</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nota (opcional)
                </label>
                <input
                  type="text"
                  value={debtPayNotes}
                  onChange={(e) => setDebtPayNotes(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDebtModalClient(null)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={debtSaving}
                  className="rounded-xl bg-emerald-600 hover:bg-emerald-700 px-4 py-2 text-xs font-bold text-white cursor-pointer"
                >
                  {debtSaving ? "Guardando..." : "Confirmar abono"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
