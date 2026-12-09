import React from "react";
import { AlertTriangle, RefreshCw, LogOut, ShieldAlert } from "lucide-react";
import type { AuthErrorState, AuthStatus } from "@/lib/authSessionManager";

interface AuthLoadingScreenProps {
  status?: AuthStatus;
  message?: string;
}

export const AuthLoadingScreen: React.FC<AuthLoadingScreenProps> = ({
  status = "initializing",
  message,
}) => {
  const label =
    message ??
    (status === "hydrating_profile"
      ? "Verifying BriefReady freelancer profile..."
      : "Restoring BriefReady session...");

  return (
    <div
      className="min-h-screen bg-cream flex items-center justify-center p-6"
      role="status"
      aria-live="polite"
    >
      <div className="w-full max-w-md rounded-lg border-2 border-ink bg-white p-6 shadow-card text-center">
        <div className="mx-auto mb-3 h-7 w-7 animate-spin rounded-full border-2 border-ink border-t-haldi" />
        <p className="font-mono text-xs font-bold uppercase tracking-wide text-ink">
          {label}
        </p>
      </div>
    </div>
  );
};

interface AuthErrorCardProps {
  error: AuthErrorState;
  onRetry?: () => void;
  onSignOut?: () => void;
}

export const AuthErrorCard: React.FC<AuthErrorCardProps> = ({
  error,
  onRetry,
  onSignOut,
}) => {
  const isNetwork = error.kind === "network_error" || error.kind === "session_error";
  const title = isNetwork
    ? "Connection Issue"
    : error.kind === "account_suspended"
      ? "Account Suspended"
      : error.kind === "account_deleted"
        ? "Account Removed"
        : error.kind === "profile_missing"
          ? "Profile Unavailable"
          : "Access Restricted";

  return (
    <div
      className="min-h-screen bg-cream flex items-center justify-center p-6"
      role="alert"
    >
      <div className="w-full max-w-md rounded-lg border-2 border-ink bg-white p-6 shadow-card">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border-[1.5px] border-ink bg-[#FFD9C2] text-ink">
            {isNetwork ? <AlertTriangle size={18} /> : <ShieldAlert size={18} />}
          </div>
          <div>
            <h1 className="font-display text-xl uppercase text-ink">{title}</h1>
            <p className="mt-1 font-ui text-xs leading-relaxed text-ink/80">
              {error.message}
            </p>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
          {error.retryable && onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="br-btn br-btn-haldi px-3.5 py-2 text-xs"
            >
              <RefreshCw size={13} />
              <span>Retry</span>
            </button>
          )}
          {onSignOut && (
            <button
              type="button"
              onClick={onSignOut}
              className="br-btn br-btn-ghost px-3.5 py-2 text-xs"
            >
              <LogOut size={13} />
              <span>Sign Out</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
