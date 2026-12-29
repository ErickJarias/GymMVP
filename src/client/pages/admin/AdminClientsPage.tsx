import { useEffect, useState, type FormEvent } from "react";
import {
  Search,
  UserPlus,
  Pencil,
  X,
  Loader2,
  AlertCircle,
  QrCode,
  Download,
  Copy,
  Check,
  Trash2,
  Activity,
} from "lucide-react";
import QRCode from "qrcode";
import { apiFetch, ApiError } from "../../lib/api";
import { formatCop, formatDateBogota } from "../../lib/format";
import {
  MembershipBadge,
  type LogicalMembershipState,
} from "../../components/StatusBadge";
import { AdminClientProgressModal } from "../../components/AdminClientProgressModal";
import { formatBogotaDate } from "@/shared/time";

export interface ClientItem {
  id: number;
  userId: number;
  clientCode: string;
  fullName: string;
  documentNumber: string;
  phone: string;
  email: string;
  enrolledAt: string;
  status: "active" | "inactive";
  previousDebtCop: number;
  debtNote: string | null;
  monthlyAttendanceCount?: number;
  membership: {
    logicalState: LogicalMembershipState;
    startsAt: number | null;
    expiresAt: number | null;
  };
}

interface AdminClientsPageProps {
  initialOpenCreate?: boolean;
  onConsumeOpenCreate?: () => void;
}

export function AdminClientsPage({
  initialOpenCreate = false,
  onConsumeOpenCreate,
}: AdminClientsPageProps) {
  const [clients, setClients] = useState<ClientItem[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalClients, setTotalClients] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<
    "all" | "active" | "inactive"
  >("all");

  const [modalOpen, setModalOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<ClientItem | null>(null);
  const [progressClient, setProgressClient] = useState<ClientItem | null>(null);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [copiedLink, setCopiedLink] = useState(false);

  // Form state
  const [fullName, setFullName] = useState("");
  const [documentNumber, setDocumentNumber] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [enrolledAt, setEnrolledAt] = useState(formatBogotaDate(Date.now()));
  const [status, setStatus] = useState<"active" | "inactive">("active");
  const [previousDebtCop, setPreviousDebtCop] = useState("0");
  const [debtNote, setDebtNote] = useState("");
  const [registerInitialPayment, setRegisterInitialPayment] = useState(false);
  const [initialAmountCop, setInitialAmountCop] = useState("");
  const [initialPaymentMethod, setInitialPaymentMethod] = useState<
    "efectivo" | "nequi" | "daviplata" | "transferencia" | "otros"
  >("efectivo");
  const [initialStartDate, setInitialStartDate] = useState(
    formatBogotaDate(Date.now())
  );
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  async function fetchClients(
    qVal: string,
    statusVal: string,
    pageNum = 1
  ) {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (qVal.trim()) params.set("q", qVal.trim());
      if (statusVal !== "all") params.set("status", statusVal);
      params.set("page", String(pageNum));
      params.set("limit", "25");
      const res = await apiFetch<{
        clients: ClientItem[];
        pagination?: { page: number; total: number; totalPages: number };
      }>(`/api/admin/clients?${params.toString()}`);
      setClients(res.clients);
      if (res.pagination) {
        setPage(res.pagination.page);
        setTotalClients(res.pagination.total);
        setTotalPages(res.pagination.totalPages);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error cargando clientes");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const handle = setTimeout(() => {
      void fetchClients(search, statusFilter, 1);
    }, 200);
    return () => clearTimeout(handle);
  }, [search, statusFilter]);

  useEffect(() => {
    if (initialOpenCreate) {
      openCreateModal();
      onConsumeOpenCreate?.();
    }
  }, [initialOpenCreate, onConsumeOpenCreate]);

  async function openQrModal() {
    const url = `${window.location.origin}/?registro=1`;
    const dataUrl = await QRCode.toDataURL(url, {
      width: 400,
      margin: 2,
      color: { dark: "#09090b", light: "#ffffff" },
    });
    setQrDataUrl(dataUrl);
    setCopiedLink(false);
    setQrModalOpen(true);
  }

  async function handleCopyQrLink() {
    const url = `${window.location.origin}/?registro=1`;
    await navigator.clipboard.writeText(url);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  }

  function openCreateModal() {
    setEditingClient(null);
    setFullName("");
    setDocumentNumber("");
    setPhone("");
    setEmail("");
    setPassword("");
    setEnrolledAt(formatBogotaDate(Date.now()));
    setStatus("active");
    setPreviousDebtCop("0");
    setDebtNote("");
    setRegisterInitialPayment(false);
    setInitialAmountCop("");
    setInitialPaymentMethod("efectivo");
    setInitialStartDate(formatBogotaDate(Date.now()));
    setConfirmDelete(false);
    setFormError(null);
    setModalOpen(true);
  }

  function openEditModal(client: ClientItem) {
    setEditingClient(client);
    setFullName(client.fullName);
    setDocumentNumber(client.documentNumber);
    setPhone(client.phone);
    setEmail(client.email);
    setPassword("");
    setEnrolledAt(client.enrolledAt);
    setStatus(client.status);
    setPreviousDebtCop(String(client.previousDebtCop ?? 0));
    setDebtNote(client.debtNote ?? "");
    setConfirmDelete(false);
    setFormError(null);
    setModalOpen(true);
  }

  async function handleDeleteClient() {
    if (!editingClient) return;
    setDeleting(true);
    setFormError(null);
    try {
      await apiFetch(`/api/admin/clients/${editingClient.id}`, {
        method: "DELETE",
      });
      setModalOpen(false);
      await fetchClients(search, statusFilter);
    } catch (err) {
      setFormError(
        err instanceof ApiError ? err.message : "Error eliminando cliente"
      );
    } finally {
      setDeleting(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    setSaving(true);

    const parsedDebt = Math.max(0, parseInt(previousDebtCop || "0", 10) || 0);

    try {
      if (editingClient) {
        await apiFetch(`/api/admin/clients/${editingClient.id}`, {
          method: "PUT",
          body: JSON.stringify({
            fullName,
            documentNumber,
            phone,
            email,
            password,
            enrolledAt,
            status,
            previousDebtCop: parsedDebt,
            debtNote: debtNote.trim() || null,
          }),
        });
      } else {
        const created = await apiFetch<{ client: ClientItem }>(
          "/api/admin/clients",
          {
            method: "POST",
            body: JSON.stringify({
              fullName,
              documentNumber,
              phone,
              email,
              password,
              enrolledAt,
              status,
              previousDebtCop: parsedDebt,
              debtNote: debtNote.trim() || undefined,
            }),
          }
        );

        if (registerInitialPayment) {
          const parsedInitialAmount = parseInt(initialAmountCop, 10);
          if (!Number.isFinite(parsedInitialAmount) || parsedInitialAmount <= 0) {
            setFormError(
              "Cliente creado, pero el valor del pago inicial debe ser mayor a 0. Regístralo en Pagos."
            );
            setSaving(false);
            await fetchClients(search, statusFilter);
            return;
          }
          await apiFetch("/api/admin/payments", {
            method: "POST",
            body: JSON.stringify({
              clientId: created.client.id,
              amountCop: parsedInitialAmount,
              paymentMethod: initialPaymentMethod,
              startDate: initialStartDate,
              idempotencyKey: crypto.randomUUID(),
              notes: "Pago inicial al registrar cliente",
            }),
          });
        }
      }
      setModalOpen(false);
      await fetchClients(search, statusFilter);
    } catch (err) {
      setFormError(
        err instanceof ApiError ? err.message : "Error guardando cliente"
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Clientes</h1>
          <p className="text-sm text-slate-500">
            Registro, edición y consulta de clientes activos e inactivos
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => void openQrModal()}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-700 transition-colors cursor-pointer"
          >
            <QrCode className="h-4 w-4 text-emerald-600" />
            QR de registro
          </button>
          <button
            onClick={openCreateModal}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors cursor-pointer"
          >
            <UserPlus className="h-4 w-4" />
            Nuevo cliente
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nombre, documento o código (ej. MG-0001)..."
            className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
        </div>

        <div className="inline-flex rounded-xl border border-slate-300 bg-white p-1 self-start">
          {(
            [
              { id: "all", label: "Todos" },
              { id: "active", label: "Activos" },
              { id: "inactive", label: "Inactivos" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                statusFilter === tab.id
                  ? "bg-slate-900 text-white"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="rounded-xl bg-red-50 border border-red-200 p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* List */}
      <div className="rounded-2xl bg-white border border-slate-200 shadow-sm overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center py-12 text-slate-500 text-sm gap-2">
            <Loader2 className="h-4 w-4 animate-spin text-emerald-600" />
            Cargando clientes...
          </div>
        ) : clients.length === 0 ? (
          <div className="text-center py-12 px-4">
            <p className="text-sm font-medium text-slate-700">
              No se encontraron clientes
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Prueba con otro término de búsqueda o registra el primer cliente.
            </p>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500 uppercase tracking-wide">
                    <th className="py-3 px-4">Código</th>
                    <th className="py-3 px-4">Cliente</th>
                    <th className="py-3 px-4">Documento</th>
                    <th className="py-3 px-4">Contacto</th>
                    <th className="py-3 px-4">Membresía</th>
                    <th className="py-3 px-4">Vencimiento</th>
                    <th className="py-3 px-4 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {clients.map((c) => (
                    <tr key={c.id} className="hover:bg-slate-50/80">
                      <td className="py-3.5 px-4 font-mono text-xs font-semibold text-slate-700">
                        {c.clientCode}
                      </td>
                      <td className="py-3.5 px-4">
                        <p className="font-semibold text-slate-900">
                          {c.fullName}
                        </p>
                        <p className="text-xs text-slate-500">
                          Inscrito: {c.enrolledAt} ·{" "}
                          <span className="font-medium text-emerald-700">
                            {c.monthlyAttendanceCount ?? 0} asist. mes
                          </span>
                        </p>
                        {c.previousDebtCop > 0 && (
                          <p className="text-xs text-amber-700 font-medium mt-0.5">
                            Deuda histórica: {formatCop(c.previousDebtCop)}
                          </p>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-slate-700">
                        {c.documentNumber}
                      </td>
                      <td className="py-3.5 px-4">
                        <p className="text-slate-700">{c.phone}</p>
                        <p className="text-xs text-slate-500">{c.email}</p>
                      </td>
                      <td className="py-3.5 px-4">
                        <MembershipBadge state={c.membership.logicalState} />
                      </td>
                      <td className="py-3.5 px-4 text-slate-600 text-xs">
                        {formatDateBogota(c.membership.expiresAt)}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            onClick={() => setProgressClient(c)}
                            className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 cursor-pointer"
                          >
                            <Activity className="h-3.5 w-3.5" />
                            Progreso
                          </button>
                          <button
                            onClick={() => openEditModal(c)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Editar
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-slate-100">
              {clients.map((c) => (
                <div key={c.id} className="p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="font-mono text-xs font-semibold text-slate-500">
                        {c.clientCode}
                      </span>
                      <p className="font-semibold text-slate-900">
                        {c.fullName}
                      </p>
                    </div>
                    <MembershipBadge state={c.membership.logicalState} />
                  </div>
                  <div className="text-xs text-slate-600 space-y-0.5">
                    <p>Doc: {c.documentNumber} · Tel: {c.phone}</p>
                    <p>{c.email}</p>
                    <p>
                      Vence: {formatDateBogota(c.membership.expiresAt)} ·
                      Inscrito: {c.enrolledAt} ·{" "}
                      <span className="font-semibold text-emerald-700">
                        {c.monthlyAttendanceCount ?? 0} asist. mes
                      </span>
                    </p>
                    {c.previousDebtCop > 0 && (
                      <p className="text-amber-700 font-medium">
                        Deuda histórica: {formatCop(c.previousDebtCop)}
                      </p>
                    )}
                  </div>
                  <div className="pt-1 flex items-center gap-2">
                    <button
                      onClick={() => setProgressClient(c)}
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 cursor-pointer"
                    >
                      <Activity className="h-3.5 w-3.5" />
                      Progreso
                    </button>
                    <button
                      onClick={() => openEditModal(c)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Editar
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-slate-600 bg-white border border-slate-200 rounded-xl px-4 py-2.5">
          <span>
            Página <strong>{page}</strong> de <strong>{totalPages}</strong> (
            {totalClients} clientes)
          </span>
          <div className="flex items-center gap-2">
            <button
              disabled={page <= 1}
              onClick={() => void fetchClients(search, statusFilter, page - 1)}
              className="rounded-lg border border-slate-300 px-3 py-1 font-semibold disabled:opacity-40 cursor-pointer"
            >
              Anterior
            </button>
            <button
              disabled={page >= totalPages}
              onClick={() => void fetchClients(search, statusFilter, page + 1)}
              className="rounded-lg border border-slate-300 px-3 py-1 font-semibold disabled:opacity-40 cursor-pointer"
            >
              Siguiente
            </button>
          </div>
        </div>
      )}

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 overflow-y-auto">
          <div className="w-full max-w-lg rounded-2xl bg-white shadow-xl border border-slate-200 overflow-hidden my-auto">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">
                {editingClient
                  ? `Editar cliente (${editingClient.clientCode})`
                  : "Registrar nuevo cliente"}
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

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nombre completo *
                  </label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Número de documento *
                  </label>
                  <input
                    type="text"
                    required
                    value={documentNumber}
                    onChange={(e) => setDocumentNumber(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Teléfono *
                  </label>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Correo electrónico *
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {editingClient
                      ? "Nueva contraseña (dejar vacío para no cambiar)"
                      : "Contraseña de acceso *"}
                  </label>
                  <input
                    type="password"
                    required={!editingClient}
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Mínimo 6 caracteres"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Fecha de inscripción *
                  </label>
                  <input
                    type="date"
                    required
                    value={enrolledAt}
                    onChange={(e) => setEnrolledAt(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Estado *
                  </label>
                  <select
                    value={status}
                    onChange={(e) =>
                      setStatus(e.target.value as "active" | "inactive")
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-white"
                  >
                    <option value="active">Activo</option>
                    <option value="inactive">Inactivo</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Deuda anterior (COP, opcional)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={1000}
                    value={previousDebtCop}
                    onChange={(e) => setPreviousDebtCop(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nota de deuda (opcional)
                  </label>
                  <input
                    type="text"
                    value={debtNote}
                    onChange={(e) => setDebtNote(e.target.value)}
                    placeholder="Ej. Saldo mes anterior"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                {!editingClient && (
                  <div className="sm:col-span-2 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 space-y-3">
                    <label className="flex items-center gap-2 text-xs font-bold text-emerald-900 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={registerInitialPayment}
                        onChange={(e) =>
                          setRegisterInitialPayment(e.target.checked)
                        }
                        className="rounded border-emerald-400 text-emerald-600 focus:ring-emerald-500"
                      />
                      ¿Ya pagó su mensualidad? (Activar 30 días ahora)
                    </label>

                    {registerInitialPayment && (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                            Valor pagado (COP) *
                          </label>
                          <input
                            type="number"
                            required={registerInitialPayment}
                            min={1000}
                            step={500}
                            value={initialAmountCop}
                            onChange={(e) =>
                              setInitialAmountCop(e.target.value)
                            }
                            placeholder="Ej. 80000"
                            className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                            Método *
                          </label>
                          <select
                            value={initialPaymentMethod}
                            onChange={(e) =>
                              setInitialPaymentMethod(
                                e.target.value as typeof initialPaymentMethod
                              )
                            }
                            className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-xs"
                          >
                            <option value="efectivo">Efectivo</option>
                            <option value="nequi">Nequi</option>
                            <option value="daviplata">Daviplata</option>
                            <option value="transferencia">Transferencia</option>
                            <option value="otros">Otros</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                            Inicio de vigencia *
                          </label>
                          <input
                            type="date"
                            required={registerInitialPayment}
                            value={initialStartDate}
                            onChange={(e) =>
                              setInitialStartDate(e.target.value)
                            }
                            className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-xs"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="pt-2 flex flex-wrap items-center justify-between gap-2">
                <div>
                  {editingClient &&
                    (!confirmDelete ? (
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(true)}
                        className="inline-flex items-center gap-1 rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 px-3 py-2 text-xs font-semibold text-red-700 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Eliminar
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={deleting}
                        onClick={() => void handleDeleteClient()}
                        className="inline-flex items-center gap-1 rounded-xl bg-red-600 hover:bg-red-700 px-3 py-2 text-xs font-bold text-white cursor-pointer"
                      >
                        {deleting ? "Eliminando..." : "Confirmar eliminación"}
                      </button>
                    ))}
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
                    {editingClient ? "Guardar cambios" : "Registrar cliente"}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* QR Self-Registration Modal */}
      {qrModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 overflow-y-auto">
          <div className="w-full max-w-sm rounded-3xl bg-white shadow-xl border border-slate-200 overflow-hidden my-auto">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">
                QR de Auto-registro
              </h2>
              <button
                onClick={() => setQrModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-6 text-center space-y-4">
              <p className="text-xs text-slate-600">
                Imprime este QR y pégalo en el gimnasio. Tus clientes se
                registran solos y luego tú solo confirmas su pago.
              </p>
              {qrDataUrl && (
                <div className="inline-block p-3 rounded-2xl bg-white border-2 border-zinc-950 shadow-sm">
                  <img
                    src={qrDataUrl}
                    alt="Código QR de registro CAFMP"
                    className="h-52 w-52 mx-auto"
                  />
                  <p className="text-[11px] font-extrabold text-zinc-900 mt-1">
                    CAFMP · MULITA PÉREZ
                  </p>
                </div>
              )}
              <div className="flex flex-col sm:flex-row gap-2">
                <a
                  href={qrDataUrl}
                  download="qr-registro-cafmp.png"
                  className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-zinc-950 hover:bg-emerald-600 px-3.5 py-2.5 text-xs font-bold text-white transition-colors"
                >
                  <Download className="h-3.5 w-3.5" />
                  Descargar PNG
                </a>
                <button
                  type="button"
                  onClick={() => void handleCopyQrLink()}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-3.5 py-2.5 text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  {copiedLink ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                      ¡Copiado!
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copiar enlace
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {progressClient && (
        <AdminClientProgressModal
          clientId={progressClient.id}
          clientName={progressClient.fullName}
          clientCode={progressClient.clientCode}
          onClose={() => setProgressClient(null)}
        />
      )}
    </div>
  );
}
