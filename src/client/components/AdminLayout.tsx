import { useState, type ReactNode } from "react";
import {
  Dumbbell,
  LayoutDashboard,
  Users,
  CreditCard,
  CalendarDays,
  LogOut,
  Menu,
  X,
  KeyRound,
  Settings,
} from "lucide-react";
import type { AuthUser, PublicOrgInfo } from "../lib/api";
import { ChangePasswordModal } from "./ChangePasswordModal";

export type AdminTab =
  | "dashboard"
  | "clients"
  | "payments"
  | "schedules"
  | "settings";

interface AdminLayoutProps {
  user: AuthUser;
  org: PublicOrgInfo;
  activeTab: AdminTab;
  onSelectTab: (tab: AdminTab) => void;
  onLogout: () => void;
  children: ReactNode;
}

const NAV_ITEMS: { id: AdminTab; label: string; icon: typeof LayoutDashboard }[] =
  [
    { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
    { id: "clients", label: "Clientes", icon: Users },
    { id: "payments", label: "Pagos y Mensualidades", icon: CreditCard },
    { id: "schedules", label: "Horarios y Reservas", icon: CalendarDays },
    { id: "settings", label: "Configuración", icon: Settings },
  ];

export function AdminLayout({
  user,
  org,
  activeTab,
  onSelectTab,
  onLogout,
  children,
}: AdminLayoutProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);

  const navContent = (
    <div className="flex flex-col h-full">
      <div className="h-16 px-5 flex items-center gap-2.5 border-b border-zinc-800">
        <img
          src={org.logoUrl}
          alt={org.name}
          className="h-9 w-9 rounded-xl object-cover ring-1 ring-emerald-500/50 bg-black"
        />
        <div className="min-w-0">
          <p className="font-extrabold text-white tracking-tight leading-none truncate">
            {org.name}
          </p>
          <p className="text-[11px] text-emerald-400 font-semibold mt-0.5 truncate">
            Panel Admin
          </p>
        </div>
      </div>

      <nav className="flex-1 p-3 space-y-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => {
                onSelectTab(item.id);
                setMobileOpen(false);
              }}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-colors cursor-pointer ${
                active
                  ? "bg-emerald-600 text-white shadow-sm"
                  : "text-zinc-400 hover:bg-zinc-900 hover:text-white"
              }`}
            >
              <Icon className="h-4 w-4" />
              {item.label}
            </button>
          );
        })}
      </nav>

      <div className="p-3 border-t border-zinc-800 space-y-1">
        <div className="px-3 py-2 mb-1">
          <p className="text-xs font-medium text-white truncate">
            {user.fullName}
          </p>
          <p className="text-[11px] text-zinc-400 truncate">{user.email}</p>
        </div>
        <button
          onClick={() => {
            setPasswordModalOpen(true);
            setMobileOpen(false);
          }}
          className="w-full flex items-center gap-2.5 px-3.5 py-2 rounded-xl text-sm font-medium text-zinc-400 hover:bg-zinc-900 hover:text-white transition-colors cursor-pointer"
        >
          <KeyRound className="h-4 w-4" />
          Cambiar contraseña
        </button>
        <button
          onClick={onLogout}
          className="w-full flex items-center gap-2.5 px-3.5 py-2 rounded-xl text-sm font-medium text-zinc-400 hover:bg-zinc-900 hover:text-white transition-colors cursor-pointer"
        >
          <LogOut className="h-4 w-4" />
          Cerrar sesión
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-100 flex overflow-x-hidden">
      {/* Desktop sidebar */}
      <aside className="hidden lg:block w-64 bg-zinc-950 shrink-0">
        {navContent}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-zinc-950/70"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative w-64 bg-zinc-950 h-full z-10">
            <button
              onClick={() => setMobileOpen(false)}
              className="absolute top-4 right-3 text-slate-400 hover:text-white p-1"
              aria-label="Cerrar menú"
            >
              <X className="h-5 w-5" />
            </button>
            {navContent}
          </aside>
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0">
        <header className="lg:hidden bg-white border-b border-slate-200 h-14 px-4 flex items-center justify-between sticky top-0 z-30">
          <button
            onClick={() => setMobileOpen(true)}
            className="p-1.5 -ml-1.5 rounded-lg text-slate-700 hover:bg-slate-100"
            aria-label="Abrir menú"
          >
            <Menu className="h-5 w-5" />
          </button>
          <span className="font-bold text-slate-900 truncate">{org.name} Admin</span>
          <div className="w-8" />
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>

      <ChangePasswordModal
        open={passwordModalOpen}
        onClose={() => setPasswordModalOpen(false)}
      />
    </div>
  );
}
