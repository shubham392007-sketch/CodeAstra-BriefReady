import "dotenv/config";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { buildPgSslConfig } from "../cloudSync.js";
import { validateEncryptionKeyConfig } from "../crypto.js";
import { DEFAULT_OLLAMA_BASE_URL, isLoopbackUrl } from "../providers.js";

export interface PreflightIssue {
  level: "error" | "warning";
  area: string;
  variable?: string;
  message: string;
}

export interface PreflightReport {
  ok: boolean;
  checkedAt: string;
  issues: PreflightIssue[];
  summary: {
    errors: number;
    warnings: number;
    cloudOfflineDisabled: boolean;
    strictTlsEnabled: boolean;
  };
}

function isNonPlaceholderHttpsUrl(raw: string): {
  valid: boolean;
  reason?: string;
  host?: string;
} {
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== "https:") {
      return { valid: false, reason: "must use https://" };
    }
    const host = parsed.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === "::1" ||
      host === "[::1]" ||
      host === "0.0.0.0"
    ) {
      return { valid: false, reason: "must not point to localhost/loopback" };
    }
    return { valid: true, host };
  } catch {
    return { valid: false, reason: "is not a valid URL" };
  }
}

function requirePresent(
  env: NodeJS.ProcessEnv,
  name: string,
  area: string,
  issues: PreflightIssue[]
): string {
  const val = (env[name] || "").trim();
  if (!val) {
    issues.push({
      level: "error",
      area,
      variable: name,
      message: `${name} is missing or empty.`,
    });
  }
  return val;
}

/**
 * Validates production readiness for Vercel, Render, Supabase, Postgres TLS,
 * encryption keys, persistent disk paths, email delivery, and AI providers.
 * Never prints or includes any secret values in its output.
 */
export function runProductionPreflight(
  inputEnv: NodeJS.ProcessEnv = process.env
): PreflightReport {
  const env: NodeJS.ProcessEnv = {
    ...inputEnv,
    NODE_ENV: "production",
  };
  const issues: PreflightIssue[] = [];

  // 1. Encryption master key (>= 32 non-placeholder chars)
  const prevKey = process.env.BRIEFREADY_ENCRYPTION_KEY;
  const prevNodeEnv = process.env.NODE_ENV;
  const prevRender = process.env.RENDER;
  try {
    process.env.NODE_ENV = "production";
    if (env.BRIEFREADY_ENCRYPTION_KEY === undefined) {
      delete process.env.BRIEFREADY_ENCRYPTION_KEY;
    } else {
      process.env.BRIEFREADY_ENCRYPTION_KEY = env.BRIEFREADY_ENCRYPTION_KEY;
    }
    if (env.RENDER === undefined) {
      delete process.env.RENDER;
    } else {
      process.env.RENDER = env.RENDER;
    }
    validateEncryptionKeyConfig();
  } catch (err) {
    issues.push({
      level: "error",
      area: "Encryption",
      variable: "BRIEFREADY_ENCRYPTION_KEY",
      message:
        err instanceof Error
          ? err.message
          : "BRIEFREADY_ENCRYPTION_KEY failed validation.",
    });
  } finally {
    if (prevKey === undefined) delete process.env.BRIEFREADY_ENCRYPTION_KEY;
    else process.env.BRIEFREADY_ENCRYPTION_KEY = prevKey;
    if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevNodeEnv;
    if (prevRender === undefined) delete process.env.RENDER;
    else process.env.RENDER = prevRender;
  }

  // 2. Allowed CORS origins & HTTPS frontend origin
  const allowedOriginRaw = requirePresent(
    env,
    "BRIEFREADY_ALLOWED_ORIGIN",
    "CORS / Origin",
    issues
  );
  if (allowedOriginRaw) {
    const origins = allowedOriginRaw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (origins.length === 0) {
      issues.push({
        level: "error",
        area: "CORS / Origin",
        variable: "BRIEFREADY_ALLOWED_ORIGIN",
        message: "BRIEFREADY_ALLOWED_ORIGIN contains no valid origins.",
      });
    }
    for (const o of origins) {
      const check = isNonPlaceholderHttpsUrl(o);
      if (!check.valid) {
        issues.push({
          level: "error",
          area: "CORS / Origin",
          variable: "BRIEFREADY_ALLOWED_ORIGIN",
          message: `BRIEFREADY_ALLOWED_ORIGIN entry ${check.reason}.`,
        });
      }
    }
  }

  // 3. Frontend public Vercel variables (cross-checked against backend config)
  const viteSupabaseUrl = requirePresent(
    env,
    "VITE_SUPABASE_URL",
    "Frontend Public",
    issues
  );
  if (viteSupabaseUrl) {
    const chk = isNonPlaceholderHttpsUrl(viteSupabaseUrl);
    if (!chk.valid) {
      issues.push({
        level: "error",
        area: "Frontend Public",
        variable: "VITE_SUPABASE_URL",
        message: `VITE_SUPABASE_URL ${chk.reason}.`,
      });
    }
  }

  const vitePubKey = requirePresent(
    env,
    "VITE_SUPABASE_PUBLISHABLE_KEY",
    "Frontend Public",
    issues
  );
  const backendSecretKey = (
    env.SUPABASE_SECRET_KEY ||
    env.SUPABASE_SERVICE_ROLE_KEY ||
    ""
  ).trim();
  if (vitePubKey) {
    if (vitePubKey.startsWith("sb_secret_")) {
      issues.push({
        level: "error",
        area: "Frontend Public",
        variable: "VITE_SUPABASE_PUBLISHABLE_KEY",
        message: "CRITICAL: VITE_SUPABASE_PUBLISHABLE_KEY appears to be a secret key.",
      });
    }
    if (backendSecretKey && vitePubKey === backendSecretKey) {
      issues.push({
        level: "error",
        area: "Frontend Public",
        variable: "VITE_SUPABASE_PUBLISHABLE_KEY",
        message: "CRITICAL: VITE_SUPABASE_PUBLISHABLE_KEY matches backend secret key.",
      });
    }
  }

  const viteAppOrigin = requirePresent(
    env,
    "VITE_APP_ORIGIN",
    "Frontend Public",
    issues
  );
  if (viteAppOrigin) {
    const chk = isNonPlaceholderHttpsUrl(viteAppOrigin);
    if (!chk.valid) {
      issues.push({
        level: "error",
        area: "Frontend Public",
        variable: "VITE_APP_ORIGIN",
        message: `VITE_APP_ORIGIN ${chk.reason}.`,
      });
    }
  }

  const viteApiBaseUrl = requirePresent(
    env,
    "VITE_API_BASE_URL",
    "Frontend Public",
    issues
  );
  if (viteApiBaseUrl) {
    const chk = isNonPlaceholderHttpsUrl(viteApiBaseUrl);
    if (!chk.valid) {
      issues.push({
        level: "error",
        area: "Frontend Public",
        variable: "VITE_API_BASE_URL",
        message: `VITE_API_BASE_URL ${chk.reason}.`,
      });
    }
  }

  // 4. Supabase backend & Postgres strict TLS
  const supabaseUrl = requirePresent(env, "SUPABASE_URL", "Supabase", issues);
  if (supabaseUrl) {
    const chk = isNonPlaceholderHttpsUrl(supabaseUrl);
    if (!chk.valid) {
      issues.push({
        level: "error",
        area: "Supabase",
        variable: "SUPABASE_URL",
        message: `SUPABASE_URL ${chk.reason}.`,
      });
    } else if (viteSupabaseUrl && supabaseUrl !== viteSupabaseUrl) {
      issues.push({
        level: "error",
        area: "Supabase",
        variable: "SUPABASE_URL",
        message: "SUPABASE_URL and VITE_SUPABASE_URL do not match.",
      });
    }
  }

  if (
    !(env.SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_ANON_KEY || "").trim()
  ) {
    issues.push({
      level: "error",
      area: "Supabase",
      variable: "SUPABASE_PUBLISHABLE_KEY",
      message: "SUPABASE_PUBLISHABLE_KEY (or SUPABASE_ANON_KEY) is missing.",
    });
  }
  if (!backendSecretKey) {
    issues.push({
      level: "error",
      area: "Supabase",
      variable: "SUPABASE_SECRET_KEY",
      message: "SUPABASE_SECRET_KEY (or SUPABASE_SERVICE_ROLE_KEY) is missing.",
    });
  }

  if (env.BRIEFREADY_DISABLE_CLOUD_SYNC === "true") {
    issues.push({
      level: "error",
      area: "Postgres",
      variable: "BRIEFREADY_DISABLE_CLOUD_SYNC",
      message: "BRIEFREADY_DISABLE_CLOUD_SYNC=true must not be enabled in production.",
    });
  }
  if (env.BRIEFREADY_USE_SQLITE === "true") {
    issues.push({
      level: "error",
      area: "Postgres",
      variable: "BRIEFREADY_USE_SQLITE",
      message: "BRIEFREADY_USE_SQLITE=true is disallowed in production; Supabase PostgreSQL is authoritative.",
    });
  }
  if (env.BRIEFREADY_DB_SSL_STRICT === "false") {
    issues.push({
      level: "error",
      area: "Postgres TLS",
      variable: "BRIEFREADY_DB_SSL_STRICT",
      message: "BRIEFREADY_DB_SSL_STRICT=false is disallowed in production.",
    });
  }

  const databaseUrl = requirePresent(env, "DATABASE_URL", "Postgres", issues);
  let dbHost = "";
  if (databaseUrl) {
    try {
      const parsed = new URL(databaseUrl);
      if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:") {
        issues.push({
          level: "error",
          area: "Postgres",
          variable: "DATABASE_URL",
          message: "DATABASE_URL must use postgres:// or postgresql:// scheme.",
        });
      }
      dbHost = parsed.hostname.toLowerCase();
    } catch {
      issues.push({
        level: "error",
        area: "Postgres",
        variable: "DATABASE_URL",
        message: "DATABASE_URL is not a valid connection URI.",
      });
    }
  }

  let strictTlsEnabled = false;
  try {
    const sslCfg = buildPgSslConfig(env);
    strictTlsEnabled = sslCfg.rejectUnauthorized === true;
    if (!strictTlsEnabled) {
      issues.push({
        level: "error",
        area: "Postgres TLS",
        variable: "SUPABASE_DB_CA_CERT",
        message: "Postgres SSL rejectUnauthorized resolved to false.",
      });
    } else if (
      !sslCfg.ca &&
      (dbHost.includes("supabase.co") || dbHost.includes("supabase.com"))
    ) {
      issues.push({
        level: "error",
        area: "Postgres TLS",
        variable: "SUPABASE_DB_CA_CERT",
        message:
          "SUPABASE_DB_CA_CERT is missing; strict TLS against Supabase Postgres/pooler requires Supabase's CA certificate.",
      });
    }
  } catch (err) {
    issues.push({
      level: "error",
      area: "Postgres TLS",
      variable: "SUPABASE_DB_CA_CERT",
      message:
        err instanceof Error
          ? err.message
          : "SUPABASE_DB_CA_CERT failed validation.",
    });
  }

  // 5. Render Free Stateless Runtime (Authoritative Postgres + pgvector)
  for (const name of [
    "BRIEFREADY_DATA_DIR",
    "BRIEFREADY_DB_PATH",
    "BRIEFREADY_CHROMA_DIR",
  ] as const) {
    const p = (env[name] || "").trim();
    if (!p) continue;
    if (p === ":memory:") {
      issues.push({
        level: "error",
        area: "Runtime Storage",
        variable: name,
        message: `${name} must not use :memory: in production.`,
      });
    } else if (!path.posix.isAbsolute(p) && !path.win32.isAbsolute(p)) {
      issues.push({
        level: "error",
        area: "Runtime Storage",
        variable: name,
        message: `${name} (when provided) must be an absolute path.`,
      });
    }
  }

  // 6. Cloud AI & Offline Unavailability Verification
  requirePresent(env, "SARVAM_API_KEY", "Online AI", issues);
  const sarvamBase = (env.SARVAM_API_BASE_URL || "https://api.sarvam.ai").trim();
  if (sarvamBase) {
    const chk = isNonPlaceholderHttpsUrl(sarvamBase);
    if (!chk.valid) {
      issues.push({
        level: "error",
        area: "Online AI",
        variable: "SARVAM_API_BASE_URL",
        message: `SARVAM_API_BASE_URL ${chk.reason}.`,
      });
    }
  }

  const cloudFlag =
    env.RENDER === "true" || env.BRIEFREADY_CLOUD_DEPLOYMENT === "true";
  if (!cloudFlag) {
    issues.push({
      level: "warning",
      area: "Cloud Runtime",
      variable: "BRIEFREADY_CLOUD_DEPLOYMENT",
      message:
        "Neither RENDER=true nor BRIEFREADY_CLOUD_DEPLOYMENT=true is set (Render injects RENDER=true at runtime).",
    });
  }

  const ollamaUrl = (env.OLLAMA_BASE_URL || DEFAULT_OLLAMA_BASE_URL).trim();
  const cloudOfflineDisabled = isLoopbackUrl(ollamaUrl);
  if (!cloudOfflineDisabled) {
    const chk = isNonPlaceholderHttpsUrl(ollamaUrl);
    if (!chk.valid) {
      issues.push({
        level: "warning",
        area: "Offline AI",
        variable: "OLLAMA_BASE_URL",
        message: `Custom non-loopback OLLAMA_BASE_URL ${chk.reason}. Leave loopback/unset so cloud Offline Mode reports Unavailable.`,
      });
    }
  }

  // 7. Email Delivery & Reverse Proxy Hops
  requirePresent(env, "RESEND_API_KEY", "Email Delivery", issues);
  requirePresent(env, "RESEND_FROM_EMAIL", "Email Delivery", issues);
  const appBaseUrl = requirePresent(env, "APP_BASE_URL", "Email Delivery", issues);
  if (appBaseUrl) {
    const chk = isNonPlaceholderHttpsUrl(appBaseUrl);
    if (!chk.valid) {
      issues.push({
        level: "error",
        area: "Email Delivery",
        variable: "APP_BASE_URL",
        message: `APP_BASE_URL ${chk.reason}.`,
      });
    }
  }

  const hopsRaw = (env.BRIEFREADY_TRUST_PROXY_HOPS || "1").trim();
  const hops = Number.parseInt(hopsRaw, 10);
  if (!Number.isInteger(hops) || hops < 1 || hops > 3) {
    issues.push({
      level: "warning",
      area: "Reverse Proxy",
      variable: "BRIEFREADY_TRUST_PROXY_HOPS",
      message: "BRIEFREADY_TRUST_PROXY_HOPS should be 1..3 (defaults to 1).",
    });
  }

  const errors = issues.filter((i) => i.level === "error").length;
  const warnings = issues.filter((i) => i.level === "warning").length;

  return {
    ok: errors === 0,
    checkedAt: new Date().toISOString(),
    issues,
    summary: {
      errors,
      warnings,
      cloudOfflineDisabled,
      strictTlsEnabled,
    },
  };
}

const isEntrypoint =
  typeof process.argv[1] === "string" &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isEntrypoint) {
  const report = runProductionPreflight(process.env);
  console.log(JSON.stringify(report, null, 2));
  if (!report.ok) {
    process.exitCode = 1;
  }
}
