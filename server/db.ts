import { AsyncLocalStorage } from "node:async_hooks";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { logStructured } from "./logger.js";
import {
  closeSharedPgPool,
  connectPgWithFallback,
  hasPgPoolOverrideForTest,
  queryPg,
  type PgQueryExecutor,
} from "./pgPool.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const candidateMigrations = path.resolve(__dirname, "migrations");
const MIGRATIONS_DIR = fs.existsSync(candidateMigrations)
  ? candidateMigrations
  : path.resolve(process.cwd(), "server", "migrations");
const defaultServerRoot = process.env.VERCEL
  ? path.join(os.tmpdir(), "briefready")
  : fs.existsSync(candidateMigrations)
    ? __dirname
    : path.resolve(process.cwd(), "server");

export const DATA_DIR = process.env.BRIEFREADY_DATA_DIR
  ? path.resolve(process.env.BRIEFREADY_DATA_DIR)
  : path.resolve(defaultServerRoot, "data");

export const STORAGE_DIR = process.env.BRIEFREADY_DATA_DIR
  ? path.resolve(DATA_DIR, "storage", "sources")
  : path.resolve(defaultServerRoot, "storage", "sources");

export type DbDialect = "postgres" | "sqlite";

export interface RunResult {
  changes: number;
  lastInsertRowid: number | bigint;
}

export interface AppStatement {
  get<T = Record<string, unknown>>(...params: unknown[]): Promise<T | undefined>;
  all<T = Record<string, unknown>>(...params: unknown[]): Promise<T[]>;
  run(...params: unknown[]): Promise<RunResult>;
}

export interface AppDb {
  readonly dialect: DbDialect;
  prepare(sql: string): AppStatement;
  exec(sql: string): Promise<void>;
}

export function getEffectiveDbPath(): string {
  return process.env.BRIEFREADY_DB_PATH || path.join(DATA_DIR, "briefready.db");
}

export function isProductionDeployment(
  env: NodeJS.ProcessEnv = process.env
): boolean {
  return (
    env.NODE_ENV === "production" ||
    env.RENDER === "true" ||
    env.BRIEFREADY_CLOUD_DEPLOYMENT === "true"
  );
}

/**
 * Determines whether Supabase PostgreSQL is the authoritative database.
 * - In production/Render/cloud deployments, PostgreSQL is mandatory and SQLite fallbacks fail fast.
 * - In local dev/tests, explicit SQLite (`BRIEFREADY_USE_SQLITE=true`, `BRIEFREADY_DISABLE_CLOUD_SYNC=true`,
 *   or an explicit `BRIEFREADY_DB_PATH`) uses SQLite unless `BRIEFREADY_DB_DIALECT=postgres` is set.
 */
export function isPostgresAuthoritative(
  env: NodeJS.ProcessEnv = process.env
): boolean {
  const production = isProductionDeployment(env);
  if (production) {
    if (env.BRIEFREADY_USE_SQLITE === "true") {
      throw new Error(
        "BRIEFREADY_USE_SQLITE=true is forbidden in production deployments. Configure DATABASE_URL for Supabase PostgreSQL."
      );
    }
    if (env.BRIEFREADY_DISABLE_CLOUD_SYNC === "true") {
      throw new Error(
        "BRIEFREADY_DISABLE_CLOUD_SYNC=true is forbidden in production deployments. Supabase PostgreSQL is required."
      );
    }
    if (!env.DATABASE_URL && !hasPgPoolOverrideForTest()) {
      throw new Error(
        "DATABASE_URL must be configured in production deployments."
      );
    }
    return true;
  }

  if (env.BRIEFREADY_DB_DIALECT === "postgres") {
    if (!env.DATABASE_URL && !hasPgPoolOverrideForTest()) {
      throw new Error(
        "BRIEFREADY_DB_DIALECT=postgres requires DATABASE_URL or a test pool override."
      );
    }
    return true;
  }

  if (
    env.BRIEFREADY_USE_SQLITE === "true" ||
    env.BRIEFREADY_DISABLE_CLOUD_SYNC === "true" ||
    Boolean(env.BRIEFREADY_DB_PATH)
  ) {
    return false;
  }

  return Boolean(env.DATABASE_URL) || hasPgPoolOverrideForTest();
}

/**
 * Translates SQLite-style `?` parameter placeholders to PostgreSQL `$1`, `$2`, ...
 * while ignoring `?` inside string literals, quoted identifiers, dollar-quoted blocks, or SQL comments.
 */
export function translateQuestionMarksToPg(sql: string): string {
  let out = "";
  let paramIdx = 0;
  let i = 0;
  const n = sql.length;

  while (i < n) {
    const ch = sql[i]!;
    const next = i + 1 < n ? sql[i + 1] : "";

    // Single-line comment --
    if (ch === "-" && next === "-") {
      const end = sql.indexOf("\n", i + 2);
      if (end === -1) {
        out += sql.slice(i);
        break;
      }
      out += sql.slice(i, end + 1);
      i = end + 1;
      continue;
    }

    // Block comment /* ... */
    if (ch === "/" && next === "*") {
      const end = sql.indexOf("*/", i + 2);
      if (end === -1) {
        out += sql.slice(i);
        break;
      }
      out += sql.slice(i, end + 2);
      i = end + 2;
      continue;
    }

    // Single-quoted literal '...'
    if (ch === "'") {
      out += ch;
      i += 1;
      while (i < n) {
        const c = sql[i]!;
        out += c;
        if (c === "'") {
          if (i + 1 < n && sql[i + 1] === "'") {
            out += "'";
            i += 2;
            continue;
          }
          i += 1;
          break;
        }
        i += 1;
      }
      continue;
    }

    // Double-quoted identifier "..."
    if (ch === '"') {
      out += ch;
      i += 1;
      while (i < n) {
        const c = sql[i]!;
        out += c;
        if (c === '"') {
          if (i + 1 < n && sql[i + 1] === '"') {
            out += '"';
            i += 2;
            continue;
          }
          i += 1;
          break;
        }
        i += 1;
      }
      continue;
    }

    // Dollar-quoted literal $tag$...$tag$
    if (ch === "$") {
      const dollarMatch = /^\$([A-Za-z0-9_]*)\$/.exec(sql.slice(i));
      if (dollarMatch) {
        const tag = dollarMatch[0];
        const end = sql.indexOf(tag, i + tag.length);
        if (end === -1) {
          out += sql.slice(i);
          break;
        }
        out += sql.slice(i, end + tag.length);
        i = end + tag.length;
        continue;
      }
    }

    if (ch === "?") {
      paramIdx += 1;
      out += `$${paramIdx}`;
      i += 1;
      continue;
    }

    out += ch;
    i += 1;
  }

  return out;
}

type TxContext =
  | { dialect: "postgres"; executor: PgQueryExecutor; depth: number }
  | { dialect: "sqlite"; sqliteDb: DatabaseSync; depth: number };

const txStorage = new AsyncLocalStorage<TxContext>();

let _sqliteInstance: DatabaseSync | null = null;
let _sqliteAppDb: AppDb | null = null;
let _pgAppDb: AppDb | null = null;
let sqliteTxChain: Promise<void> = Promise.resolve();

function runSqliteMigrations(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL
    );
  `);

  const files = fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort();

  const appliedStmt = db.prepare(
    "SELECT id FROM schema_migrations WHERE id = ?"
  );
  const insertStmt = db.prepare(
    "INSERT INTO schema_migrations (id, applied_at) VALUES (?, ?)"
  );

  for (const file of files) {
    const existing = appliedStmt.get(file) as { id: string } | undefined;
    if (!existing) {
      const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), "utf8");
      try {
        db.exec(sql);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (!/duplicate column name/i.test(msg)) {
          throw err;
        }
        const stmts = sql
          .split(/;\s*(?:\r?\n|$)/)
          .map((s) => s.trim())
          .filter(Boolean);
        for (const stmt of stmts) {
          try {
            db.exec(`${stmt};`);
          } catch (stmtErr) {
            const stmtMsg =
              stmtErr instanceof Error ? stmtErr.message : String(stmtErr);
            if (!/duplicate column name/i.test(stmtMsg)) {
              throw stmtErr;
            }
          }
        }
      }
      insertStmt.run(file, new Date().toISOString());
    }
  }
}

function getOrCreateSqliteInstance(): DatabaseSync {
  if (_sqliteInstance) {
    return _sqliteInstance;
  }
  const dbPath = getEffectiveDbPath();
  if (dbPath !== ":memory:") {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  fs.mkdirSync(STORAGE_DIR, { recursive: true });

  const db = new DatabaseSync(dbPath);
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA busy_timeout = 5000;");
  runSqliteMigrations(db);
  _sqliteInstance = db;
  return db;
}

function createSqliteAppDb(db: DatabaseSync): AppDb {
  return {
    dialect: "sqlite",
    prepare(sql: string): AppStatement {
      const stmt = db.prepare(sql);
      return {
        async get<T = Record<string, unknown>>(
          ...params: unknown[]
        ): Promise<T | undefined> {
          return stmt.get(
            ...(params as Array<null | number | bigint | string | Uint8Array>)
          ) as T | undefined;
        },
        async all<T = Record<string, unknown>>(
          ...params: unknown[]
        ): Promise<T[]> {
          return stmt.all(
            ...(params as Array<null | number | bigint | string | Uint8Array>)
          ) as T[];
        },
        async run(...params: unknown[]): Promise<RunResult> {
          const res = stmt.run(
            ...(params as Array<null | number | bigint | string | Uint8Array>)
          );
          return {
            changes: Number(res.changes ?? 0),
            lastInsertRowid: res.lastInsertRowid ?? 0,
          };
        },
      };
    },
    async exec(sql: string): Promise<void> {
      db.exec(sql);
    },
  };
}

function createPgAppDb(boundExecutor?: PgQueryExecutor): AppDb {
  const execQuery = async (sql: string, params: unknown[] = []) => {
    const pgSql = translateQuestionMarksToPg(sql);
    const activeCtx = txStorage.getStore();
    if (boundExecutor) {
      return boundExecutor.query(pgSql, params);
    }
    if (activeCtx && activeCtx.dialect === "postgres") {
      return activeCtx.executor.query(pgSql, params);
    }
    return queryPg(pgSql, params);
  };

  return {
    dialect: "postgres",
    prepare(sql: string): AppStatement {
      return {
        async get<T = Record<string, unknown>>(
          ...params: unknown[]
        ): Promise<T | undefined> {
          const res = await execQuery(sql, params);
          return (res.rows[0] as T | undefined) ?? undefined;
        },
        async all<T = Record<string, unknown>>(
          ...params: unknown[]
        ): Promise<T[]> {
          const res = await execQuery(sql, params);
          return res.rows as T[];
        },
        async run(...params: unknown[]): Promise<RunResult> {
          const res = await execQuery(sql, params);
          return {
            changes: Number(res.rowCount ?? 0),
            lastInsertRowid: 0,
          };
        },
      };
    },
    async exec(sql: string): Promise<void> {
      const trimmed = sql.trim().replace(/;+$/, "").toUpperCase();
      if (
        trimmed === "BEGIN" ||
        trimmed === "BEGIN IMMEDIATE" ||
        trimmed === "COMMIT" ||
        trimmed === "ROLLBACK"
      ) {
        const activeCtx = txStorage.getStore();
        if (!boundExecutor && !(activeCtx && activeCtx.dialect === "postgres")) {
          throw new Error(
            `Manual SQL transaction statement "${trimmed}" requires withTransaction() in PostgreSQL mode.`
          );
        }
      }
      await execQuery(sql, []);
    },
  };
}

export function getDb(): AppDb {
  if (isPostgresAuthoritative()) {
    const activeCtx = txStorage.getStore();
    if (activeCtx && activeCtx.dialect === "postgres") {
      return createPgAppDb(activeCtx.executor);
    }
    if (!_pgAppDb) {
      _pgAppDb = createPgAppDb();
    }
    return _pgAppDb;
  }

  const sqlite = getOrCreateSqliteInstance();
  if (!_sqliteAppDb) {
    _sqliteAppDb = createSqliteAppDb(sqlite);
  }
  return _sqliteAppDb;
}

/**
 * Executes `fn` inside a genuine database transaction.
 * - PostgreSQL: checks out one dedicated connection from the pool (`BEGIN` / `COMMIT` / `ROLLBACK`),
 *   supporting nested calls via `SAVEPOINT`.
 * - SQLite: serializes transaction entry via async queue (`BEGIN IMMEDIATE` / `COMMIT` / `ROLLBACK`)
 *   and supports nested calls via `SAVEPOINT`.
 */
export async function withTransaction<T>(
  fn: (tx: AppDb) => Promise<T>
): Promise<T> {
  if (isPostgresAuthoritative()) {
    const existing = txStorage.getStore();
    if (existing && existing.dialect === "postgres") {
      const spName = `briefready_sp_${existing.depth + 1}`;
      await existing.executor.query(`SAVEPOINT ${spName}`);
      const txDb = createPgAppDb(existing.executor);
      try {
        const result = await txStorage.run(
          {
            dialect: "postgres",
            executor: existing.executor,
            depth: existing.depth + 1,
          },
          () => fn(txDb)
        );
        await existing.executor.query(`RELEASE SAVEPOINT ${spName}`);
        return result;
      } catch (err) {
        await existing.executor.query(`ROLLBACK TO SAVEPOINT ${spName}`);
        throw err;
      }
    }

    const client = await connectPgWithFallback();
    const txDb = createPgAppDb(client);
    try {
      await client.query("BEGIN");
      const result = await txStorage.run(
        { dialect: "postgres", executor: client, depth: 1 },
        () => fn(txDb)
      );
      await client.query("COMMIT");
      return result;
    } catch (err) {
      try {
        await client.query("ROLLBACK");
      } catch (rbErr) {
        logStructured("error", "PGTransaction", {
          event: "rollback_failed",
          error: rbErr instanceof Error ? rbErr.message : String(rbErr),
        });
      }
      throw err;
    } finally {
      client.release();
    }
  }

  const existing = txStorage.getStore();
  if (existing && existing.dialect === "sqlite") {
    const spName = `briefready_sp_${existing.depth + 1}`;
    existing.sqliteDb.exec(`SAVEPOINT ${spName};`);
    const txDb = createSqliteAppDb(existing.sqliteDb);
    try {
      const result = await txStorage.run(
        {
          dialect: "sqlite",
          sqliteDb: existing.sqliteDb,
          depth: existing.depth + 1,
        },
        () => fn(txDb)
      );
      existing.sqliteDb.exec(`RELEASE SAVEPOINT ${spName};`);
      return result;
    } catch (err) {
      existing.sqliteDb.exec(`ROLLBACK TO SAVEPOINT ${spName};`);
      existing.sqliteDb.exec(`RELEASE SAVEPOINT ${spName};`);
      throw err;
    }
  }

  let releaseLock!: () => void;
  const previousLock = sqliteTxChain;
  sqliteTxChain = new Promise<void>((resolve) => {
    releaseLock = resolve;
  });

  await previousLock;
  const sqlite = getOrCreateSqliteInstance();
  const txDb = createSqliteAppDb(sqlite);
  try {
    sqlite.exec("BEGIN IMMEDIATE;");
    const result = await txStorage.run(
      { dialect: "sqlite", sqliteDb: sqlite, depth: 1 },
      () => fn(txDb)
    );
    sqlite.exec("COMMIT;");
    return result;
  } catch (err) {
    try {
      sqlite.exec("ROLLBACK;");
    } catch {
      // Ignore rollback errors if connection already reset
    }
    throw err;
  } finally {
    releaseLock();
  }
}

export async function checkDatabaseHealth(): Promise<{
  ok: boolean;
  dialect: DbDialect;
  latencyMs: number;
  error?: string;
}> {
  const start = Date.now();
  const dialect: DbDialect = isPostgresAuthoritative() ? "postgres" : "sqlite";
  try {
    const db = getDb();
    await db.prepare("SELECT 1 AS ok").get();
    return {
      ok: true,
      dialect,
      latencyMs: Date.now() - start,
    };
  } catch (err) {
    return {
      ok: false,
      dialect,
      latencyMs: Date.now() - start,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

/**
 * Verifies database readiness at server startup.
 * In PostgreSQL authoritative mode, only verifies connectivity (`SELECT 1`); never runs DDL migrations.
 */
export async function initializeDatabase(): Promise<DbDialect> {
  const authoritativePg = isPostgresAuthoritative();
  const health = await checkDatabaseHealth();
  if (!health.ok) {
    throw new Error(
      `Database readiness check failed (${health.dialect}): ${health.error || "unknown error"}`
    );
  }
  logStructured("info", "DatabaseInit", {
    event: "ready",
    dialect: health.dialect,
    authoritativePostgres: authoritativePg,
    latencyMs: health.latencyMs,
  });
  return health.dialect;
}

export function getRawSqliteDbForTest(): DatabaseSync {
  if (isPostgresAuthoritative()) {
    throw new Error(
      "getRawSqliteDbForTest() cannot be used when PostgreSQL is authoritative."
    );
  }
  return getOrCreateSqliteInstance();
}

function closeSqliteSync(): void {
  const dbInstance = _sqliteInstance;
  _sqliteInstance = null;
  _sqliteAppDb = null;
  _pgAppDb = null;
  if (dbInstance) {
    try {
      dbInstance.exec("PRAGMA wal_checkpoint(TRUNCATE);");
    } catch {
      // Ignore checkpoint errors if database was in-memory or already closing
    }
    dbInstance.close();
  }
}

export async function closeDb(): Promise<void> {
  closeSqliteSync();
  await closeSharedPgPool();
}

export function closeDbForTest(): void {
  closeSqliteSync();
  void closeSharedPgPool().catch(() => undefined);
}
