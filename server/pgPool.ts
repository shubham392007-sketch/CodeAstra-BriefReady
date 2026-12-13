import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import pg from "pg";
import { logStructured } from "./logger.js";

// Ensure PostgreSQL COUNT(*) / BIGINT (OID 20) parses as JS number consistently with SQLite
pg.types.setTypeParser(20, (val: string) => {
  const parsed = Number(val);
  return Number.isSafeInteger(parsed) ? parsed : Number.parseInt(val, 10);
});

const PEM_CERT_BLOCK_RE =
  /-----BEGIN CERTIFICATE-----\s*([\s\S]+?)\s*-----END CERTIFICATE-----/g;

export interface PgSslConfig {
  rejectUnauthorized: boolean;
  ca?: string;
}

export interface PgQueryExecutor {
  query(
    sql: string,
    params?: unknown[]
  ): Promise<{ rows: Array<Record<string, unknown>>; rowCount: number | null }>;
}

export interface PgTestPoolOverride {
  connect(): Promise<PgQueryExecutor & { release(): void }>;
  query(
    sql: string,
    params?: unknown[]
  ): Promise<{ rows: Array<Record<string, unknown>>; rowCount: number | null }>;
  end?(): Promise<void>;
}

let pool: pg.Pool | null = null;
let usingPooler = false;
let poolSwitchPromise: Promise<pg.Pool> | null = null;
let testPoolOverride: PgTestPoolOverride | null = null;

export function setPgPoolOverrideForTest(
  override: PgTestPoolOverride | null
): void {
  testPoolOverride = override;
}

export function hasPgPoolOverrideForTest(): boolean {
  return testPoolOverride !== null;
}

/**
 * Resolves and validates `SUPABASE_DB_CA_CERT` from either:
 * 1. Inline PEM certificate content (supports escaped `\n` sequences), or
 * 2. A filesystem path to a `.crt`/`.pem` certificate bundle (e.g. Render Secret File).
 *
 * Throws on missing files or malformed PEM content; never silently disables TLS.
 */
export function resolveSupabaseCaCert(rawInput: string): string {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    throw new Error("SUPABASE_DB_CA_CERT is empty.");
  }

  let pemContent: string;
  if (trimmed.includes("-----BEGIN")) {
    pemContent = trimmed.replace(/\\n/g, "\n").replace(/\r\n/g, "\n");
  } else {
    const resolvedPath = path.resolve(trimmed);
    if (!fs.existsSync(resolvedPath)) {
      throw new Error(
        `SUPABASE_DB_CA_CERT path does not exist (${path.basename(resolvedPath) || "invalid path"}) and value is not inline PEM content.`
      );
    }
    const stat = fs.statSync(resolvedPath);
    if (!stat.isFile()) {
      throw new Error("SUPABASE_DB_CA_CERT path does not point to a file.");
    }
    pemContent = fs.readFileSync(resolvedPath, "utf8").replace(/\r\n/g, "\n");
  }

  const blocks = [...pemContent.matchAll(PEM_CERT_BLOCK_RE)];
  if (blocks.length === 0) {
    throw new Error(
      "Malformed SUPABASE_DB_CA_CERT: expected PEM content with BEGIN/END CERTIFICATE markers."
    );
  }

  for (const match of blocks) {
    const body = (match[1] || "").replace(/\s+/g, "");
    if (!body || !/^[A-Za-z0-9+/=]+$/.test(body)) {
      throw new Error(
        "Malformed SUPABASE_DB_CA_CERT: certificate block contains invalid or empty base64 data."
      );
    }
  }

  return pemContent;
}

/**
 * Builds PostgreSQL TLS configuration.
 * - Production (`NODE_ENV=production` or `RENDER=true`) NEVER disables certificate verification.
 * - When `SUPABASE_DB_CA_CERT` is provided, it validates PEM/file content and sets `rejectUnauthorized: true`.
 */
export function buildPgSslConfig(
  env: NodeJS.ProcessEnv = process.env
): PgSslConfig {
  const rawCa = (env.SUPABASE_DB_CA_CERT || "").trim();
  if (rawCa) {
    return {
      rejectUnauthorized: true,
      ca: resolveSupabaseCaCert(rawCa),
    };
  }
  const isProd = env.NODE_ENV === "production" || env.RENDER === "true";
  if (isProd || env.BRIEFREADY_DB_SSL_STRICT === "true") {
    return { rejectUnauthorized: true };
  }
  return { rejectUnauthorized: false };
}

export function buildPoolerConfig(
  env: NodeJS.ProcessEnv = process.env
): pg.PoolConfig | null {
  const rawUrl = env.DATABASE_URL;
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl);
    if (
      !parsed.hostname.startsWith("db.") ||
      !parsed.hostname.endsWith(".supabase.co")
    ) {
      return null;
    }
    const ref = parsed.hostname
      .replace(/^db\./, "")
      .replace(/\.supabase\.co$/, "");
    const effectivePort = Number(env.SUPABASE_DB_POOLER_PORT || 5432);
    return {
      host:
        env.SUPABASE_DB_POOLER_HOST ||
        "aws-1-ap-northeast-2.pooler.supabase.com",
      port: effectivePort,
      database: parsed.pathname.replace(/^\//, "") || "postgres",
      user: `postgres.${ref}`,
      password: decodeURIComponent(parsed.password),
      ssl: buildPgSslConfig(env),
      max: Number(
        env.BRIEFREADY_PG_POOL_MAX || (effectivePort === 6543 ? 10 : 4)
      ),
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 20_000,
    };
  } catch {
    return null;
  }
}

function attachPoolErrorHandler(p: pg.Pool): pg.Pool {
  p.on("error", (err) => {
    logStructured("warn", "PGPool", {
      event: "pool_error",
      error: err instanceof Error ? err.message : String(err),
    });
  });
  return p;
}

async function attachClientErrorHandler(
  client: pg.PoolClient
): Promise<pg.PoolClient> {
  if (
    (client as unknown as { __briefreadyErrAttached?: boolean })
      .__briefreadyErrAttached
  ) {
    return client;
  }
  (
    client as unknown as { __briefreadyErrAttached?: boolean }
  ).__briefreadyErrAttached = true;
  client.on("error", (err) => {
    logStructured("warn", "PGPool", {
      event: "client_error",
      error: err instanceof Error ? err.message : String(err),
    });
  });
  return client;
}

export function getSharedPgPool(): pg.Pool {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is not configured.");
  }
  if (!pool) {
    const preferPooler =
      process.env.RENDER === "true" && Boolean(process.env.SUPABASE_DB_POOLER_HOST);
    const poolerCfg = preferPooler ? buildPoolerConfig() : null;
    if (poolerCfg) {
      usingPooler = true;
      pool = attachPoolErrorHandler(new pg.Pool(poolerCfg));
    } else {
      pool = attachPoolErrorHandler(
        new pg.Pool({
          connectionString: process.env.DATABASE_URL,
          ssl: buildPgSslConfig(),
          max: Number(
            process.env.BRIEFREADY_PG_POOL_MAX ||
              (process.env.NODE_ENV === "production" || process.env.RENDER === "true" ? 8 : 4)
          ),
          idleTimeoutMillis: 30_000,
          connectionTimeoutMillis: 15_000,
        })
      );
    }
  }
  return pool;
}

export async function connectPgWithFallback(): Promise<
  PgQueryExecutor & { release(): void }
> {
  if (testPoolOverride) {
    return testPoolOverride.connect();
  }
  const activePool = getSharedPgPool();
  try {
    return await attachClientErrorHandler(await activePool.connect());
  } catch (err) {
    const code = (err as { code?: string })?.code;
    const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
    const poolerCfg = buildPoolerConfig();
    if (
      !usingPooler &&
      poolerCfg &&
      (code === "ENOTFOUND" ||
        code === "EAI_AGAIN" ||
        code === "ENETUNREACH" ||
        code === "ETIMEDOUT" ||
        msg.includes("timeout"))
    ) {
      if (!poolSwitchPromise) {
        poolSwitchPromise = (async () => {
          logStructured("info", "PGPool", {
            event: "pooler_fallback",
            reason: code || "connection_timeout",
            host: poolerCfg.host,
            port: poolerCfg.port,
          });
          const oldPool = pool;
          const nextPool = attachPoolErrorHandler(new pg.Pool(poolerCfg));
          pool = nextPool;
          usingPooler = true;
          if (oldPool && oldPool !== nextPool) {
            void oldPool.end().catch(() => undefined);
          }
          return nextPool;
        })().finally(() => {
          poolSwitchPromise = null;
        });
      }
      const nextPool = await poolSwitchPromise;
      return await attachClientErrorHandler(await nextPool.connect());
    }
    throw err;
  }
}

export async function queryPg(
  sql: string,
  params: unknown[] = []
): Promise<{ rows: Array<Record<string, unknown>>; rowCount: number | null }> {
  if (testPoolOverride) {
    return testPoolOverride.query(sql, params);
  }
  const client = await connectPgWithFallback();
  try {
    return (await client.query(sql, params)) as {
      rows: Array<Record<string, unknown>>;
      rowCount: number | null;
    };
  } finally {
    client.release();
  }
}

export async function closeSharedPgPool(): Promise<void> {
  if (testPoolOverride?.end) {
    await testPoolOverride.end().catch(() => undefined);
  }
  if (pool) {
    const active = pool;
    pool = null;
    usingPooler = false;
    poolSwitchPromise = null;
    await active.end().catch(() => undefined);
  }
}
