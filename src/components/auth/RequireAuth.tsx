import React from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "@/context/AuthContext";
import {
  AuthErrorCard,
  AuthLoadingScreen,
} from "@/components/auth/AuthStatusStates";
import {
  buildLoginRedirectTarget,
  evaluateRouteAccess,
} from "@/lib/routeGuardHelpers";

interface RequireAuthProps {
  children: React.ReactElement;
}

export const RequireAuth: React.FC<RequireAuthProps> = ({ children }) => {
  const location = useLocation();
  const {
    loading,
    isAuthenticated,
    authStatus,
    authError,
    configured,
    passwordRecoveryActive,
    refreshProfile,
    signOut,
  } = useAuth();

  const decision = evaluateRouteAccess({
    loading,
    isAuthenticated,
    authStatus,
    authError,
    configured,
    passwordRecoveryActive,
  });

  if (decision === "loading") {
    return <AuthLoadingScreen status={authStatus} />;
  }

  if (decision === "account_error" || decision === "service_error") {
    return (
      <AuthErrorCard
        error={
          authError ?? {
            kind:
              decision === "service_error" ? "network_error" : "invalid_role",
            message:
              decision === "service_error"
                ? "Unable to reach BriefReady authentication right now. Please retry."
                : "Your account is not permitted to access the freelancer workspace.",
            retryable: decision === "service_error",
          }
        }
        onRetry={
          decision === "service_error" ? () => void refreshProfile() : undefined
        }
        onSignOut={() => void signOut()}
      />
    );
  }

  if (decision === "redirect_login") {
    return (
      <Navigate
        to={buildLoginRedirectTarget(
          location.pathname,
          location.search,
          location.hash
        )}
        replace
      />
    );
  }

  return children;
};
