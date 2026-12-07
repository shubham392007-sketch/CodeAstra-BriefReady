import "dotenv/config";
import pg from "pg";
import { getDb } from "./db.js";

let pool: pg.Pool | null = null;
let schemaReadyPromise: Promise<void> | null = null;
const hydratedUsers = new Map<string, number>();
const inflightHydrations = new Map<string, Promise<void>>();
const inflightProjectSyncs = new Map<string, Promise<void>>();

const HYDRATE_TTL_MS = 60_000;

export function hasLocalProjectsForUser(userId: string): boolean {
  const db = getDb();
  const row = db
    .prepare("SELECT 1 as ok FROM projects WHERE owner_id = ? LIMIT 1")
    .get(userId) as { ok: number } | undefined;
  return Boolean(row);
}

export function isCloudSyncEnabled(): boolean {
  if (!process.env.DATABASE_URL) return false;
  if (process.env.BRIEFREADY_DISABLE_CLOUD_SYNC === "true") return false;
  // Isolated unit tests use temporary SQLite paths and should not touch production Postgres
  if (process.env.BRIEFREADY_DB_PATH) return false;
  return true;
}

function buildPoolerConfig(): pg.PoolConfig | null {
  const rawUrl = process.env.DATABASE_URL;
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl);
    if (!parsed.hostname.startsWith("db.") || !parsed.hostname.endsWith(".supabase.co")) {
      return null;
    }
    const ref = parsed.hostname.replace(/^db\./, "").replace(/\.supabase\.co$/, "");
    return {
      host:
        process.env.SUPABASE_DB_POOLER_HOST ||
        "aws-1-ap-northeast-2.pooler.supabase.com",
      port: Number(process.env.SUPABASE_DB_POOLER_PORT || 5432),
      database: parsed.pathname.replace(/^\//, "") || "postgres",
      user: `postgres.${ref}`,
      password: decodeURIComponent(parsed.password),
      ssl: { rejectUnauthorized: false },
      max: 5,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 8_000,
    };
  } catch {
    return null;
  }
}

async function connectWithFallback(): Promise<pg.PoolClient> {
  try {
    return await getPool().connect();
  } catch (err) {
    const code = (err as { code?: string })?.code;
    const poolerCfg = buildPoolerConfig();
    if (
      poolerCfg &&
      (code === "ENOTFOUND" ||
        code === "EAI_AGAIN" ||
        code === "ENETUNREACH" ||
        code === "ETIMEDOUT")
    ) {
      await pool?.end().catch(() => undefined);
      pool = new pg.Pool(poolerCfg);
      return await pool.connect();
    }
    throw err;
  }
}

function getPool(): pg.Pool {
  if (!pool) {
    pool = new pg.Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: { rejectUnauthorized: false },
      max: 5,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
    });
  }
  return pool;
}

export async function ensureCloudSchema(): Promise<void> {
  if (!isCloudSyncEnabled()) return;
  if (!schemaReadyPromise) {
    schemaReadyPromise = (async () => {
      const client = await connectWithFallback();
      try {
        await client.query(`
          CREATE TABLE IF NOT EXISTS projects (
            id TEXT PRIMARY KEY,
            owner_id TEXT NOT NULL,
            name TEXT NOT NULL,
            client_name TEXT,
            category TEXT,
            description TEXT,
            status_label TEXT NOT NULL DEFAULT 'Needs Input',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
          );
          CREATE INDEX IF NOT EXISTS idx_pg_projects_owner ON projects(owner_id);

          CREATE TABLE IF NOT EXISTS project_processing_config (
            id TEXT PRIMARY KEY,
            project_id TEXT NOT NULL UNIQUE REFERENCES projects(id) ON DELETE CASCADE,
            processing_mode TEXT NOT NULL,
            provider TEXT NOT NULL,
            model_identifier TEXT NOT NULL,
            ollama_base_url TEXT,
            encrypted_api_key TEXT,
            key_iv TEXT,
            key_auth_tag TEXT,
            has_api_key INTEGER NOT NULL DEFAULT 0,
            configuration_status TEXT NOT NULL DEFAULT 'Not Configured',
            last_error TEXT,
            last_tested_at TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
          );

          CREATE TABLE IF NOT EXISTS source_documents (
            id TEXT PRIMARY KEY,
            project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            owner_id TEXT NOT NULL,
            source_label TEXT NOT NULL,
            original_filename TEXT,
            sender_name TEXT,
            source_type TEXT NOT NULL,
            mime_type TEXT NOT NULL,
            storage_path TEXT,
            storage_bucket TEXT,
            storage_object_path TEXT,
            raw_text TEXT,
            file_size INTEGER NOT NULL DEFAULT 0,
            processing_status TEXT NOT NULL DEFAULT 'Pending',
            extraction_status TEXT NOT NULL DEFAULT 'Not Started',
            error_status TEXT,
            warnings_json TEXT,
            processing_mode_used TEXT NOT NULL,
            uploaded_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
          );
          CREATE INDEX IF NOT EXISTS idx_pg_sources_project ON source_documents(project_id);

          CREATE TABLE IF NOT EXISTS source_extractions (
            id TEXT PRIMARY KEY,
            source_id TEXT NOT NULL REFERENCES source_documents(id) ON DELETE CASCADE,
            project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            extracted_text TEXT,
            extraction_method TEXT,
            status TEXT NOT NULL DEFAULT 'Pending',
            error_message TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
          );

          CREATE TABLE IF NOT EXISTS content_blocks (
            id TEXT PRIMARY KEY,
            source_id TEXT NOT NULL REFERENCES source_documents(id) ON DELETE CASCADE,
            project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            content TEXT NOT NULL,
            content_type TEXT NOT NULL,
            page_number INTEGER,
            paragraph_number INTEGER,
            line_start INTEGER,
            line_end INTEGER,
            bounding_box TEXT,
            extraction_method TEXT NOT NULL,
            extraction_confidence DOUBLE PRECISION,
            sequence_number INTEGER NOT NULL,
            created_at TEXT NOT NULL
          );

          CREATE TABLE IF NOT EXISTS evidence_units (
            id TEXT PRIMARY KEY,
            project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            source_id TEXT NOT NULL REFERENCES source_documents(id) ON DELETE CASCADE,
            block_id TEXT NOT NULL REFERENCES content_blocks(id) ON DELETE CASCADE,
            exact_quote TEXT NOT NULL,
            normalized_text TEXT NOT NULL,
            location_metadata TEXT NOT NULL,
            evidence_type TEXT NOT NULL,
            extraction_metadata TEXT NOT NULL,
            created_at TEXT NOT NULL
          );

          CREATE TABLE IF NOT EXISTS evidence_chunks (
            id TEXT PRIMARY KEY,
            project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            source_id TEXT NOT NULL REFERENCES source_documents(id) ON DELETE CASCADE,
            chunk_text TEXT NOT NULL,
            evidence_ids TEXT NOT NULL,
            location_metadata TEXT NOT NULL,
            chunk_index INTEGER NOT NULL,
            embedding_model TEXT NOT NULL,
            vector_collection TEXT NOT NULL,
            created_at TEXT NOT NULL
          );

          CREATE TABLE IF NOT EXISTS analyses (
            id TEXT PRIMARY KEY,
            project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            version_number INTEGER NOT NULL DEFAULT 1,
            provider TEXT NOT NULL,
            model_identifier TEXT NOT NULL,
            summary TEXT NOT NULL,
            vague_terms_json TEXT NOT NULL DEFAULT '[]',
            missing_info_json TEXT NOT NULL DEFAULT '[]',
            conflicts_json TEXT NOT NULL DEFAULT '[]',
            open_decisions_json TEXT NOT NULL DEFAULT '[]',
            warnings_json TEXT NOT NULL DEFAULT '[]',
            diff_json TEXT,
            created_at TEXT NOT NULL
          );

          CREATE TABLE IF NOT EXISTS requirements (
            id TEXT PRIMARY KEY,
            analysis_id TEXT NOT NULL REFERENCES analyses(id) ON DELETE CASCADE,
            project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            req_code TEXT NOT NULL,
            title TEXT NOT NULL,
            description TEXT NOT NULL,
            category TEXT NOT NULL,
            status TEXT NOT NULL,
            priority TEXT NOT NULL,
            evidence_json TEXT NOT NULL DEFAULT '[]',
            ambiguity_json TEXT,
            conflicts_json TEXT NOT NULL DEFAULT '[]',
            clarification_needed INTEGER NOT NULL DEFAULT 0,
            clarification_question TEXT,
            validation_warnings_json TEXT NOT NULL DEFAULT '[]',
            user_approved INTEGER NOT NULL DEFAULT 0,
            manually_edited INTEGER NOT NULL DEFAULT 0,
            reviewed INTEGER NOT NULL DEFAULT 0,
            rejected INTEGER NOT NULL DEFAULT 0,
            original_llm_json TEXT,
            freelancer_note TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
          );

          CREATE TABLE IF NOT EXISTS requirement_revisions (
            id TEXT PRIMARY KEY,
            requirement_id TEXT NOT NULL REFERENCES requirements(id) ON DELETE CASCADE,
            project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            changed_fields_json TEXT NOT NULL,
            previous_values_json TEXT NOT NULL,
            new_values_json TEXT NOT NULL,
            changed_by TEXT NOT NULL,
            created_at TEXT NOT NULL
          );

          CREATE TABLE IF NOT EXISTS clarifications (
            id TEXT PRIMARY KEY,
            analysis_id TEXT NOT NULL REFERENCES analyses(id) ON DELETE CASCADE,
            project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            requirement_id TEXT NOT NULL REFERENCES requirements(id) ON DELETE CASCADE,
            req_code TEXT NOT NULL,
            title TEXT NOT NULL,
            req_status TEXT NOT NULL,
            priority TEXT NOT NULL,
            question TEXT NOT NULL,
            user_edited_question TEXT,
            reason_for_asking TEXT,
            rationale TEXT,
            source_quote TEXT,
            status TEXT NOT NULL DEFAULT 'open',
            workflow_status TEXT NOT NULL DEFAULT 'open',
            freelancer_review_status TEXT NOT NULL DEFAULT 'not_reviewed',
            sent_question_snapshot TEXT,
            client_reply TEXT,
            response_recorded_at TEXT,
            response_recorded_by TEXT,
            resolved_at TEXT,
            resolved_by TEXT,
            updated_by TEXT,
            proposed_update_json TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
          );

          CREATE TABLE IF NOT EXISTS clarification_revisions (
            id TEXT PRIMARY KEY,
            clarification_id TEXT NOT NULL REFERENCES clarifications(id) ON DELETE CASCADE,
            project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            action TEXT NOT NULL,
            changed_fields_json TEXT NOT NULL,
            previous_values_json TEXT NOT NULL,
            new_values_json TEXT NOT NULL,
            changed_by TEXT NOT NULL,
            created_at TEXT NOT NULL
          );

          CREATE TABLE IF NOT EXISTS brief_drafts (
            id TEXT PRIMARY KEY,
            analysis_id TEXT NOT NULL REFERENCES analyses(id) ON DELETE CASCADE,
            project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            executive_summary TEXT NOT NULL,
            sections_json TEXT NOT NULL,
            current_version_number INTEGER NOT NULL DEFAULT 1,
            last_autosaved_at TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
          );

          CREATE TABLE IF NOT EXISTS brief_versions (
            id TEXT PRIMARY KEY,
            brief_id TEXT NOT NULL REFERENCES brief_drafts(id) ON DELETE CASCADE,
            project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            version_number INTEGER NOT NULL,
            executive_summary TEXT NOT NULL,
            sections_json TEXT NOT NULL,
            checklist_json TEXT NOT NULL,
            created_by TEXT NOT NULL,
            change_summary TEXT NOT NULL,
            created_at TEXT NOT NULL
          );

          CREATE TABLE IF NOT EXISTS brief_checklist_items (
            id TEXT PRIMARY KEY,
            brief_id TEXT NOT NULL REFERENCES brief_drafts(id) ON DELETE CASCADE,
            project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            description TEXT NOT NULL,
            category TEXT NOT NULL,
            priority TEXT NOT NULL,
            related_requirement_id TEXT,
            related_req_code TEXT,
            evidence_refs_json TEXT NOT NULL,
            completed INTEGER NOT NULL DEFAULT 0,
            is_custom INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
          );

          CREATE TABLE IF NOT EXISTS brief_exports (
            id TEXT PRIMARY KEY,
            brief_id TEXT NOT NULL REFERENCES brief_drafts(id) ON DELETE CASCADE,
            project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            version_number INTEGER NOT NULL,
            format TEXT NOT NULL,
            filename TEXT NOT NULL,
            file_path TEXT NOT NULL,
            storage_bucket TEXT,
            storage_object_path TEXT,
            byte_size INTEGER NOT NULL,
            created_at TEXT NOT NULL
          );
        `);
      } finally {
        client.release();
      }
    })().catch((err) => {
      schemaReadyPromise = null;
      throw err;
    });
  }
  return schemaReadyPromise;
}

async function upsertPgRows(
  client: pg.PoolClient,
  table: string,
  columns: string[],
  rows: Array<Record<string, unknown>>
): Promise<void> {
  if (rows.length === 0) return;
  const updateCols = columns.filter((c) => c !== "id");
  const updateSet = updateCols.map((c) => `${c} = EXCLUDED.${c}`).join(", ");

  for (const row of rows) {
    const placeholders = columns.map((_, idx) => `$${idx + 1}`).join(", ");
    const values = columns.map((c) =>
      row[c] === undefined ? null : row[c]
    );
    await client.query(
      `INSERT INTO ${table} (${columns.join(", ")})
       VALUES (${placeholders})
       ON CONFLICT (id) DO UPDATE SET ${updateSet}`,
      values
    );
  }
}

function upsertSqliteRows(
  table: string,
  columns: string[],
  rows: Array<Record<string, unknown>>
): void {
  if (rows.length === 0) return;
  const db = getDb();
  const placeholders = columns.map(() => "?").join(", ");
  const stmt = db.prepare(
    `INSERT OR REPLACE INTO ${table} (${columns.join(", ")}) VALUES (${placeholders})`
  );
  for (const row of rows) {
    stmt.run(
      ...columns.map((c) => {
        const v = row[c];
        return v === undefined ? null : (v as string | number | null);
      })
    );
  }
}

const TABLE_SPECS: Array<{ table: string; columns: string[] }> = [
  {
    table: "projects",
    columns: [
      "id",
      "owner_id",
      "name",
      "client_name",
      "category",
      "description",
      "status_label",
      "created_at",
      "updated_at",
    ],
  },
  {
    table: "project_processing_config",
    columns: [
      "id",
      "project_id",
      "processing_mode",
      "provider",
      "model_identifier",
      "ollama_base_url",
      "encrypted_api_key",
      "key_iv",
      "key_auth_tag",
      "has_api_key",
      "configuration_status",
      "last_error",
      "last_tested_at",
      "created_at",
      "updated_at",
    ],
  },
  {
    table: "source_documents",
    columns: [
      "id",
      "project_id",
      "owner_id",
      "source_label",
      "original_filename",
      "sender_name",
      "source_type",
      "mime_type",
      "storage_path",
      "storage_bucket",
      "storage_object_path",
      "raw_text",
      "file_size",
      "processing_status",
      "extraction_status",
      "error_status",
      "warnings_json",
      "processing_mode_used",
      "uploaded_at",
      "updated_at",
    ],
  },
  {
    table: "source_extractions",
    columns: [
      "id",
      "source_id",
      "project_id",
      "extracted_text",
      "extraction_method",
      "status",
      "error_message",
      "created_at",
      "updated_at",
    ],
  },
  {
    table: "content_blocks",
    columns: [
      "id",
      "source_id",
      "project_id",
      "content",
      "content_type",
      "page_number",
      "paragraph_number",
      "line_start",
      "line_end",
      "bounding_box",
      "extraction_method",
      "extraction_confidence",
      "sequence_number",
      "created_at",
    ],
  },
  {
    table: "evidence_units",
    columns: [
      "id",
      "project_id",
      "source_id",
      "block_id",
      "exact_quote",
      "normalized_text",
      "location_metadata",
      "evidence_type",
      "extraction_metadata",
      "created_at",
    ],
  },
  {
    table: "evidence_chunks",
    columns: [
      "id",
      "project_id",
      "source_id",
      "chunk_text",
      "evidence_ids",
      "location_metadata",
      "chunk_index",
      "embedding_model",
      "vector_collection",
      "created_at",
    ],
  },
  {
    table: "analyses",
    columns: [
      "id",
      "project_id",
      "version_number",
      "provider",
      "model_identifier",
      "summary",
      "vague_terms_json",
      "missing_info_json",
      "conflicts_json",
      "open_decisions_json",
      "warnings_json",
      "diff_json",
      "created_at",
    ],
  },
  {
    table: "requirements",
    columns: [
      "id",
      "analysis_id",
      "project_id",
      "req_code",
      "title",
      "description",
      "category",
      "status",
      "priority",
      "evidence_json",
      "ambiguity_json",
      "conflicts_json",
      "clarification_needed",
      "clarification_question",
      "validation_warnings_json",
      "user_approved",
      "manually_edited",
      "reviewed",
      "rejected",
      "original_llm_json",
      "freelancer_note",
      "created_at",
      "updated_at",
    ],
  },
  {
    table: "requirement_revisions",
    columns: [
      "id",
      "requirement_id",
      "project_id",
      "changed_fields_json",
      "previous_values_json",
      "new_values_json",
      "changed_by",
      "created_at",
    ],
  },
  {
    table: "clarifications",
    columns: [
      "id",
      "analysis_id",
      "project_id",
      "requirement_id",
      "req_code",
      "title",
      "req_status",
      "priority",
      "question",
      "user_edited_question",
      "reason_for_asking",
      "rationale",
      "source_quote",
      "status",
      "workflow_status",
      "freelancer_review_status",
      "sent_question_snapshot",
      "client_reply",
      "response_recorded_at",
      "response_recorded_by",
      "resolved_at",
      "resolved_by",
      "updated_by",
      "proposed_update_json",
      "created_at",
      "updated_at",
    ],
  },
  {
    table: "clarification_revisions",
    columns: [
      "id",
      "clarification_id",
      "project_id",
      "action",
      "changed_fields_json",
      "previous_values_json",
      "new_values_json",
      "changed_by",
      "created_at",
    ],
  },
  {
    table: "brief_drafts",
    columns: [
      "id",
      "analysis_id",
      "project_id",
      "executive_summary",
      "sections_json",
      "current_version_number",
      "last_autosaved_at",
      "created_at",
      "updated_at",
    ],
  },
  {
    table: "brief_versions",
    columns: [
      "id",
      "brief_id",
      "project_id",
      "version_number",
      "executive_summary",
      "sections_json",
      "checklist_json",
      "created_by",
      "change_summary",
      "created_at",
    ],
  },
  {
    table: "brief_checklist_items",
    columns: [
      "id",
      "brief_id",
      "project_id",
      "description",
      "category",
      "priority",
      "related_requirement_id",
      "related_req_code",
      "evidence_refs_json",
      "completed",
      "is_custom",
      "created_at",
      "updated_at",
    ],
  },
  {
    table: "brief_exports",
    columns: [
      "id",
      "brief_id",
      "project_id",
      "version_number",
      "format",
      "filename",
      "file_path",
      "storage_bucket",
      "storage_object_path",
      "byte_size",
      "created_at",
    ],
  },
];

export async function syncProjectToCloud(projectId: string): Promise<void> {
  if (!isCloudSyncEnabled()) return;
  const existing = inflightProjectSyncs.get(projectId);
  if (existing) return existing;

  const task = (async () => {
    try {
      await ensureCloudSchema();
      const db = getDb();
      const project = db
        .prepare("SELECT * FROM projects WHERE id = ?")
        .get(projectId) as Record<string, unknown> | undefined;
      if (!project || !project.owner_id) return;

      const client = await getPool().connect();
      try {
        await client.query("BEGIN");

        for (const spec of TABLE_SPECS) {
          const whereCol = spec.table === "projects" ? "id" : "project_id";
          const rows = db
            .prepare(`SELECT * FROM ${spec.table} WHERE ${whereCol} = ?`)
            .all(projectId) as Array<Record<string, unknown>>;

          if (spec.table !== "projects") {
            const ids = rows.map((r) => String(r.id));
            if (ids.length === 0) {
              await client.query(
                `DELETE FROM ${spec.table} WHERE project_id = $1`,
                [projectId]
              );
            } else {
              await client.query(
                `DELETE FROM ${spec.table} WHERE project_id = $1 AND NOT (id = ANY($2::text[]))`,
                [projectId, ids]
              );
            }
          }

          await upsertPgRows(client, spec.table, spec.columns, rows);
        }

        await client.query("COMMIT");
      } catch (err) {
        await client.query("ROLLBACK").catch(() => undefined);
        throw err;
      } finally {
        client.release();
      }
    } catch (err) {
      console.warn(
        "[BriefReady:CloudSync] syncProjectToCloud failed:",
        err instanceof Error ? err.message : err
      );
    } finally {
      inflightProjectSyncs.delete(projectId);
    }
  })();

  inflightProjectSyncs.set(projectId, task);
  return task;
}

export function triggerProjectCloudSync(projectId: string): void {
  if (!isCloudSyncEnabled()) return;
  void syncProjectToCloud(projectId);
}

export async function deleteProjectFromCloud(projectId: string): Promise<void> {
  if (!isCloudSyncEnabled()) return;
  try {
    await ensureCloudSchema();
    await getPool().query("DELETE FROM projects WHERE id = $1", [projectId]);
  } catch (err) {
    console.warn(
      "[BriefReady:CloudSync] deleteProjectFromCloud failed:",
      err instanceof Error ? err.message : err
    );
  }
}

export async function deleteUserFromCloud(userId: string): Promise<void> {
  hydratedUsers.delete(userId);
  if (!isCloudSyncEnabled()) return;
  await ensureCloudSchema();
  await getPool().query("DELETE FROM projects WHERE owner_id::text = $1", [
    userId,
  ]);
}

export async function hydrateUserFromCloud(
  userId: string,
  force = false
): Promise<void> {
  if (!isCloudSyncEnabled()) return;
  const lastSync = hydratedUsers.get(userId);
  if (!force && lastSync && Date.now() - lastSync < HYDRATE_TTL_MS) {
    return;
  }

  const inflight = inflightHydrations.get(userId);
  if (inflight) return inflight;

  const task = (async () => {
    try {
      await ensureCloudSchema();
      const db = getDb();
      const client = await getPool().connect();
      try {
        // 1. Push any local-only projects for this user that don't exist in Postgres yet
        const localProjects = db
          .prepare("SELECT id FROM projects WHERE owner_id = ?")
          .all(userId) as Array<{ id: string }>;
        if (localProjects.length > 0) {
          const pgProjRes = await client.query<{ id: string }>(
            "SELECT id FROM projects WHERE owner_id::text = $1",
            [userId]
          );
          const pgSet = new Set(pgProjRes.rows.map((r) => r.id));
          for (const lp of localProjects) {
            if (!pgSet.has(lp.id)) {
              await syncProjectToCloud(lp.id);
            }
          }
        }

        // 2. Pull all projects + child rows owned by this user from Postgres
        const projRes = await client.query<Record<string, unknown>>(
          "SELECT * FROM projects WHERE owner_id::text = $1",
          [userId]
        );
        const pgProjects = projRes.rows;
        if (pgProjects.length === 0) {
          hydratedUsers.set(userId, Date.now());
          return;
        }

        const projectIds = pgProjects.map((p) => String(p.id));
        const p = getPool();
        const tableResults = await Promise.all(
          TABLE_SPECS.map((spec) =>
            spec.table === "projects"
              ? Promise.resolve({ rows: pgProjects })
              : p.query<Record<string, unknown>>(
                  `SELECT * FROM ${spec.table} WHERE project_id = ANY($1::text[])`,
                  [projectIds]
                )
          )
        );

        const tableData = new Map<string, Array<Record<string, unknown>>>();
        TABLE_SPECS.forEach((spec, idx) => {
          tableData.set(spec.table, tableResults[idx].rows);
        });

        // Upsert into local SQLite inside a transaction
        db.exec("BEGIN");
        try {
          for (const spec of TABLE_SPECS) {
            upsertSqliteRows(
              spec.table,
              spec.columns,
              tableData.get(spec.table) ?? []
            );
          }
          db.exec("COMMIT");
        } catch (err) {
          db.exec("ROLLBACK");
          throw err;
        }

        hydratedUsers.set(userId, Date.now());
      } finally {
        client.release();
      }
    } catch (err) {
      console.warn(
        "[BriefReady:CloudSync] hydrateUserFromCloud failed:",
        err instanceof Error ? err.message : err
      );
    } finally {
      inflightHydrations.delete(userId);
    }
  })();

  inflightHydrations.set(userId, task);
  return task;
}
