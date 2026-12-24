export type LogicalMembershipState =
  | "ACTIVA"
  | "VENCIDA"
  | "PENDIENTE"
  | "INACTIVA";

export function MembershipBadge({ state }: { state: LogicalMembershipState }) {
  const styles: Record<LogicalMembershipState, string> = {
    ACTIVA: "bg-emerald-50 text-emerald-700 border-emerald-200",
    VENCIDA: "bg-red-50 text-red-700 border-red-200",
    PENDIENTE: "bg-amber-50 text-amber-700 border-amber-200",
    INACTIVA: "bg-slate-100 text-slate-600 border-slate-200",
  };

  const dots: Record<LogicalMembershipState, string> = {
    ACTIVA: "bg-emerald-500",
    VENCIDA: "bg-red-500",
    PENDIENTE: "bg-amber-500",
    INACTIVA: "bg-slate-400",
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${styles[state]}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${dots[state]}`} />
      {state}
    </span>
  );
}
