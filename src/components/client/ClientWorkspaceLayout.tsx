import React from "react";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "@/context/AuthContext";
import { GuideProvider } from "@/components/guide/GuideContext";
import { ClientGuideWindow } from "@/components/guide/FreelancerGuidePiP";

export const ClientWorkspaceLayout: React.FC = () => {
  const { user: authUser, session, lastSignInNonce } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();

  return (
    <GuideProvider
      role="client"
      userId={authUser?.id ?? null}
      sessionToken={session?.access_token ?? null}
      lastSignInNonce={lastSignInNonce}
      currentPath={pathname}
    >
      <Outlet />
      <ClientGuideWindow onNavigateGuarded={(target) => navigate(target)} />
    </GuideProvider>
  );
};
