import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";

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

export function getEffectiveDbPath(): string {
  return process.env.BRIEFREADY_DB_PATH || path.join(DATA_DIR, "briefready.db");
}

let dbInstance: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;

  const dbPath = getEffectiveDbPath();

  if (dbPath !== ":memory:") {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  fs.mkdirSync(STORAGE_DIR, { recursive: true });

  const db = new DatabaseSync(dbPath);
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec("PRAGMA journal_mode = WAL;");

  runMigrations(db);
  dbInstance = db;
  return db;
}

function runMigrations(db: DatabaseSync): void {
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
        // Run statement-by-statement so already-applied ADD COLUMN statements are skipped safely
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

export function closeDb(): void {
  if (dbInstance) {
    try {
      dbInstance.exec("PRAGMA wal_checkpoint(TRUNCATE);");
    } catch {
      // Ignore checkpoint errors if database is already closing/readonly
    }
    dbInstance.close();
    dbInstance = null;
  }
}

export function closeDbForTest(): void {
  closeDb();
}
