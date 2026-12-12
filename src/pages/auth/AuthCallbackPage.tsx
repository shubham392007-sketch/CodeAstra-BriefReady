import React, { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ArrowRight, AlertTriangle } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import {
  AuthErrorCard,
  AuthLoadingScreen,
} from "@/components/auth/AuthStatusStates";
import { completeOAuthRoleApi } from "@/lib/api";
import { exchangePkceCodeForSession } from "@/lib/supabaseAuth";
import { perfMark, perfMeasure } from "@/lib/perfInstrumentation";
import {
  INTENDED_SIGNUP_ROLE_STORAGE_KEY,
  POST_AUTH_NEXT_STORAGE_KEY,
  getDefaultDashboardForRole,
  isPathAllowedForRole,
  parseAuthCallbackUrl,
  sanitizeReturnToPath,
} from "@/lib/routeGuardHelpers";

// Module-level guard prevents duplicate PKCE code exchanges across React StrictMode remounts
const processedAuthCodes = new Set<string>();

export const AuthCallbackPage: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const {
    loading,
    isAuthenticated,
    profile,
    authStatus,
    authError,
    passwordRecoveryActive,
    refreshProfile,
    signOut,
  } = useAuth();

  const [callbackError, setCallbackError] = useState<string | null>(null);
  const [exchanging, setExchanging] = useState(true);
  const [isRecoveryCallback, setIsRecoveryCallback] = useState(false);
  const startedRef = useRef(false);
  const oauthRoleHandledRef = useRef(false);

  const resolvePostAuthDestination = (role?: string | null): string => {
    const parsed = parseAuthCallbackUrl(location.search, location.hash);
    let storedNext: string | null = null;
    try {
      storedNext = window.sessionStorage.getItem(POST_AUTH_NEXT_STORAGE_KEY);
      window.sessionStorage.removeItem(POST_AUTH_NEXT_STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
    const fallback = getDefaultDashboardForRole(role);
    const candidate = sanitizeReturnToPath(parsed.next || storedNext, fallback);
    if (role && !isPathAllowedForRole(candidate, role)) {
      return fallback;
    }
    return candidate;
  };

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    perfMark("auth:oauth_callback");

    const parsed = parseAuthCallbackUrl(location.search, location.hash);
    if (parsed.type === "recovery") {
      setIsRecoveryCallback(true);
    }

    if (parsed.error || parsed.errorDescription) {
      const desc = (parsed.errorDescription || parsed.error || "").toLowerCase();
      if (desc.includes("access_denied")) {
        setCallbackError(
          "Sign-in was cancelled with the identity provider. You can try again below."
        );
      } else {
        setCallbackError(
          "Authentication callback failed or expired. Please try signing in again."
        );
      }
      setExchanging(false);
      return;
    }

    const cleanUrlParams = () => {
      if (typeof window !== "undefined") {
        window.history.replaceState({}, document.title, "/auth/callback");
      }
    };

    if (!parsed.code) {
      cleanUrlParams();
      setExchanging(false);
      return;
    }

    if (processedAuthCodes.has(parsed.code)) {
      cleanUrlParams();
      setExchanging(false);
      return;
    }
    processedAuthCodes.add(parsed.code);

    void (async () => {
      try {
        await exchangePkceCodeForSession(parsed.code!);
        perfMark("auth:pkce_exchange");
        perfMeasure("pkce_exchange", "auth:oauth_callback", "auth:pkce_exchange");
        cleanUrlParams();
      } catch (err) {
        const msg = err instanceof Error ? err.message.toLowerCase() : "";
        // If Supabase SDK's detectSessionInUrl already exchanged the same code,
        // AuthContext will hydrate the active session cleanly.
        if (msg.includes("code verifier") || msg.includes("already used")) {
          cleanUrlParams();
        } else {
          setCallbackError(
            "Your sign-in link or OAuth callback code is invalid or expired. Please try signing in again."
          );
        }
      } finally {
        setExchanging(false);
      }
    })();
  }, [location.hash, location.search]);

  useEffect(() => {
    if (exchanging || loading || callbackError) return;

    if (isRecoveryCallback || passwordRecoveryActive) {
      navigate("/reset-password", { replace: true });
      return;
    }

    if (isAuthenticated) {
      let intendedRole: string | null = null;
      try {
        intendedRole = window.sessionStorage.getItem(
          INTENDED_SIGNUP_ROLE_STORAGE_KEY
        );
        window.sessionStorage.removeItem(INTENDED_SIGNUP_ROLE_STORAGE_KEY);
      } catch {
        // ignore storage errors
      }

      if (
        intendedRole === "client" &&
        profile?.role === "freelancer" &&
        !oauthRoleHandledRef.current
      ) {
        oauthRoleHandledRef.current = true;
        void (async () => {
          try {
            const res = await completeOAuthRoleApi("client");
            const refreshed = await refreshProfile();
            const finalRole = refreshed?.role ?? res.role ?? profile.role;
            navigate(resolvePostAuthDestination(finalRole), { replace: true });
          } catch {
            navigate(resolvePostAuthDestination(profile?.role), {
              replace: true,
            });
          }
        })();
        return;
      }

      navigate(resolvePostAuthDestination(profile?.role), { replace: true });
      return;
    }

    if (authStatus === "unauthenticated") {
      setCallbackError(
        "We could not complete sign-in from this callback link. Please try signing in again."
      );
    }
  }, [
    authStatus,
    callbackError,
    exchanging,
    isAuthenticated,
    isRecoveryCallback,
    loading,
    navigate,
    passwordRecoveryActive,
    profile?.role,
    refreshProfile,
  ]);

  if (exchanging || loading || authStatus === "hydrating_profile") {
    return (
      <AuthLoadingScreen
        status={authStatus}
        message="Completing secure sign-in..."
      />
    );
  }

  if (authStatus === "account_error" || authStatus === "service_error") {
    return (
      <AuthErrorCard
        error={
          authError ?? {
            kind:
              authStatus === "service_error" ? "network_error" : "invalid_role",
            message: "Unable to complete sign-in for this account.",
            retryable: authStatus === "service_error",
          }
        }
        onRetry={
          authStatus === "service_error"
            ? () => void refreshProfile()
            : undefined
        }
        onSignOut={() => void signOut()}
      />
    );
  }

  return (
    <div
      className="min-h-screen bg-cream flex items-center justify-center p-6"
      role="alert"
    >
      <div className="w-full max-w-md rounded-lg border-2 border-ink bg-white p-6 shadow-card">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border-[1.5px] border-ink bg-[#FFD9C2] text-ink">
            <AlertTriangle size={18} />
          </div>
          <div>
            <h1 className="font-display text-xl uppercase text-ink">
              Sign-In Incomplete
            </h1>
            <p className="mt-1 font-ui text-xs leading-relaxed text-ink/80">
              {callbackError ||
                "Your authentication callback could not be verified. Please try signing in again."}
            </p>
          </div>
        </div>
        <div className="mt-5 flex justify-end">
          <Link to="/login" className="br-btn br-btn-haldi px-4 py-2 text-xs">
            <span>Back to Sign In</span>
            <ArrowRight size={13} />
          </Link>
        </div>
      </div>
    </div>
  );
};
