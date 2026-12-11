import { useCallback, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { apiFetch, type AuthUser } from "./lib/api";
import { LoginPage } from "./pages/LoginPage";
import { AdminLayout, type AdminTab } from "./components/AdminLayout";
import { AdminDashboardPage } from "./pages/admin/AdminDashboardPage";
import { AdminClientsPage } from "./pages/admin/AdminClientsPage";
import { AdminPaymentsPage } from "./pages/admin/AdminPaymentsPage";
import { AdminSchedulesPage } from "./pages/admin/AdminSchedulesPage";
import { ClientPortalPage } from "./pages/portal/ClientPortalPage";

export function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [adminTab, setAdminTab] = useState<AdminTab>("dashboard");
  const [openCreateClient, setOpenCreateClient] = useState(false);
  const [openRegisterPayment, setOpenRegisterPayment] = useState(false);
  const [paymentsSubTab, setPaymentsSubTab] = useState<
    "history" | "overdue" | "reminders" | undefined
  >(undefined);
  const [schedulesSubTab, setSchedulesSubTab] = useState<
    "schedules" | "sessions" | undefined
  >(undefined);

  useEffect(() => {
    let active = true;
    apiFetch<{ user: AuthUser }>("/api/auth/me")
      .then((res) => {
        if (active) setUser(res.user);
      })
      .catch(() => {
        if (active) setUser(null);
      })
      .finally(() => {
        if (active) setCheckingAuth(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleLogout() {
    await apiFetch("/api/auth/logout", { method: "POST" }).catch(() => null);
    setUser(null);
  }

  const handleGoToClients = useCallback((openCreate = false) => {
    setOpenCreateClient(openCreate);
    setAdminTab("clients");
  }, []);

  const handleConsumeOpenCreate = useCallback(() => {
    setOpenCreateClient(false);
  }, []);

  const handleGoToPayments = useCallback(
    (
      openRegister = false,
      subTab?: "history" | "overdue" | "reminders"
    ) => {
      setOpenRegisterPayment(openRegister);
      setPaymentsSubTab(subTab);
      setAdminTab("payments");
    },
    []
  );

  const handleConsumeOpenRegister = useCallback(() => {
    setOpenRegisterPayment(false);
    setPaymentsSubTab(undefined);
  }, []);

  const handleGoToSchedules = useCallback(
    (subTab: "schedules" | "sessions" = "schedules") => {
      setSchedulesSubTab(subTab);
      setAdminTab("schedules");
    },
    []
  );

  const handleConsumeSchedulesSubTab = useCallback(() => {
    setSchedulesSubTab(undefined);
  }, []);

  if (checkingAuth) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="flex items-center gap-2.5 text-slate-600 text-sm">
          <Loader2 className="h-5 w-5 animate-spin text-emerald-600" />
          <span>Cargando sesión...</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return <LoginPage onLoginSuccess={setUser} />;
  }

  if (user.role === "admin") {
    return (
      <AdminLayout
        user={user}
        activeTab={adminTab}
        onSelectTab={setAdminTab}
        onLogout={handleLogout}
      >
        {adminTab === "dashboard" && (
          <AdminDashboardPage
            onGoToClients={handleGoToClients}
            onGoToPayments={handleGoToPayments}
            onGoToSchedules={handleGoToSchedules}
          />
        )}
        {adminTab === "clients" && (
          <AdminClientsPage
            initialOpenCreate={openCreateClient}
            onConsumeOpenCreate={handleConsumeOpenCreate}
          />
        )}
        {adminTab === "payments" && (
          <AdminPaymentsPage
            initialOpenRegister={openRegisterPayment}
            initialSubTab={paymentsSubTab}
            onConsumeOpenRegister={handleConsumeOpenRegister}
          />
        )}
        {adminTab === "schedules" && (
          <AdminSchedulesPage
            initialSubTab={schedulesSubTab}
            onConsumeSubTab={handleConsumeSchedulesSubTab}
          />
        )}
      </AdminLayout>
    );
  }

  return <ClientPortalPage user={user} onLogout={handleLogout} />;
}
