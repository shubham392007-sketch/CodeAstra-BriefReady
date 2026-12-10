import "dotenv/config";
import pg from "pg";
import { createClient } from "@supabase/supabase-js";

async function main() {
  const parsed = new URL(process.env.DATABASE_URL!);
  const ref = parsed.hostname.replace(/^db\./, "").replace(/\.supabase\.co$/, "");
  const c = new pg.Client({
    host: process.env.SUPABASE_DB_POOLER_HOST || "aws-1-ap-northeast-2.pooler.supabase.com",
    port: Number(process.env.SUPABASE_DB_POOLER_PORT || 5432),
    database: "postgres",
    user: "postgres." + ref,
    password: decodeURIComponent(parsed.password),
    ssl: { rejectUnauthorized: false },
  });
  await c.connect();
  const dbSize = await c.query(
    "SELECT pg_size_pretty(pg_database_size(current_database())) AS size, pg_database_size(current_database())::bigint AS bytes"
  );
  const tables = await c.query(
    "SELECT table_name FROM information_schema.tables WHERE table_schema='public' ORDER BY table_name"
  );
  const docCols = await c.query(
    "SELECT table_name, column_name, data_type FROM information_schema.columns WHERE table_schema='public' AND table_name IN ('documents','document_drafts','document_versions','document_exports','document_assets','custom_visual_templates','visual_design_presets') ORDER BY table_name, ordinal_position"
  );
  const storSize = await c.query(
    "SELECT coalesce(sum((metadata->>'size')::bigint),0)::bigint AS bytes, count(*)::int AS objects FROM storage.objects"
  );
  const sb = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
  const { data: buckets } = await sb.storage.listBuckets();

  const dbBytes = Number(dbSize.rows[0].bytes || 0);
  const storBytes = Number(storSize.rows[0].bytes || 0);
  console.log(
    JSON.stringify(
      {
        dbSize: dbSize.rows[0].size,
        dbBytes,
        dbFreeTierPctUsed: Number(((dbBytes / (500 * 1024 * 1024)) * 100).toFixed(2)),
        storageBytes: storBytes,
        storageMb: Number((storBytes / (1024 * 1024)).toFixed(2)),
        storageFreeTierPctUsed: Number(((storBytes / (1024 * 1024 * 1024)) * 100).toFixed(2)),
        storageObjects: storSize.rows[0].objects,
        buckets: buckets?.map((b) => ({ name: b.name, public: b.public })),
        tables: tables.rows.map((r) => r.table_name),
        docTablesCols: docCols.rows,
      },
      null,
      2
    )
  );
  await c.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
