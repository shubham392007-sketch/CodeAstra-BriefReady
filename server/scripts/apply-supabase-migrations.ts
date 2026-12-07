import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SUPABASE_MIGRATIONS_DIR = path.resolve(
  __dirname,
  "..",
  "..",
  "supabase",
  "migrations"
);

const DEFAULT_FALLBACK_POOLER_HOST = "aws-1-ap-northeast-2.pooler.supabase.com";
const MIN_FORWARD_VERSION = "202612070001";

async function connectSupabasePostgres(): Promise<{
  client: pg.Client;
  via: string;
}> {
  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) {
    throw new Error("DATABASE_URL is not configured in environment.");
  }

  const parsed = new URL(dbUrl);
  const password = decodeURIComponent(parsed.password);
  const database = parsed.pathname.replace(/^\//, "") || "postgres";
  const ref = parsed.hostname
    .replace(/^db\./, "")
    .replace(/\.supabase\.co$/, "");

  const directClient = new pg.Client({
    connectionString: dbUrl,
    ssl: { rejectUnauthorized: false },
    connectionTimeoutMillis: 5000,
  });

  try {
    await directClient.connect();
    return { client: directClient, via: `${parsed.hostname}:${parsed.port || 5432}` };
  } catch (err) {
    const code = (err as { code?: string }).code;
    if (
      code !== "ENOTFOUND" &&
      code !== "ENETUNREACH" &&
      code !== "ECONNREFUSED"
    ) {
      throw err;
    }
  }

  const poolerHost =
    process.env.SUPABASE_DB_POOLER_HOST || DEFAULT_FALLBACK_POOLER_HOST;
  const poolerPort = Number(process.env.SUPABASE_DB_POOLER_PORT || 5432);
  const poolerClient = new pg.Client({
    host: poolerHost,
    port: poolerPort,
    database,
    user: `postgres.${ref}`,
    password,
    ssl: { rejectUnauthorized: false },
    connectionTimeoutMillis: 8000,
  });
  await poolerClient.connect();
  return { client: poolerClient, via: `${poolerHost}:${poolerPort} (pooler)` };
}

async function main() {
  const { client, via } = await connectSupabasePostgres();
  console.log(`Connected to Supabase Postgres via ${via}`);

  try {
    await client.query(`CREATE SCHEMA IF NOT EXISTS supabase_migrations;`);
    await client.query(`
      CREATE TABLE IF NOT EXISTS supabase_migrations.schema_migrations (
        version TEXT PRIMARY KEY,
        name TEXT,
        statements TEXT[],
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
    await client.query(`
      ALTER TABLE supabase_migrations.schema_migrations
      ADD COLUMN IF NOT EXISTS applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
    `);

    const appliedRes = await client.query<{ version: string }>(
      `SELECT version FROM supabase_migrations.schema_migrations`
    );
    const applied = new Set(appliedRes.rows.map((r) => r.version));

    const files = fs
      .readdirSync(SUPABASE_MIGRATIONS_DIR)
      .filter((f) => f.endsWith(".sql"))
      .sort();

    for (const file of files) {
      const match = /^(\d+)_(.+)\.sql$/.exec(file);
      if (!match) continue;
      const [, version, name] = match;

      if (version < MIN_FORWARD_VERSION) {
        console.log(
          `[skip historical] ${file} (superseded by live schema + forward migrations)`
        );
        continue;
      }

      if (applied.has(version)) {
        console.log(`[already applied] ${file}`);
        continue;
      }

      const sql = fs.readFileSync(
        path.join(SUPABASE_MIGRATIONS_DIR, file),
        "utf8"
      );

      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query(
          `INSERT INTO supabase_migrations.schema_migrations (version, name, statements)
           VALUES ($1, $2, $3)`,
          [version, name, [sql]]
        );
        await client.query("COMMIT");
        console.log(`[applied] ${file}`);
      } catch (err) {
        await client.query("ROLLBACK");
        console.error(`[failed] ${file}:`, err instanceof Error ? err.message : err);
        throw err;
      }
    }

    await client.query(`NOTIFY pgrst, 'reload schema';`);
    console.log("Notified PostgREST schema reload.");
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error("Migration runner failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
