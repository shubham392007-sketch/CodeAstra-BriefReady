import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export interface SupabaseBrowserEnv {
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_PUBLISHABLE_KEY?: string;
}

export interface SupabaseEnvValidationResult {
  ok: boolean;
  url: string;
  publishableKey: string;
  missing: string[];
  error?: string;
}

export const SUPABASE_AUTH_OPTIONS = {
  flowType: "pkce" as const,
  persistSession: true,
  autoRefreshToken: true,
  detectSessionInUrl: true,
};

export function validateSupabaseBrowserEnv(
  env?: SupabaseBrowserEnv
): SupabaseEnvValidationResult {
  const metaEnv = (import.meta as { env?: Record<string, unknown> }).env;
  const rawUrl =
    env?.VITE_SUPABASE_URL ??
    (typeof metaEnv?.VITE_SUPABASE_URL === "string"
      ? metaEnv.VITE_SUPABASE_URL
      : "");
  const rawKey =
    env?.VITE_SUPABASE_PUBLISHABLE_KEY ??
    (typeof metaEnv?.VITE_SUPABASE_PUBLISHABLE_KEY === "string"
      ? metaEnv.VITE_SUPABASE_PUBLISHABLE_KEY
      : "");

  const url = rawUrl.trim();
  const publishableKey = rawKey.trim();
  const missing: string[] = [];

  if (!url || url.includes("your-project-ref")) {
    missing.push("VITE_SUPABASE_URL");
  }
  if (!publishableKey || publishableKey.includes("your_publishable_key")) {
    missing.push("VITE_SUPABASE_PUBLISHABLE_KEY");
  }

  if (missing.length > 0) {
    return {
      ok: false,
      url,
      publishableKey,
      missing,
      error: `Missing or placeholder Supabase frontend configuration: ${missing.join(", ")}.`,
    };
  }

  return {
    ok: true,
    url,
    publishableKey,
    missing: [],
  };
}

export function createSupabaseBrowserClient(
  env?: SupabaseBrowserEnv
): SupabaseClient | null {
  const validation = validateSupabaseBrowserEnv(env);
  if (!validation.ok) {
    const metaEnv = (import.meta as { env?: Record<string, unknown> }).env;
    if (metaEnv?.DEV) {
      console.error("[BriefReady:Auth]", validation.error);
    }
    return null;
  }

  return createClient(validation.url, validation.publishableKey, {
    auth: SUPABASE_AUTH_OPTIONS,
  });
}

const initialValidation = validateSupabaseBrowserEnv();

export const isSupabaseBrowserConfigured = initialValidation.ok;

export const supabase: SupabaseClient | null = createSupabaseBrowserClient();
