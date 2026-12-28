import { useEffect, useState, type FormEvent } from "react";
import {
  Activity,
  AlertCircle,
  Edit3,
  Loader2,
  Ruler,
  Scale,
  TrendingUp,
  UserCheck,
  X,
} from "lucide-react";
import { apiFetch, ApiError } from "../lib/api";

interface ProgressEvaluation {
  id: number;
  evaluatedAt: string;
  weightKg: number | null;
  heightCm: number | null;
  chestCm: number | null;
  waistCm: number | null;
  hipCm: number | null;
  armCm: number | null;
  thighCm: number | null;
  bodyFatPct: number | null;
  bmi: number | null;
  notes: string | null;
  evaluatorName: string | null;
}

interface ProgressProfile {
  id: number;
  clientCode: string;
  fullName: string;
  birthDate: string | null;
  gender: "M" | "F" | "other" | null;
  fitnessGoal: string | null;
  emergencyContact: string | null;
}

function formatDelta(
  current: number | null,
  previous: number | null,
  unit: string
): { text: string; diff: number } | null {
  if (current === null || previous === null) return null;
  const diff = Math.round((current - previous) * 10) / 10;
  const text =
    diff === 0 ? `0 ${unit}` : `${diff > 0 ? "+" : ""}${diff} ${unit}`;
  return { text, diff };
}

function EvolutionChart({
  evaluations,
}: {
  evaluations: ProgressEvaluation[];
}) {
  const [metric, setMetric] = useState<"weightKg" | "waistCm">("weightKg");

  // Chronological order (oldest -> newest)
  const points = [...evaluations]
    .reverse()
    .filter((e) => e[metric] !== null)
    .map((e) => ({
      date: e.evaluatedAt,
      value: e[metric] as number,
    }));

  const hasWeight = evaluations.filter((e) => e.weightKg !== null).length >= 2;
  const hasWaist = evaluations.filter((e) => e.waistCm !== null).length >= 2;

  if (!hasWeight && !hasWaist) {
    return null;
  }

  // Fallback if active metric has < 2 points
  const activeMetric =
    metric === "weightKg" && !hasWeight && hasWaist
      ? "waistCm"
      : metric === "waistCm" && !hasWaist && hasWeight
      ? "weightKg"
      : metric;

  const activePoints = [...evaluations]
    .reverse()
    .filter((e) => e[activeMetric] !== null)
    .map((e) => ({
      date: e.evaluatedAt,
      value: e[activeMetric] as number,
    }));

  if (activePoints.length < 2) return null;

  const values = activePoints.map((p) => p.value);
  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);
  const span = maxVal - minVal || 1;
  const padMin = minVal - span * 0.15;
  const padMax = maxVal + span * 0.15;
  const padSpan = padMax - padMin || 1;

  const width = 360;
  const height = 130;
  const padX = 18;
  const padY = 16;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;

  const coords = activePoints.map((p, i) => {
    const x =
      padX +
      (activePoints.length === 1
        ? innerW / 2
        : (i / (activePoints.length - 1)) * innerW);
    const y = padY + innerH - ((p.value - padMin) / padSpan) * innerH;
    return { x, y, ...p };
  });

  const polyline = coords.map((c) => `${c.x},${c.y}`).join(" ");
  const areaPath = `M ${coords[0].x},${height - padY} L ${coords
    .map((c) => `${c.x},${c.y}`)
    .join(" L ")} L ${coords[coords.length - 1].x},${height - padY} Z`;

  const unit = activeMetric === "weightKg" ? "kg" : "cm";

  return (
    <div className="rounded-2xl bg-white border border-slate-200 p-4 shadow-sm space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <TrendingUp className="h-4 w-4 text-emerald-600" />
          <h3 className="text-sm font-bold text-slate-900">
            Evolución en el tiempo
          </h3>
        </div>
        <div className="flex items-center gap-1 bg-slate-100 rounded-lg p-0.5 text-xs">
          {hasWeight && (
            <button
              type="button"
              onClick={() => setMetric("weightKg")}
              className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                activeMetric === "weightKg"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600"
              }`}
            >
              Peso
            </button>
          )}
          {hasWaist && (
            <button
              type="button"
              onClick={() => setMetric("waistCm")}
              className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                activeMetric === "waistCm"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600"
              }`}
            >
              Cintura
            </button>
          )}
        </div>
      </div>

      <div className="w-full">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-36 overflow-visible"
          role="img"
          aria-label="Gráfica de evolución física"
        >
          <defs>
            <linearGradient id="evalAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#10b981" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#10b981" stopOpacity="0.02" />
            </linearGradient>
          </defs>
          <path d={areaPath} fill="url(#evalAreaGrad)" />
          <polyline
            fill="none"
            stroke="#059669"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={polyline}
          />
          {coords.map((c, idx) => (
            <g key={idx}>
              <circle
                cx={c.x}
                cy={c.y}
                r="4"
                fill="#ffffff"
                stroke="#059669"
                strokeWidth="2.5"
              />
              <text
                x={c.x}
                y={c.y - 8}
                textAnchor="middle"
                className="fill-slate-700 text-[10px] font-bold"
              >
                {c.value}
              </text>
            </g>
          ))}
        </svg>
        <div className="flex items-center justify-between text-[11px] text-slate-500 px-1">
          <span>
            Inicio: {activePoints[0].date} ({activePoints[0].value} {unit})
          </span>
          <span>
            Último: {activePoints[activePoints.length - 1].date} (
            {activePoints[activePoints.length - 1].value} {unit})
          </span>
        </div>
      </div>
    </div>
  );
}

export function ClientProgressTab() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [profile, setProfile] = useState<ProgressProfile | null>(null);
  const [evaluations, setEvaluations] = useState<ProgressEvaluation[]>([]);

  // Edit profile modal
  const [editOpen, setEditOpen] = useState(false);
  const [birthDate, setBirthDate] = useState("");
  const [gender, setGender] = useState<"" | "M" | "F" | "other">("");
  const [fitnessGoal, setFitnessGoal] = useState("");
  const [emergencyContact, setEmergencyContact] = useState("");
  const [saving, setSaving] = useState(false);

  async function loadProgress() {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{
        profile: ProgressProfile;
        evaluations: ProgressEvaluation[];
      }>("/api/portal/progress");
      setProfile(res.profile);
      setEvaluations(res.evaluations);
      setBirthDate(res.profile.birthDate ?? "");
      setGender(res.profile.gender ?? "");
      setFitnessGoal(res.profile.fitnessGoal ?? "");
      setEmergencyContact(res.profile.emergencyContact ?? "");
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "No se pudo cargar tu progreso"
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadProgress();
  }, []);

  async function handleSaveProfile(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await apiFetch<{ profile: ProgressProfile }>(
        "/api/portal/profile",
        {
          method: "PUT",
          body: JSON.stringify({
            birthDate: birthDate || null,
            gender: gender || null,
            fitnessGoal: fitnessGoal.trim() || null,
            emergencyContact: emergencyContact.trim() || null,
          }),
        }
      );
      setProfile(res.profile);
      setEditOpen(false);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "No se pudo guardar tu ficha"
      );
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12 text-slate-500 text-sm gap-2">
        <Loader2 className="h-4 w-4 animate-spin text-emerald-600" />
        Cargando tu progreso...
      </div>
    );
  }

  const latest = evaluations[0] ?? null;
  const previous = evaluations[1] ?? null;

  const weightDelta = latest
    ? formatDelta(latest.weightKg, previous?.weightKg ?? null, "kg")
    : null;
  const waistDelta = latest
    ? formatDelta(latest.waistCm, previous?.waistCm ?? null, "cm")
    : null;

  const measurementRows: {
    label: string;
    key: keyof ProgressEvaluation;
    unit: string;
  }[] = [
    { label: "Peso", key: "weightKg", unit: "kg" },
    { label: "Estatura", key: "heightCm", unit: "cm" },
    { label: "Cintura", key: "waistCm", unit: "cm" },
    { label: "Pecho", key: "chestCm", unit: "cm" },
    { label: "Cadera", key: "hipCm", unit: "cm" },
    { label: "Brazo", key: "armCm", unit: "cm" },
    { label: "Muslo", key: "thighCm", unit: "cm" },
    { label: "% Grasa (est.)", key: "bodyFatPct", unit: "%" },
  ];

  const visibleMeasurements = latest
    ? measurementRows.filter(
        (m) =>
          latest[m.key] !== null ||
          (previous && previous[m.key] !== null)
      )
    : [];

  return (
    <div className="space-y-4">
      {error && (
        <div className="flex items-start gap-2 rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-red-700">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Fitness Profile Summary */}
      <div className="rounded-2xl bg-white border border-slate-200 p-4 shadow-sm space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <UserCheck className="h-4 w-4 text-emerald-600" />
            <h2 className="text-sm font-bold text-slate-900">
              Mi ficha física
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setEditOpen(true)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            <Edit3 className="h-3.5 w-3.5" />
            Editar mi ficha
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3 text-xs">
          <div className="rounded-xl bg-slate-50 p-2.5">
            <p className="text-slate-500">Objetivo</p>
            <p className="font-semibold text-slate-900 mt-0.5">
              {profile?.fitnessGoal || "Sin definir"}
            </p>
          </div>
          <div className="rounded-xl bg-slate-50 p-2.5">
            <p className="text-slate-500">Emergencia</p>
            <p className="font-semibold text-slate-900 mt-0.5 truncate">
              {profile?.emergencyContact || "Sin registrar"}
            </p>
          </div>
          <div className="rounded-xl bg-slate-50 p-2.5">
            <p className="text-slate-500">Fecha de nacimiento</p>
            <p className="font-semibold text-slate-900 mt-0.5">
              {profile?.birthDate || "—"}
            </p>
          </div>
          <div className="rounded-xl bg-slate-50 p-2.5">
            <p className="text-slate-500">Sexo</p>
            <p className="font-semibold text-slate-900 mt-0.5">
              {profile?.gender === "M"
                ? "Masculino"
                : profile?.gender === "F"
                ? "Femenino"
                : profile?.gender === "other"
                ? "Otro"
                : "—"}
            </p>
          </div>
        </div>
      </div>

      {/* KPI Cards */}
      {latest ? (
        <div className="grid grid-cols-3 gap-2.5">
          <div className="rounded-2xl bg-white border border-slate-200 p-3 shadow-sm">
            <div className="flex items-center gap-1 text-[11px] font-semibold text-slate-500">
              <Scale className="h-3.5 w-3.5 text-emerald-600" />
              Peso
            </div>
            <p className="text-base sm:text-lg font-extrabold text-slate-900 mt-1">
              {latest.weightKg !== null ? `${latest.weightKg} kg` : "—"}
            </p>
            {weightDelta && (
              <p className="text-[11px] text-emerald-700 font-semibold">
                {weightDelta.text}
              </p>
            )}
          </div>

          <div className="rounded-2xl bg-white border border-slate-200 p-3 shadow-sm">
            <div className="flex items-center gap-1 text-[11px] font-semibold text-slate-500">
              <Ruler className="h-3.5 w-3.5 text-emerald-600" />
              Cintura
            </div>
            <p className="text-base sm:text-lg font-extrabold text-slate-900 mt-1">
              {latest.waistCm !== null ? `${latest.waistCm} cm` : "—"}
            </p>
            {waistDelta && (
              <p className="text-[11px] text-emerald-700 font-semibold">
                {waistDelta.text}
              </p>
            )}
          </div>

          <div className="rounded-2xl bg-white border border-slate-200 p-3 shadow-sm">
            <div className="flex items-center gap-1 text-[11px] font-semibold text-slate-500">
              <Activity className="h-3.5 w-3.5 text-emerald-600" />
              IMC (ref.)
            </div>
            <p className="text-base sm:text-lg font-extrabold text-slate-900 mt-1">
              {latest.bmi !== null ? latest.bmi : "—"}
            </p>
            <p className="text-[10px] text-slate-400">Referencia</p>
          </div>
        </div>
      ) : (
        <div className="rounded-2xl bg-white border border-dashed border-slate-300 p-6 text-center space-y-1.5">
          <Activity className="h-7 w-7 text-emerald-600 mx-auto" />
          <p className="text-sm font-bold text-slate-900">
            Aún no tienes evaluaciones registradas
          </p>
          <p className="text-xs text-slate-500">
            Pídele a tu entrenador registrar tu primera medición para ver aquí
            tu evolución y gráficas.
          </p>
        </div>
      )}

      {/* Evolution SVG Chart */}
      <EvolutionChart evaluations={evaluations} />

      {/* Comparative Measurements Table */}
      {latest && visibleMeasurements.length > 0 && (
        <div className="rounded-2xl bg-white border border-slate-200 p-4 shadow-sm space-y-2.5">
          <h3 className="text-sm font-bold text-slate-900">
            Comparativo de medidas
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 font-semibold">Medida</th>
                  {previous && (
                    <th className="py-2 font-semibold text-right">Anterior</th>
                  )}
                  <th className="py-2 font-semibold text-right">Hoy</th>
                  {previous && (
                    <th className="py-2 font-semibold text-right">Cambio</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleMeasurements.map((m) => {
                  const cur = latest[m.key] as number | null;
                  const prev = previous
                    ? (previous[m.key] as number | null)
                    : null;
                  const delta = formatDelta(cur, prev, m.unit);
                  return (
                    <tr key={m.key}>
                      <td className="py-2 font-medium text-slate-700">
                        {m.label}
                      </td>
                      {previous && (
                        <td className="py-2 text-right text-slate-500">
                          {prev !== null ? `${prev} ${m.unit}` : "—"}
                        </td>
                      )}
                      <td className="py-2 text-right font-bold text-slate-900">
                        {cur !== null ? `${cur} ${m.unit}` : "—"}
                      </td>
                      {previous && (
                        <td className="py-2 text-right font-semibold text-emerald-700">
                          {delta ? delta.text : "—"}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* History */}
      {evaluations.length > 0 && (
        <div className="rounded-2xl bg-white border border-slate-200 p-4 shadow-sm space-y-3">
          <h3 className="text-sm font-bold text-slate-900">
            Historial de evaluaciones ({evaluations.length})
          </h3>
          <div className="space-y-2.5">
            {evaluations.map((ev) => (
              <div
                key={ev.id}
                className="rounded-xl border border-slate-200 p-3 text-xs space-y-1.5"
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-900">
                    {ev.evaluatedAt}
                  </span>
                  {ev.evaluatorName && (
                    <span className="text-[11px] text-slate-500">
                      {ev.evaluatorName}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-x-3 gap-y-1 text-slate-700">
                  {ev.weightKg !== null && (
                    <span>
                      Peso: <strong>{ev.weightKg} kg</strong>
                    </span>
                  )}
                  {ev.waistCm !== null && (
                    <span>
                      Cintura: <strong>{ev.waistCm} cm</strong>
                    </span>
                  )}
                  {ev.bmi !== null && (
                    <span>
                      IMC (ref.): <strong>{ev.bmi}</strong>
                    </span>
                  )}
                  {ev.bodyFatPct !== null && (
                    <span>
                      Grasa (est.): <strong>{ev.bodyFatPct}%</strong>
                    </span>
                  )}
                </div>
                {ev.notes && (
                  <p className="text-slate-600 bg-slate-50 rounded-lg px-2.5 py-1.5">
                    {ev.notes}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      <p className="text-[11px] text-slate-400 text-center px-2">
        Las mediciones, el IMC y el % de grasa son estimaciones de referencia y
        no constituyen diagnóstico médico.
      </p>

      {/* Edit Profile Modal */}
      {editOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white shadow-xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                Editar mi ficha física
              </h3>
              <button
                type="button"
                onClick={() => setEditOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSaveProfile} className="p-5 space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Objetivo principal
                </label>
                <input
                  type="text"
                  placeholder="Ej. Bajar grasa, ganar fuerza, resistencia"
                  value={fitnessGoal}
                  onChange={(e) => setFitnessGoal(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nacimiento
                  </label>
                  <input
                    type="date"
                    value={birthDate}
                    onChange={(e) => setBirthDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Sexo
                  </label>
                  <select
                    value={gender}
                    onChange={(e) =>
                      setGender(e.target.value as "" | "M" | "F" | "other")
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                  >
                    <option value="">Sin especificar</option>
                    <option value="M">Masculino</option>
                    <option value="F">Femenino</option>
                    <option value="other">Otro</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Contacto de emergencia
                </label>
                <input
                  type="text"
                  placeholder="Nombre y teléfono"
                  value={emergencyContact}
                  onChange={(e) => setEmergencyContact(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditOpen(false)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 text-xs font-semibold disabled:opacity-60 cursor-pointer"
                >
                  {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Guardar ficha
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
