import { useEffect, useState, type FormEvent } from "react";
import {
  Activity,
  AlertCircle,
  Loader2,
  Plus,
  Ruler,
  Scale,
  Trash2,
  UserCheck,
  X,
} from "lucide-react";
import { apiFetch, ApiError } from "../lib/api";
import { formatBogotaDate } from "@/shared/time";

export interface PhysicalEvaluationItem {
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
  createdAt: number;
  evaluatorName: string | null;
}

export interface ClientFitnessProfile {
  id: number;
  clientCode: string;
  fullName: string;
  birthDate: string | null;
  gender: "M" | "F" | "other" | null;
  fitnessGoal: string | null;
  emergencyContact: string | null;
}

interface AdminClientProgressModalProps {
  clientId: number;
  clientName: string;
  clientCode: string;
  onClose: () => void;
}

function formatDelta(
  current: number | null,
  previous: number | null,
  unit: string
): string | null {
  if (current === null || previous === null) return null;
  const diff = Math.round((current - previous) * 10) / 10;
  if (diff === 0) return `0 ${unit}`;
  return `${diff > 0 ? "+" : ""}${diff} ${unit}`;
}

export function AdminClientProgressModal({
  clientId,
  clientName,
  clientCode,
  onClose,
}: AdminClientProgressModalProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [profile, setProfile] = useState<ClientFitnessProfile | null>(null);
  const [evaluations, setEvaluations] = useState<PhysicalEvaluationItem[]>([]);

  // Profile form state
  const [editingProfile, setEditingProfile] = useState(false);
  const [birthDate, setBirthDate] = useState("");
  const [gender, setGender] = useState<"" | "M" | "F" | "other">("");
  const [fitnessGoal, setFitnessGoal] = useState("");
  const [emergencyContact, setEmergencyContact] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);

  // New evaluation form state
  const [showNewEval, setShowNewEval] = useState(false);
  const [evaluatedAt, setEvaluatedAt] = useState(formatBogotaDate(Date.now()));
  const [weightKg, setWeightKg] = useState("");
  const [heightCm, setHeightCm] = useState("");
  const [chestCm, setChestCm] = useState("");
  const [waistCm, setWaistCm] = useState("");
  const [hipCm, setHipCm] = useState("");
  const [armCm, setArmCm] = useState("");
  const [thighCm, setThighCm] = useState("");
  const [bodyFatPct, setBodyFatPct] = useState("");
  const [notes, setNotes] = useState("");
  const [savingEval, setSavingEval] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  async function loadData() {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{
        client: ClientFitnessProfile;
        evaluations: PhysicalEvaluationItem[];
      }>(`/api/admin/evaluations/client/${clientId}`);
      setProfile(res.client);
      setEvaluations(res.evaluations);
      setBirthDate(res.client.birthDate ?? "");
      setGender(res.client.gender ?? "");
      setFitnessGoal(res.client.fitnessGoal ?? "");
      setEmergencyContact(res.client.emergencyContact ?? "");

      // Pre-fill height from latest evaluation if available
      const latestWithHeight = res.evaluations.find((e) => e.heightCm !== null);
      if (latestWithHeight?.heightCm) {
        setHeightCm(String(latestWithHeight.heightCm));
      }
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Error cargando progreso"
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadData();
  }, [clientId]);

  async function handleSaveProfile(e: FormEvent) {
    e.preventDefault();
    setSavingProfile(true);
    setError(null);
    try {
      const res = await apiFetch<{ client: ClientFitnessProfile }>(
        `/api/admin/evaluations/client/${clientId}/profile`,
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
      setProfile(res.client);
      setEditingProfile(false);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "No se pudo guardar la ficha"
      );
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleCreateEvaluation(e: FormEvent) {
    e.preventDefault();
    setSavingEval(true);
    setError(null);
    try {
      await apiFetch(`/api/admin/evaluations/client/${clientId}`, {
        method: "POST",
        body: JSON.stringify({
          evaluatedAt,
          weightKg: weightKg ? Number(weightKg) : null,
          heightCm: heightCm ? Number(heightCm) : null,
          chestCm: chestCm ? Number(chestCm) : null,
          waistCm: waistCm ? Number(waistCm) : null,
          hipCm: hipCm ? Number(hipCm) : null,
          armCm: armCm ? Number(armCm) : null,
          thighCm: thighCm ? Number(thighCm) : null,
          bodyFatPct: bodyFatPct ? Number(bodyFatPct) : null,
          notes: notes.trim() || null,
        }),
      });
      setWeightKg("");
      setChestCm("");
      setWaistCm("");
      setHipCm("");
      setArmCm("");
      setThighCm("");
      setBodyFatPct("");
      setNotes("");
      setShowNewEval(false);
      await loadData();
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "No se pudo registrar la evaluación"
      );
    } finally {
      setSavingEval(false);
    }
  }

  async function handleDeleteEvaluation(evalId: number, evalDate: string) {
    const confirmed = window.confirm(
      `¿Eliminar la evaluación del ${evalDate}? Esta acción no se puede deshacer.`
    );
    if (!confirmed) return;
    setDeletingId(evalId);
    setError(null);
    try {
      await apiFetch(`/api/admin/evaluations/${evalId}`, { method: "DELETE" });
      await loadData();
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "No se pudo eliminar el registro"
      );
    } finally {
      setDeletingId(null);
    }
  }

  const latest = evaluations[0] ?? null;
  const previous = evaluations[1] ?? null;

  const previewBmi =
    weightKg && heightCm && Number(heightCm) > 0
      ? Math.round(
          (Number(weightKg) / ((Number(heightCm) / 100) ** 2)) * 10
        ) / 10
      : null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 overflow-y-auto">
      <div className="w-full max-w-2xl rounded-2xl bg-white shadow-xl border border-slate-200 overflow-hidden my-auto max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
          <div>
            <p className="text-xs font-mono font-semibold text-emerald-700">
              {clientCode} · FICHA Y PROGRESO FÍSICO
            </p>
            <h2 className="text-lg font-bold text-slate-900">{clientName}</h2>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5 overflow-y-auto">
          {error && (
            <div className="flex items-start gap-2 rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {loading ? (
            <div className="flex items-center justify-center py-12 text-slate-500 text-sm gap-2">
              <Loader2 className="h-4 w-4 animate-spin text-emerald-600" />
              Cargando ficha y evaluaciones...
            </div>
          ) : (
            <>
              {/* Fitness Profile Card */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-slate-700">
                    <UserCheck className="h-4 w-4 text-emerald-600" />
                    Ficha deportiva básica
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingProfile((v) => !v)}
                    className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 cursor-pointer"
                  >
                    {editingProfile ? "Cancelar" : "Editar ficha"}
                  </button>
                </div>

                {editingProfile ? (
                  <form
                    onSubmit={handleSaveProfile}
                    className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2"
                  >
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Objetivo principal
                      </label>
                      <input
                        type="text"
                        placeholder="Ej. Bajar grasa, ganar masa, salud"
                        value={fitnessGoal}
                        onChange={(e) => setFitnessGoal(e.target.value)}
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Fecha de nacimiento
                      </label>
                      <input
                        type="date"
                        value={birthDate}
                        onChange={(e) => setBirthDate(e.target.value)}
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-sm"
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
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-sm"
                      >
                        <option value="">Sin especificar</option>
                        <option value="M">Masculino</option>
                        <option value="F">Femenino</option>
                        <option value="other">Otro</option>
                      </select>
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
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-sm"
                      />
                    </div>
                    <div className="sm:col-span-2 flex justify-end">
                      <button
                        type="submit"
                        disabled={savingProfile}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold px-3.5 py-2 disabled:opacity-60 cursor-pointer"
                      >
                        {savingProfile && (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        )}
                        Guardar ficha
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    <div>
                      <p className="text-slate-500">Objetivo</p>
                      <p className="font-semibold text-slate-900">
                        {profile?.fitnessGoal || "Sin definir"}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">Nacimiento</p>
                      <p className="font-semibold text-slate-900">
                        {profile?.birthDate || "—"}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">Sexo</p>
                      <p className="font-semibold text-slate-900">
                        {profile?.gender === "M"
                          ? "Masculino"
                          : profile?.gender === "F"
                          ? "Femenino"
                          : profile?.gender === "other"
                          ? "Otro"
                          : "—"}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">Emergencia</p>
                      <p className="font-semibold text-slate-900 truncate">
                        {profile?.emergencyContact || "—"}
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {/* Latest KPIs */}
              {latest && (
                <div className="grid grid-cols-3 gap-3">
                  <div className="rounded-xl border border-slate-200 p-3">
                    <div className="flex items-center gap-1.5 text-xs text-slate-500">
                      <Scale className="h-3.5 w-3.5 text-emerald-600" />
                      Peso actual
                    </div>
                    <p className="text-lg font-bold text-slate-900 mt-1">
                      {latest.weightKg !== null ? `${latest.weightKg} kg` : "—"}
                    </p>
                    {formatDelta(latest.weightKg, previous?.weightKg ?? null, "kg") && (
                      <p className="text-[11px] text-slate-500">
                        vs. anterior:{" "}
                        <span className="font-semibold">
                          {formatDelta(
                            latest.weightKg,
                            previous?.weightKg ?? null,
                            "kg"
                          )}
                        </span>
                      </p>
                    )}
                  </div>
                  <div className="rounded-xl border border-slate-200 p-3">
                    <div className="flex items-center gap-1.5 text-xs text-slate-500">
                      <Ruler className="h-3.5 w-3.5 text-emerald-600" />
                      Cintura
                    </div>
                    <p className="text-lg font-bold text-slate-900 mt-1">
                      {latest.waistCm !== null ? `${latest.waistCm} cm` : "—"}
                    </p>
                    {formatDelta(latest.waistCm, previous?.waistCm ?? null, "cm") && (
                      <p className="text-[11px] text-slate-500">
                        vs. anterior:{" "}
                        <span className="font-semibold">
                          {formatDelta(
                            latest.waistCm,
                            previous?.waistCm ?? null,
                            "cm"
                          )}
                        </span>
                      </p>
                    )}
                  </div>
                  <div className="rounded-xl border border-slate-200 p-3">
                    <div className="flex items-center gap-1.5 text-xs text-slate-500">
                      <Activity className="h-3.5 w-3.5 text-emerald-600" />
                      IMC (ref.)
                    </div>
                    <p className="text-lg font-bold text-slate-900 mt-1">
                      {latest.bmi !== null ? latest.bmi : "—"}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      Referencia general
                    </p>
                  </div>
                </div>
              )}

              {/* New evaluation toggle + form */}
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">
                  Evaluaciones físicas ({evaluations.length})
                </h3>
                <button
                  type="button"
                  onClick={() => setShowNewEval((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold px-3.5 py-2 cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  {showNewEval ? "Cerrar formulario" : "Nueva evaluación"}
                </button>
              </div>

              {showNewEval && (
                <form
                  onSubmit={handleCreateEvaluation}
                  className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-3"
                >
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Fecha *
                      </label>
                      <input
                        type="date"
                        required
                        max={formatBogotaDate(Date.now())}
                        value={evaluatedAt}
                        onChange={(e) => setEvaluatedAt(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Peso (kg)
                      </label>
                      <input
                        type="number"
                        step="0.1"
                        min="20"
                        max="300"
                        placeholder="Ej. 74.5"
                        value={weightKg}
                        onChange={(e) => setWeightKg(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Estatura (cm)
                      </label>
                      <input
                        type="number"
                        step="0.1"
                        min="80"
                        max="250"
                        placeholder="Ej. 175"
                        value={heightCm}
                        onChange={(e) => setHeightCm(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Cintura (cm)
                      </label>
                      <input
                        type="number"
                        step="0.1"
                        placeholder="Ej. 82"
                        value={waistCm}
                        onChange={(e) => setWaistCm(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Pecho (cm)
                      </label>
                      <input
                        type="number"
                        step="0.1"
                        placeholder="Ej. 98"
                        value={chestCm}
                        onChange={(e) => setChestCm(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Cadera (cm)
                      </label>
                      <input
                        type="number"
                        step="0.1"
                        placeholder="Ej. 95"
                        value={hipCm}
                        onChange={(e) => setHipCm(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Brazo (cm)
                      </label>
                      <input
                        type="number"
                        step="0.1"
                        placeholder="Ej. 34"
                        value={armCm}
                        onChange={(e) => setArmCm(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Muslo (cm)
                      </label>
                      <input
                        type="number"
                        step="0.1"
                        placeholder="Ej. 56"
                        value={thighCm}
                        onChange={(e) => setThighCm(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        % Grasa (est.)
                      </label>
                      <input
                        type="number"
                        step="0.1"
                        placeholder="Opcional"
                        value={bodyFatPct}
                        onChange={(e) => setBodyFatPct(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-sm"
                      />
                    </div>
                  </div>

                  {previewBmi !== null && (
                    <p className="text-xs text-emerald-800 font-medium">
                      IMC calculado (referencia): <strong>{previewBmi}</strong>
                    </p>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Observaciones del entrenador
                    </label>
                    <textarea
                      rows={2}
                      placeholder="Ej. Buen progreso en fuerza y postura."
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-sm"
                    />
                  </div>

                  <p className="text-[11px] text-slate-500">
                    Nota: el IMC y el % de grasa son estimaciones de referencia,
                    no constituyen diagnóstico médico.
                  </p>

                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowNewEval(false)}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      disabled={savingEval}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-1.5 text-xs font-semibold disabled:opacity-60 cursor-pointer"
                    >
                      {savingEval && (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      )}
                      Guardar evaluación
                    </button>
                  </div>
                </form>
              )}

              {/* History List */}
              {evaluations.length === 0 ? (
                <div className="text-center py-8 rounded-xl border border-dashed border-slate-200 text-slate-500 text-xs">
                  Este cliente aún no tiene evaluaciones físicas registradas.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {evaluations.map((ev) => (
                    <div
                      key={ev.id}
                      className="rounded-xl border border-slate-200 p-3.5 text-xs space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <span className="font-bold text-slate-900">
                            {ev.evaluatedAt}
                          </span>
                          {ev.evaluatorName && (
                            <span className="text-slate-500 ml-2">
                              · Por {ev.evaluatorName}
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          disabled={deletingId === ev.id}
                          onClick={() => void handleDeleteEvaluation(ev.id, ev.evaluatedAt)}
                          title="Eliminar evaluación"
                          className="p-1 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                        >
                          {deletingId === ev.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>

                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-slate-700">
                        {ev.weightKg !== null && (
                          <span>
                            Peso: <strong>{ev.weightKg} kg</strong>
                          </span>
                        )}
                        {ev.heightCm !== null && (
                          <span>
                            Estatura: <strong>{ev.heightCm} cm</strong>
                          </span>
                        )}
                        {ev.bmi !== null && (
                          <span>
                            IMC (ref.): <strong>{ev.bmi}</strong>
                          </span>
                        )}
                        {ev.waistCm !== null && (
                          <span>
                            Cintura: <strong>{ev.waistCm} cm</strong>
                          </span>
                        )}
                        {ev.chestCm !== null && (
                          <span>
                            Pecho: <strong>{ev.chestCm} cm</strong>
                          </span>
                        )}
                        {ev.hipCm !== null && (
                          <span>
                            Cadera: <strong>{ev.hipCm} cm</strong>
                          </span>
                        )}
                        {ev.armCm !== null && (
                          <span>
                            Brazo: <strong>{ev.armCm} cm</strong>
                          </span>
                        )}
                        {ev.thighCm !== null && (
                          <span>
                            Muslo: <strong>{ev.thighCm} cm</strong>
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
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
