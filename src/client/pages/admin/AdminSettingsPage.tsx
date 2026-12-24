import { useEffect, useState, type FormEvent } from "react";
import { Settings, Loader2, CheckCircle2, AlertCircle } from "lucide-react";
import { apiFetch, ApiError, type PublicOrgInfo } from "../../lib/api";

interface SettingsResponse {
  cancellationHoursBefore: number;
  gymWhatsapp: string;
  defaultMonthlyPriceCop: number;
  organization: PublicOrgInfo | null;
}

interface AdminSettingsPageProps {
  onOrgUpdated?: (org: PublicOrgInfo) => void;
}

export function AdminSettingsPage({ onOrgUpdated }: AdminSettingsPageProps) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [defaultMonthlyPriceCop, setDefaultMonthlyPriceCop] = useState("80000");
  const [gymWhatsapp, setGymWhatsapp] = useState("");
  const [cancellationHoursBefore, setCancellationHoursBefore] = useState("2");
  const [orgName, setOrgName] = useState("CAFMP");
  const [orgSubtitle, setOrgSubtitle] = useState("");
  const [facebookUrl, setFacebookUrl] = useState("");
  const [facebookLabel, setFacebookLabel] = useState("");
  const [instagramUrl, setInstagramUrl] = useState("");
  const [instagramLabel, setInstagramLabel] = useState("");

  useEffect(() => {
    let active = true;
    apiFetch<SettingsResponse>("/api/admin/settings")
      .then((res) => {
        if (!active) return;
        setDefaultMonthlyPriceCop(String(res.defaultMonthlyPriceCop ?? 80000));
        setGymWhatsapp(res.gymWhatsapp ?? "");
        setCancellationHoursBefore(String(res.cancellationHoursBefore ?? 2));
        if (res.organization) {
          setOrgName(res.organization.name);
          setOrgSubtitle(res.organization.subtitle);
          setFacebookUrl(res.organization.facebookUrl);
          setFacebookLabel(res.organization.facebookLabel);
          setInstagramUrl(res.organization.instagramUrl);
          setInstagramLabel(res.organization.instagramLabel);
        }
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error ? err.message : "Error cargando configuración"
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSaved(false);
    setSaving(true);
    try {
      const res = await apiFetch<SettingsResponse>("/api/admin/settings", {
        method: "PUT",
        body: JSON.stringify({
          cancellationHoursBefore: Number(cancellationHoursBefore),
          gymWhatsapp: gymWhatsapp.trim(),
          defaultMonthlyPriceCop: Math.max(
            0,
            parseInt(defaultMonthlyPriceCop || "0", 10) || 0
          ),
          organizationName: orgName.trim(),
          organizationSubtitle: orgSubtitle.trim(),
          facebookUrl: facebookUrl.trim(),
          facebookLabel: facebookLabel.trim(),
          instagramUrl: instagramUrl.trim(),
          instagramLabel: instagramLabel.trim(),
        }),
      });
      setSaved(true);
      if (res.organization) {
        onOrgUpdated?.(res.organization);
      }
      setTimeout(() => setSaved(false), 3000);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Error guardando configuración"
      );
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-slate-500 text-sm gap-2">
        <Loader2 className="h-5 w-5 animate-spin text-emerald-600" />
        Cargando configuración...
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Configuración</h1>
        <p className="text-sm text-slate-500">
          Tarifas, reglas de reserva, WhatsApp e identidad de tu gimnasio
        </p>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-xl bg-red-50 border border-red-200 p-4 text-sm text-red-700">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        <div className="rounded-2xl bg-white border border-slate-200 p-6 shadow-sm space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <Settings className="h-4 w-4 text-emerald-600" />
            <h2 className="text-base font-bold text-slate-900">
              Operación y tarifas
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Mensualidad base (COP)
              </label>
              <input
                type="number"
                min={0}
                step={1000}
                value={defaultMonthlyPriceCop}
                onChange={(e) => setDefaultMonthlyPriceCop(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                WhatsApp del gimnasio
              </label>
              <input
                type="tel"
                value={gymWhatsapp}
                onChange={(e) => setGymWhatsapp(e.target.value)}
                placeholder="3115412303"
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Cancelación (horas antes)
              </label>
              <input
                type="number"
                min={0}
                max={48}
                value={cancellationHoursBefore}
                onChange={(e) => setCancellationHoursBefore(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-slate-200 p-6 shadow-sm space-y-4">
          <h2 className="text-base font-bold text-slate-900 border-b border-slate-100 pb-3">
            Marca y redes sociales
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nombre corto
              </label>
              <input
                type="text"
                required
                value={orgName}
                onChange={(e) => setOrgName(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nombre completo / Subtítulo
              </label>
              <input
                type="text"
                value={orgSubtitle}
                onChange={(e) => setOrgSubtitle(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Texto Facebook
              </label>
              <input
                type="text"
                value={facebookLabel}
                onChange={(e) => setFacebookLabel(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Enlace Facebook
              </label>
              <input
                type="url"
                value={facebookUrl}
                onChange={(e) => setFacebookUrl(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Texto Instagram
              </label>
              <input
                type="text"
                value={instagramLabel}
                onChange={(e) => setInstagramLabel(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Enlace Instagram
              </label>
              <input
                type="url"
                value={instagramUrl}
                onChange={(e) => setInstagramUrl(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
              />
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-3">
          {saved && (
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
              <CheckCircle2 className="h-4 w-4" />
              Cambios guardados
            </span>
          )}
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-zinc-950 hover:bg-emerald-600 disabled:opacity-60 px-5 py-2.5 text-sm font-bold text-white cursor-pointer transition-colors"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Guardar configuración
          </button>
        </div>
      </form>
    </div>
  );
}
