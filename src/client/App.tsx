import { useCallback, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import {
  apiFetch,
  type AuthUser,
  type OrgCapabilities,
  type PublicOrgInfo,
} from "./lib/api";
import { LoginPage } from "./pages/LoginPage";
import { AdminLayout, type AdminTab } from "./components/AdminLayout";
import { AdminDashboardPage } from "./pages/admin/AdminDashboardPage";
import { AdminClientsPage } from "./pages/admin/AdminClientsPage";
import { AdminPaymentsPage } from "./pages/admin/AdminPaymentsPage";
import { AdminSchedulesPage } from "./pages/admin/AdminSchedulesPage";
import { AdminSettingsPage } from "./pages/admin/AdminSettingsPage";
import { ClientPortalPage } from "./pages/portal/ClientPortalPage";

const DEFAULT_ORG: PublicOrgInfo = {
  id: 1,
  slug: "cafmp",
  name: "CAFMP",
  subtitle: "Centro de Acondicionamiento Físico Mulita Pérez",
  logoUrl: "/logo-cafmp.jpg",
  bannerUrl: "/banner-cafmp.jpg",
  facebookUrl: "https://www.facebook.com/search/top?q=COACH%20MULITA",
  facebookLabel: "COACH MULITA",
  instagramUrl: "https://www.instagram.com/coach.mulitaperez/",
  instagramLabel: "@coach.mulitaperez",
};

export function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [org, setOrg] = useState<PublicOrgInfo>(DEFAULT_ORG);
  const [capabilities, setCapabilities] = useState<OrgCapabilities>({
    googleLoginEnabled: false,
    emailResetEnabled: false,
  });
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [adminTab, setAdminTab] = useState<AdminTab>("dashboard");
  const [openCreateClient, setOpenCreateClient] = useState(false);
  const [openRegisterPayment, setOpenRegisterPayment] = useState(false);
  const [paymentClientId, setPaymentClientId] = useState<number | undefined>(
    undefined
  );
  const [paymentsSubTab, setPaymentsSubTab] = useState<
    "history" | "overdue" | "reminders" | undefined
  >(undefined);
  const [schedulesSubTab, setSchedulesSubTab] = useState<
    "schedules" | "sessions" | undefined
  >(undefined);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiFetch<{ user: AuthUser }>("/api/auth/me").catch(() => null),
      apiFetch<{ organization: PublicOrgInfo; capabilities: OrgCapabilities }>(
        "/api/public/org"
      ).catch(() => null),
    ])
      .then(([meRes, orgRes]) => {
        if (!active) return;
        if (meRes) setUser(meRes.user);
        if (orgRes?.organization) setOrg(orgRes.organization);
        if (orgRes?.capabilities) setCapabilities(orgRes.capabilities);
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
      subTab?: "history" | "overdue" | "reminders",
      clientId?: number
    ) => {
      setOpenRegisterPayment(openRegister);
      setPaymentClientId(clientId);
      setPaymentsSubTab(subTab);
      setAdminTab("payments");
    },
    []
  );

  const handleConsumeOpenRegister = useCallback(() => {
    setOpenRegisterPayment(false);
    setPaymentClientId(undefined);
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
    return (
      <LoginPage
        org={org}
        capabilities={capabilities}
        onLoginSuccess={setUser}
      />
    );
  }

  if (user.role === "admin") {
    return (
      <AdminLayout
        user={user}
        org={org}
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
            initialClientId={paymentClientId}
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
        {adminTab === "settings" && (
          <AdminSettingsPage onOrgUpdated={setOrg} />
        )}
      </AdminLayout>
    );
  }

  return <ClientPortalPage user={user} org={org} onLogout={handleLogout} />;
}
