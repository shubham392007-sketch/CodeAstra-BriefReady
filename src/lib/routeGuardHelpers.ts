import type { AuthErrorState, AuthStatus } from "./authSessionManager";

const AUTH_FLOW_PREFIXES = [
  "/login",
  "/signup",
  "/forgot-password",
  "/reset-password",
  "/verify-email",
  "/auth/callback",
];

export const POST_AUTH_NEXT_STORAGE_KEY = "briefready_post_auth_next";

/**
 * Validates that a post-authentication redirect path is a safe internal path.
 * Blocks protocol-relative URLs (//evil.com), external origins, javascript: URIs,
 * and redirect loops back into auth pages.
 */
export function sanitizeReturnToPath(
  raw: string | null | undefined,
  fallback = "/app/dashboard"
): string {
  if (!raw || typeof raw !== "string") return fallback;
  const trimmed = raw.trim();
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.startsWith("/\\")
  ) {
    return fallback;
  }
  if (/[\r\n\t]/.test(trimmed)) return fallback;
  try {
    const parsed = new URL(trimmed, "https://briefready.internal");
    if (parsed.origin !== "https://briefready.internal") {
      return fallback;
    }
    const normalized = `${parsed.pathname}${parsed.search}${parsed.hash}`;
    if (
      AUTH_FLOW_PREFIXES.some(
        (prefix) =>
          parsed.pathname === prefix || parsed.pathname.startsWith(`${prefix}/`)
      )
    ) {
      return fallback;
    }
    return normalized;
  } catch {
    return fallback;
  }
}

export function buildLoginRedirectTarget(
  pathname: string,
  search = "",
  hash = ""
): string {
  const safeNext = sanitizeReturnToPath(`${pathname}${search}${hash}`, "");
  if (!safeNext || safeNext === "/app/dashboard") {
    return "/login";
  }
  return `/login?next=${encodeURIComponent(safeNext)}`;
}

export type RouteAccessDecision =
  | "allow"
  | "loading"
  | "redirect_login"
  | "account_error"
  | "service_error";

export function evaluateRouteAccess(state: {
  loading: boolean;
  isAuthenticated: boolean;
  authStatus: AuthStatus;
  authError: AuthErrorState | null;
  configured: boolean;
  passwordRecoveryActive?: boolean;
}): RouteAccessDecision {
  if (!state.configured) {
    return "redirect_login";
  }
  if (
    state.loading ||
    state.authStatus === "initializing" ||
    state.authStatus === "hydrating_profile"
  ) {
    return "loading";
  }
  if (state.authStatus === "account_error") {
    return "account_error";
  }
  if (state.authStatus === "service_error") {
    return "service_error";
  }
  if (state.passwordRecoveryActive && !state.isAuthenticated) {
    return "redirect_login";
  }
  if (state.isAuthenticated) {
    return "allow";
  }
  return "redirect_login";
}

export interface ParsedCallbackParams {
  code: string | null;
  error: string | null;
  errorDescription: string | null;
  type: string | null;
  next: string | null;
}

export function parseAuthCallbackUrl(
  search: string,
  hash = ""
): ParsedCallbackParams {
  const searchParams = new URLSearchParams(search);
  const hashParams = new URLSearchParams(hash.replace(/^#/, ""));
  return {
    code: searchParams.get("code")?.trim() || null,
    error:
      searchParams.get("error")?.trim() ||
      hashParams.get("error")?.trim() ||
      null,
    errorDescription:
      searchParams.get("error_description")?.trim() ||
      hashParams.get("error_description")?.trim() ||
      null,
    type:
      searchParams.get("type")?.trim() ||
      hashParams.get("type")?.trim() ||
      null,
    next: searchParams.get("next")?.trim() || null,
  };
}
