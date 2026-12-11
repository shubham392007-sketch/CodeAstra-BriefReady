import type {
  AuthChangeEvent,
  Session,
  SupabaseClient,
  User,
} from "@supabase/supabase-js";
import {
  type ApprovedAuthRedirectPath,
  type RedirectOriginOptions,
  getAuthCallbackRedirectUrl,
  getEmailVerifyRedirectUrl,
  getPasswordResetRedirectUrl,
} from "./authRedirect";
import { supabase } from "./supabaseClient";

function requireSupabaseClient(client?: SupabaseClient | null): SupabaseClient {
  const resolved = client === undefined ? supabase : client;
  if (!resolved) {
    throw new Error(
      "Supabase authentication is not configured. Check VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY."
    );
  }
  return resolved;
}

export async function getCurrentSession(
  client?: SupabaseClient | null
): Promise<Session | null> {
  const sb = requireSupabaseClient(client);
  const { data, error } = await sb.auth.getSession();
  if (error) {
    throw new Error(error.message || "Failed to read current Supabase session.");
  }
  return data.session ?? null;
}

export async function getCurrentUser(
  client?: SupabaseClient | null
): Promise<User | null> {
  const sb = requireSupabaseClient(client);
  const { data, error } = await sb.auth.getUser();
  if (error) {
    throw new Error(error.message || "Failed to fetch authenticated user.");
  }
  return data.user ?? null;
}

export function isInvalidSessionError(err: unknown): boolean {
  if (!err) return false;
  const message =
    err instanceof Error
      ? err.message
      : typeof err === "object" && "message" in err && typeof (err as { message?: unknown }).message === "string"
        ? (err as { message: string }).message
        : String(err);
  const code =
    typeof err === "object" && "code" in err && typeof (err as { code?: unknown }).code === "string"
      ? (err as { code: string }).code
      : "";
  const lower = `${code} ${message}`.toLowerCase();
  return (
    lower.includes("refresh_token_not_found") ||
    lower.includes("invalid refresh token") ||
    lower.includes("refresh token not found") ||
    lower.includes("invalid_grant") ||
    lower.includes("session_not_found") ||
    lower.includes("session from session_id claim") ||
    lower.includes("bad_jwt") ||
    lower.includes("invalid jwt") ||
    lower.includes("jwt expired")
  );
}

export async function clearLocalSupabaseSession(
  client?: SupabaseClient | null
): Promise<void> {
  const sb = client === undefined ? supabase : client;
  if (!sb) return;
  try {
    await sb.auth.signOut({ scope: "local" });
  } catch {
    // Ignore local sign-out cleanup failures
  }
}

export async function refreshCurrentSession(
  client?: SupabaseClient | null
): Promise<Session | null> {
  const sb = requireSupabaseClient(client);
  const { data, error } = await sb.auth.refreshSession();
  if (error) {
    if (isInvalidSessionError(error)) {
      await clearLocalSupabaseSession(sb);
      return null;
    }
    throw new Error(error.message || "Failed to refresh Supabase session.");
  }
  return data.session ?? null;
}

export async function signOutSession(
  client?: SupabaseClient | null
): Promise<void> {
  const sb = requireSupabaseClient(client);
  const { error } = await sb.auth.signOut();
  if (error) {
    throw new Error(error.message || "Failed to sign out of Supabase session.");
  }
}

export interface OAuthStartOptions {
  callbackPath?: ApprovedAuthRedirectPath;
  redirectOptions?: RedirectOriginOptions;
  client?: SupabaseClient | null;
}

async function startOAuthProvider(
  provider: "google" | "github",
  options?: OAuthStartOptions
): Promise<{ url: string }> {
  const sb = requireSupabaseClient(options?.client);
  const redirectTo = getAuthCallbackRedirectUrl(
    options?.callbackPath ?? "/auth/callback",
    options?.redirectOptions
  );
  const { data, error } = await sb.auth.signInWithOAuth({
    provider,
    options: { redirectTo },
  });
  if (error) {
    throw new Error(error.message || `Failed to start ${provider} OAuth sign-in.`);
  }
  return { url: data.url ?? "" };
}

export async function signInWithGoogleOAuth(
  options?: OAuthStartOptions
): Promise<{ url: string }> {
  return startOAuthProvider("google", options);
}

export async function signInWithGitHubOAuth(
  options?: OAuthStartOptions
): Promise<{ url: string }> {
  return startOAuthProvider("github", options);
}

export async function signInWithEmailPassword(
  credentials: { email: string; password: string },
  client?: SupabaseClient | null
): Promise<{ session: Session | null; user: User | null }> {
  const sb = requireSupabaseClient(client);
  const { data, error } = await sb.auth.signInWithPassword({
    email: credentials.email.trim(),
    password: credentials.password,
  });
  if (error) {
    throw new Error(error.message || "Email/password sign-in failed.");
  }
  return {
    session: data.session ?? null,
    user: data.user ?? null,
  };
}

export async function signUpWithEmailPassword(
  payload: {
    email: string;
    password: string;
    fullName?: string;
    accountType?: "freelancer" | "client";
    redirectOptions?: RedirectOriginOptions;
  },
  client?: SupabaseClient | null
): Promise<{
  session: Session | null;
  user: User | null;
  alreadyRegistered: boolean;
}> {
  const sb = requireSupabaseClient(client);
  const emailRedirectTo = getEmailVerifyRedirectUrl(payload.redirectOptions);
  const metadata: Record<string, string> = {};
  if (payload.fullName?.trim()) {
    metadata.full_name = payload.fullName.trim();
  }
  if (payload.accountType === "client") {
    metadata.signup_role = "client";
  }
  const { data, error } = await sb.auth.signUp({
    email: payload.email.trim(),
    password: payload.password,
    options: {
      emailRedirectTo,
      data: Object.keys(metadata).length > 0 ? metadata : undefined,
    },
  });
  if (error) {
    throw new Error(error.message || "Email/password sign-up failed.");
  }
  const alreadyRegistered = Boolean(
    data.user &&
      Array.isArray(data.user.identities) &&
      data.user.identities.length === 0
  );
  return {
    session: data.session ?? null,
    user: data.user ?? null,
    alreadyRegistered,
  };
}

export async function resendSignupVerificationEmail(
  email: string,
  options?: {
    redirectOptions?: RedirectOriginOptions;
    client?: SupabaseClient | null;
  }
): Promise<void> {
  const sb = requireSupabaseClient(options?.client);
  const emailRedirectTo = getEmailVerifyRedirectUrl(options?.redirectOptions);
  const { error } = await sb.auth.resend({
    type: "signup",
    email: email.trim(),
    options: { emailRedirectTo },
  });
  if (error) {
    throw new Error(error.message || "Failed to resend verification email.");
  }
}

export async function sendPasswordRecoveryEmail(
  email: string,
  options?: {
    redirectOptions?: RedirectOriginOptions;
    client?: SupabaseClient | null;
  }
): Promise<void> {
  const sb = requireSupabaseClient(options?.client);
  const redirectTo = getPasswordResetRedirectUrl(options?.redirectOptions);
  const { error } = await sb.auth.resetPasswordForEmail(email.trim(), {
    redirectTo,
  });
  if (error) {
    throw new Error(error.message || "Failed to initiate password recovery.");
  }
}

export async function exchangePkceCodeForSession(
  authCode: string,
  client?: SupabaseClient | null
): Promise<{ session: Session | null; user: User | null }> {
  const cleanCode = authCode.trim();
  if (!cleanCode) {
    throw new Error("Missing PKCE authorization code.");
  }
  const sb = requireSupabaseClient(client);
  const { data, error } = await sb.auth.exchangeCodeForSession(cleanCode);
  if (error) {
    throw new Error(
      error.message || "Failed to exchange PKCE authorization code for session."
    );
  }
  return {
    session: data.session ?? null,
    user: data.user ?? null,
  };
}

export interface AuthStateSubscriptionHandlers {
  onInitialSession?: (session: Session | null) => void;
  onAuthChange: (event: AuthChangeEvent, session: Session | null) => void;
  onError?: (error: Error) => void;
}

/**
 * Coordinates initial Supabase session loading with onAuthStateChange
 * to prevent duplicate listeners, stale updates after unsubscribe, and race conditions.
 */
export function subscribeToAuthState(
  handlers: AuthStateSubscriptionHandlers,
  client?: SupabaseClient | null
): () => void {
  const sb = client === undefined ? supabase : client;
  if (!sb) {
    handlers.onInitialSession?.(null);
    return () => undefined;
  }

  let disposed = false;
  let initialSettled = false;
  let lastTokenKey: string | null | undefined = undefined;

  const {
    data: { subscription },
  } = sb.auth.onAuthStateChange((event, nextSession) => {
    if (disposed) return;
    initialSettled = true;
    const tokenKey = nextSession?.access_token ?? null;
    if (event === "TOKEN_REFRESHED" && tokenKey === lastTokenKey) {
      return;
    }
    lastTokenKey = tokenKey;
    handlers.onAuthChange(event, nextSession ?? null);
  });

  sb.auth
    .getSession()
    .then(({ data, error }) => {
      if (disposed || initialSettled) return;
      if (error) {
        if (isInvalidSessionError(error)) {
          void clearLocalSupabaseSession(sb);
          lastTokenKey = null;
          handlers.onInitialSession?.(null);
          return;
        }
        handlers.onError?.(new Error(error.message));
        return;
      }
      const session = data.session ?? null;
      lastTokenKey = session?.access_token ?? null;
      handlers.onInitialSession?.(session);
    })
    .catch((err) => {
      if (disposed || initialSettled) return;
      handlers.onError?.(
        err instanceof Error ? err : new Error("Failed to load initial session.")
      );
    });

  return () => {
    disposed = true;
    subscription.unsubscribe();
  };
}
