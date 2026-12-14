import React from "react";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "@/context/AuthContext";
import { ClientGuideProvider } from "@/components/guide/client-guide/ClientGuideContext";
import { ClientGuideWindow } from "@/components/guide/client-guide/ClientGuideWindow";

export const ClientWorkspaceLayout: React.FC = () => {
  const { user: authUser, profile, session, lastSignInNonce } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();

  return (
    <ClientGuideProvider
      authoritativeRole={profile?.role ?? null}
      userId={authUser?.id ?? null}
      sessionToken={session?.access_token ?? null}
      lastSignInNonce={lastSignInNonce}
      currentPath={pathname}
    >
      <Outlet />
      <ClientGuideWindow onNavigateGuarded={(target) => navigate(target)} />
    </ClientGuideProvider>
  );
};
