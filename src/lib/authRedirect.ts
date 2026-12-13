export const APPROVED_AUTH_REDIRECT_PATHS = [
  "/auth/callback",
  "/login",
  "/reset-password",
  "/verify-email",
  "/app/dashboard",
] as const;

export type ApprovedAuthRedirectPath =
  (typeof APPROVED_AUTH_REDIRECT_PATHS)[number];

const APPROVED_PATH_SET = new Set<string>(APPROVED_AUTH_REDIRECT_PATHS);

export interface RedirectOriginOptions {
  configuredOrigin?: string;
  windowOrigin?: string;
  isDev?: boolean;
}

function normalizeOrigin(raw: string | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim().replace(/\/+$/, "");
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

/**
 * Resolves the canonical frontend origin for Supabase OAuth and email redirects.
 * Never hardcodes localhost for production builds.
 */
export function getFrontendOrigin(options?: RedirectOriginOptions): string {
  const metaEnv = (import.meta as { env?: Record<string, unknown> }).env;
  const browserOrigin = normalizeOrigin(
    options?.windowOrigin ??
      (typeof window !== "undefined" ? window.location.origin : undefined)
  );
  // Keep local development isolated from any deployed VITE_APP_ORIGIN
  if (
    browserOrigin &&
    /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(browserOrigin)
  ) {
    return browserOrigin;
  }

  const configured = normalizeOrigin(
    options?.configuredOrigin ??
      (typeof metaEnv?.VITE_APP_ORIGIN === "string"
        ? metaEnv.VITE_APP_ORIGIN
        : undefined)
  );
  if (configured) return configured;

  if (browserOrigin) return browserOrigin;

  const isDev =
    options?.isDev ??
    Boolean(typeof metaEnv?.DEV === "boolean" ? metaEnv.DEV : false);
  if (isDev) {
    return "http://localhost:5173";
  }

  throw new Error(
    "Unable to resolve frontend origin for Supabase redirect. Configure VITE_APP_ORIGIN in production."
  );
}

export function isApprovedRedirectPath(path: string): boolean {
  const cleanPath = path.split("?")[0]?.split("#")[0] || "";
  return APPROVED_PATH_SET.has(cleanPath);
}

/**
 * Builds an allowlist-validated redirect URL for Supabase PKCE OAuth callbacks.
 */
export function getAuthCallbackRedirectUrl(
  callbackPath: ApprovedAuthRedirectPath = "/auth/callback",
  options?: RedirectOriginOptions
): string {
  if (!isApprovedRedirectPath(callbackPath)) {
    throw new Error(`Unapproved auth redirect path: ${callbackPath}`);
  }
  const origin = getFrontendOrigin(options);
  return `${origin}${callbackPath}`;
}

export function getPasswordResetRedirectUrl(
  options?: RedirectOriginOptions
): string {
  return getAuthCallbackRedirectUrl("/reset-password", options);
}

export function getEmailVerifyRedirectUrl(
  options?: RedirectOriginOptions
): string {
  return getAuthCallbackRedirectUrl("/verify-email", options);
}
