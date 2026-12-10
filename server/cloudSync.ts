import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { getDb } from "./db.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

let pool: pg.Pool | null = null;
let poolFallbackPromise: Promise<pg.Pool> | null = null;
let usingPooler = false;
let schemaReadyPromise: Promise<void> | null = null;
let marketplaceHydratedAt = 0;
let marketplaceHydration: Promise<void> | null = null;
const hydratedUsers = new Map<string, number>();
const hydratedWorkspaces = new Map<string, number>();
const inflightHydrations = new Map<string, Promise<void>>();
const inflightWorkspaceHydrations = new Map<string, Promise<void>>();
const inflightProjectHydrations = new Map<string, Promise<void>>();
const inflightProjectSyncs = new Map<string, Promise<void>>();

const HYDRATE_TTL_MS = 60_000;

export function hasLocalProjectsForUser(userId: string): boolean {
  const db = getDb();
  const row = db
    .prepare("SELECT 1 as ok FROM projects WHERE owner_id = ? LIMIT 1")
    .get(userId) as { ok: number } | undefined;
  return Boolean(row);
}

export function hasCompletedFullUserHydration(userId: string): boolean {
  return hydratedUsers.has(userId);
}

export function isCloudSyncEnabled(): boolean {
  if (!process.env.DATABASE_URL) return false;
  if (process.env.BRIEFREADY_DISABLE_CLOUD_SYNC === "true") return false;
  return true;
}

const PEM_CERT_BLOCK_RE =
  /-----BEGIN CERTIFICATE-----\s*([\s\S]+?)\s*-----END CERTIFICATE-----/g;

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
function getBundledSupabaseCaCert(): string | undefined {
  const candidates = [
    path.resolve(__dirname, "certs", "supabase-ca.pem"),
    path.resolve(process.cwd(), "server", "certs", "supabase-ca.pem"),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return fs.readFileSync(candidate, "utf8");
    }
  }
  return undefined;
}

export function buildPgSslConfig(
  env: NodeJS.ProcessEnv = process.env
): { rejectUnauthorized: boolean; ca?: string } {
  const rawCa = (env.SUPABASE_DB_CA_CERT || "").trim();
  if (rawCa) {
    return {
      rejectUnauthorized: true,
      ca: resolveSupabaseCaCert(rawCa),
    };
  }
  const isProd = env.NODE_ENV === "production" || env.RENDER === "true";
  if (isProd || env.BRIEFREADY_DB_SSL_STRICT === "true") {
    const bundledCa = getBundledSupabaseCaCert();
    return bundledCa
      ? { rejectUnauthorized: true, ca: bundledCa }
      : { rejectUnauthorized: true };
  }
  return { rejectUnauthorized: false };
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
      port: process.env.VERCEL
        ? 6543
        : Number(process.env.SUPABASE_DB_POOLER_PORT || 5432),
      database: parsed.pathname.replace(/^\//, "") || "postgres",
      user: `postgres.${ref}`,
      password: decodeURIComponent(parsed.password),
      ssl: buildPgSslConfig(),
      max: process.env.VERCEL ? 4 : 5,
      idleTimeoutMillis: process.env.VERCEL ? 10_000 : 30_000,
      connectionTimeoutMillis: 10_000,
    };
  } catch {
    return null;
  }
}

function attachPoolErrorHandler(p: pg.Pool): pg.Pool {
  p.on("error", (err) => {
    console.warn(
      "[BriefReady:CloudSync] Postgres pool error:",
      err instanceof Error ? err.message : err
    );
  });
  return p;
}

async function attachClientErrorHandler(client: pg.PoolClient): Promise<pg.PoolClient> {
  if ((client as unknown as { __briefreadyErrAttached?: boolean }).__briefreadyErrAttached) {
    return client;
  }
  (client as unknown as { __briefreadyErrAttached?: boolean }).__briefreadyErrAttached = true;
  client.on("error", (err) => {
    console.warn(
      "[BriefReady:CloudSync] Postgres client error:",
      err instanceof Error ? err.message : err
    );
  });
  return client;
}

async function connectWithFallback(): Promise<pg.PoolClient> {
  try {
    return await attachClientErrorHandler(await getPool().connect());
  } catch (err) {
    const code = (err as { code?: string })?.code;
    const msg = err instanceof Error ? err.message : "";
    const poolerCfg = buildPoolerConfig();
    if (
      !usingPooler &&
      poolerCfg &&
      (code === "ENOTFOUND" ||
        code === "EAI_AGAIN" ||
        code === "ENETUNREACH" ||
        code === "ETIMEDOUT" ||
        /timeout/i.test(msg))
    ) {
      if (!poolFallbackPromise) {
        poolFallbackPromise = (async () => {
          const oldPool = pool;
          usingPooler = true;
          const nextPool = attachPoolErrorHandler(new pg.Pool(poolerCfg));
          pool = nextPool;
          await oldPool?.end().catch(() => undefined);
          return nextPool;
        })().finally(() => {
          poolFallbackPromise = null;
        });
      }
      const nextPool = await poolFallbackPromise;
      return await attachClientErrorHandler(await nextPool.connect());
    }
    throw err;
  }
}

function getPool(): pg.Pool {
  if (!pool) {
    if (process.env.VERCEL) {
      const poolerCfg = buildPoolerConfig();
      if (poolerCfg) {
        usingPooler = true;
        pool = attachPoolErrorHandler(new pg.Pool(poolerCfg));
        return pool;
      }
    }
    pool = attachPoolErrorHandler(
      new pg.Pool({
        connectionString: process.env.DATABASE_URL,
        ssl: buildPgSslConfig(),
        max: 5,
        idleTimeoutMillis: 30_000,
        connectionTimeoutMillis: 3_000,
      })
    );
  }
  return pool;
}

export async function closeCloudSyncPool(): Promise<void> {
  if (pool) {
    const active = pool;
    pool = null;
    await active.end().catch(() => undefined);
  }
}

export async function ensureCloudSchema(): Promise<void> {
  if (!isCloudSyncEnabled()) return;
  if (!schemaReadyPromise) {
    schemaReadyPromise = (async () => {
      const client = await connectWithFallback();
      try {
        const probe = await client
          .query<{ ready: string | null }>(
            "SELECT to_regclass('public.local_workers')::text AS ready"
          )
          .catch(() => null);
        if (probe?.rows[0]?.ready) {
          return;
        }
        await client.query(`
          CREATE TABLE IF NOT EXISTS workspaces (
            id TEXT PRIMARY KEY,
            owner_id UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
            name TEXT NOT NULL,
            max_members INTEGER NOT NULL DEFAULT 25,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
          );
          CREATE INDEX IF NOT EXISTS idx_pg_workspaces_owner ON workspaces(owner_id);

          CREATE TABLE IF NOT EXISTS workspace_members (
            id TEXT PRIMARY KEY,
            workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
            user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
            email TEXT NOT NULL DEFAULT '',
            display_name TEXT NOT NULL DEFAULT '',
            avatar_url TEXT,
            role TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'active',
            project_scope TEXT NOT NULL DEFAULT 'selected',
            invited_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
            joined_at TEXT NOT NULL,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            UNIQUE (workspace_id, user_id)
          );

          CREATE TABLE IF NOT EXISTS workspace_invitations (
            id TEXT PRIMARY KEY,
            workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
            invited_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
            inviter_name TEXT NOT NULL DEFAULT '',
            email TEXT NOT NULL,
            role TEXT NOT NULL,
            project_scope TEXT NOT NULL DEFAULT 'selected',
            project_assignments_json TEXT NOT NULL DEFAULT '[]',
            message TEXT NOT NULL DEFAULT '',
            token_hash TEXT NOT NULL UNIQUE,
            status TEXT NOT NULL DEFAULT 'pending',
            delivery_status TEXT NOT NULL DEFAULT 'pending',
            delivery_error TEXT,
            email_message_id TEXT,
            expires_at TEXT NOT NULL,
            sent_at TEXT,
            accepted_at TEXT,
            accepted_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
            revoked_at TEXT,
            revoked_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
          );

          CREATE TABLE IF NOT EXISTS workspace_project_access (
            id TEXT PRIMARY KEY,
            workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
            project_id TEXT NOT NULL,
            member_id TEXT NOT NULL REFERENCES workspace_members(id) ON DELETE CASCADE,
            user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
            permission TEXT NOT NULL,
            granted_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            UNIQUE (project_id, user_id)
          );

          CREATE TABLE IF NOT EXISTS workspace_activity (
            id TEXT PRIMARY KEY,
            workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
            actor_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
            actor_name TEXT NOT NULL DEFAULT '',
            actor_email TEXT NOT NULL DEFAULT '',
            action TEXT NOT NULL,
            target_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
            target_email TEXT,
            project_id TEXT,
            metadata_json TEXT NOT NULL DEFAULT '{}',
            created_at TEXT NOT NULL
          );

          CREATE TABLE IF NOT EXISTS projects (
            id TEXT PRIMARY KEY,
            owner_id TEXT NOT NULL,
            workspace_id TEXT REFERENCES workspaces(id) ON DELETE SET NULL,
            name TEXT NOT NULL,
            client_name TEXT,
            category TEXT,
            description TEXT,
            status_label TEXT NOT NULL DEFAULT 'Needs Input',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
          );
          ALTER TABLE projects ADD COLUMN IF NOT EXISTS workspace_id TEXT REFERENCES workspaces(id) ON DELETE SET NULL;
          CREATE INDEX IF NOT EXISTS idx_pg_projects_owner ON projects(owner_id);
          CREATE INDEX IF NOT EXISTS idx_pg_projects_workspace ON projects(workspace_id);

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
            included_source_ids_json TEXT NOT NULL DEFAULT '[]',
            source_coverage_json TEXT NOT NULL DEFAULT '[]',
            created_at TEXT NOT NULL
          );
          ALTER TABLE analyses ADD COLUMN IF NOT EXISTS included_source_ids_json TEXT NOT NULL DEFAULT '[]';
          ALTER TABLE analyses ADD COLUMN IF NOT EXISTS source_coverage_json TEXT NOT NULL DEFAULT '[]';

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

          CREATE TABLE IF NOT EXISTS local_workers (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            token_hash TEXT NOT NULL UNIQUE,
            token_prefix TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'offline',
            capabilities_json TEXT NOT NULL DEFAULT '{}',
            active_job_id TEXT,
            active_job_type TEXT,
            last_heartbeat_at TEXT,
            last_seen_at TEXT,
            revoked_at TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
          );
          CREATE INDEX IF NOT EXISTS idx_pg_local_workers_status
            ON local_workers(status, last_heartbeat_at DESC);

          CREATE TABLE IF NOT EXISTS processing_jobs (
            id TEXT PRIMARY KEY,
            project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            source_id TEXT REFERENCES source_documents(id) ON DELETE SET NULL,
            processing_mode TEXT NOT NULL,
            provider TEXT NOT NULL,
            model_identifier TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'Queued',
            error_message TEXT,
            external_job_id TEXT,
            execution_target TEXT NOT NULL DEFAULT 'cloud',
            worker_id TEXT,
            lease_token TEXT,
            lease_expires_at TEXT,
            heartbeat_at TEXT,
            attempt_count INTEGER NOT NULL DEFAULT 0,
            max_attempts INTEGER NOT NULL DEFAULT 3,
            progress_percent INTEGER NOT NULL DEFAULT 0,
            progress_stage TEXT,
            checkpoint_json TEXT,
            idempotency_key TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
          );
          ALTER TABLE processing_jobs ADD COLUMN IF NOT EXISTS execution_target TEXT NOT NULL DEFAULT 'cloud';
          ALTER TABLE processing_jobs ADD COLUMN IF NOT EXISTS worker_id TEXT;
          ALTER TABLE processing_jobs ADD COLUMN IF NOT EXISTS lease_token TEXT;
          ALTER TABLE processing_jobs ADD COLUMN IF NOT EXISTS lease_expires_at TEXT;
          ALTER TABLE processing_jobs ADD COLUMN IF NOT EXISTS heartbeat_at TEXT;
          ALTER TABLE processing_jobs ADD COLUMN IF NOT EXISTS attempt_count INTEGER NOT NULL DEFAULT 0;
          ALTER TABLE processing_jobs ADD COLUMN IF NOT EXISTS max_attempts INTEGER NOT NULL DEFAULT 3;
          ALTER TABLE processing_jobs ADD COLUMN IF NOT EXISTS progress_percent INTEGER NOT NULL DEFAULT 0;
          ALTER TABLE processing_jobs ADD COLUMN IF NOT EXISTS progress_stage TEXT;
          ALTER TABLE processing_jobs ADD COLUMN IF NOT EXISTS checkpoint_json TEXT;
          ALTER TABLE processing_jobs ADD COLUMN IF NOT EXISTS idempotency_key TEXT;
          CREATE INDEX IF NOT EXISTS idx_pg_processing_jobs_project
            ON processing_jobs(project_id, created_at DESC);
          CREATE INDEX IF NOT EXISTS idx_pg_processing_jobs_worker_queue
            ON processing_jobs(execution_target, status, created_at ASC);

          CREATE TABLE IF NOT EXISTS analysis_jobs (
            id TEXT PRIMARY KEY,
            project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            analysis_id TEXT,
            provider TEXT NOT NULL,
            model_identifier TEXT NOT NULL,
            status TEXT NOT NULL,
            confirm_replace_approved INTEGER NOT NULL DEFAULT 0,
            error_message TEXT,
            diagnostics_json TEXT,
            started_at TEXT,
            completed_at TEXT,
            execution_target TEXT NOT NULL DEFAULT 'cloud',
            worker_id TEXT,
            lease_token TEXT,
            lease_expires_at TEXT,
            heartbeat_at TEXT,
            attempt_count INTEGER NOT NULL DEFAULT 0,
            max_attempts INTEGER NOT NULL DEFAULT 3,
            progress_percent INTEGER NOT NULL DEFAULT 0,
            progress_stage TEXT,
            checkpoint_json TEXT,
            idempotency_key TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
          );
          ALTER TABLE analysis_jobs ADD COLUMN IF NOT EXISTS execution_target TEXT NOT NULL DEFAULT 'cloud';
          ALTER TABLE analysis_jobs ADD COLUMN IF NOT EXISTS worker_id TEXT;
          ALTER TABLE analysis_jobs ADD COLUMN IF NOT EXISTS lease_token TEXT;
          ALTER TABLE analysis_jobs ADD COLUMN IF NOT EXISTS lease_expires_at TEXT;
          ALTER TABLE analysis_jobs ADD COLUMN IF NOT EXISTS heartbeat_at TEXT;
          ALTER TABLE analysis_jobs ADD COLUMN IF NOT EXISTS attempt_count INTEGER NOT NULL DEFAULT 0;
          ALTER TABLE analysis_jobs ADD COLUMN IF NOT EXISTS max_attempts INTEGER NOT NULL DEFAULT 3;
          ALTER TABLE analysis_jobs ADD COLUMN IF NOT EXISTS progress_percent INTEGER NOT NULL DEFAULT 0;
          ALTER TABLE analysis_jobs ADD COLUMN IF NOT EXISTS progress_stage TEXT;
          ALTER TABLE analysis_jobs ADD COLUMN IF NOT EXISTS checkpoint_json TEXT;
          ALTER TABLE analysis_jobs ADD COLUMN IF NOT EXISTS idempotency_key TEXT;
          CREATE INDEX IF NOT EXISTS idx_pg_analysis_jobs_project
            ON analysis_jobs(project_id, created_at DESC);
          CREATE INDEX IF NOT EXISTS idx_pg_analysis_jobs_worker_queue
            ON analysis_jobs(execution_target, status, created_at ASC);

          CREATE TABLE IF NOT EXISTS marketplace_profiles (
            user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
            display_name TEXT NOT NULL DEFAULT '',
            headline TEXT NOT NULL DEFAULT '',
            role TEXT NOT NULL DEFAULT '',
            experience TEXT NOT NULL DEFAULT '',
            availability TEXT NOT NULL DEFAULT '',
            location TEXT NOT NULL DEFAULT '',
            bio TEXT NOT NULL DEFAULT '',
            skills_json TEXT NOT NULL DEFAULT '[]',
            github_url TEXT NOT NULL DEFAULT '',
            linkedin_url TEXT NOT NULL DEFAULT '',
            instagram_url TEXT NOT NULL DEFAULT '',
            portfolio_links_json TEXT NOT NULL DEFAULT '[]',
            show_briefready_projects INTEGER NOT NULL DEFAULT 0,
            allow_client_view_profile INTEGER NOT NULL DEFAULT 0,
            updated_at TEXT NOT NULL
          );
          ALTER TABLE marketplace_profiles ADD COLUMN IF NOT EXISTS display_name TEXT NOT NULL DEFAULT '';
          ALTER TABLE marketplace_profiles ADD COLUMN IF NOT EXISTS headline TEXT NOT NULL DEFAULT '';
          ALTER TABLE marketplace_profiles ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT '';
          ALTER TABLE marketplace_profiles ADD COLUMN IF NOT EXISTS experience TEXT NOT NULL DEFAULT '';
          ALTER TABLE marketplace_profiles ADD COLUMN IF NOT EXISTS availability TEXT NOT NULL DEFAULT '';
          ALTER TABLE marketplace_profiles ADD COLUMN IF NOT EXISTS location TEXT NOT NULL DEFAULT '';
          ALTER TABLE marketplace_profiles ADD COLUMN IF NOT EXISTS linkedin_url TEXT NOT NULL DEFAULT '';
          ALTER TABLE marketplace_profiles ADD COLUMN IF NOT EXISTS instagram_url TEXT NOT NULL DEFAULT '';
          ALTER TABLE marketplace_profiles ADD COLUMN IF NOT EXISTS allow_client_view_profile INTEGER NOT NULL DEFAULT 0;
          ALTER TABLE marketplace_profiles ADD COLUMN IF NOT EXISTS account_role TEXT NOT NULL DEFAULT 'freelancer';

          CREATE TABLE IF NOT EXISTS marketplace_listings (
            id TEXT PRIMARY KEY,
            owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
            title TEXT NOT NULL,
            summary TEXT NOT NULL,
            description TEXT NOT NULL,
            skills_json TEXT NOT NULL DEFAULT '[]',
            project_type TEXT NOT NULL,
            budget TEXT NOT NULL,
            timeline TEXT NOT NULL,
            location TEXT,
            status TEXT NOT NULL DEFAULT 'open',
            lifecycle_status TEXT NOT NULL DEFAULT 'open',
            category TEXT NOT NULL DEFAULT '',
            budget_type TEXT NOT NULL DEFAULT 'fixed',
            budget_min DOUBLE PRECISION,
            budget_max DOUBLE PRECISION,
            currency TEXT NOT NULL DEFAULT 'INR',
            deadline TEXT,
            experience_level TEXT NOT NULL DEFAULT '',
            work_mode TEXT NOT NULL DEFAULT 'remote',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
          );
          ALTER TABLE marketplace_listings ADD COLUMN IF NOT EXISTS lifecycle_status TEXT NOT NULL DEFAULT 'open';
          ALTER TABLE marketplace_listings ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT '';
          ALTER TABLE marketplace_listings ADD COLUMN IF NOT EXISTS budget_type TEXT NOT NULL DEFAULT 'fixed';
          ALTER TABLE marketplace_listings ADD COLUMN IF NOT EXISTS budget_min DOUBLE PRECISION;
          ALTER TABLE marketplace_listings ADD COLUMN IF NOT EXISTS budget_max DOUBLE PRECISION;
          ALTER TABLE marketplace_listings ADD COLUMN IF NOT EXISTS currency TEXT NOT NULL DEFAULT 'INR';
          ALTER TABLE marketplace_listings ADD COLUMN IF NOT EXISTS deadline TEXT;
          ALTER TABLE marketplace_listings ADD COLUMN IF NOT EXISTS experience_level TEXT NOT NULL DEFAULT '';
          ALTER TABLE marketplace_listings ADD COLUMN IF NOT EXISTS work_mode TEXT NOT NULL DEFAULT 'remote';
          CREATE INDEX IF NOT EXISTS idx_pg_marketplace_listings_status
            ON marketplace_listings(status, created_at DESC);

          CREATE TABLE IF NOT EXISTS marketplace_attachments (
            id TEXT PRIMARY KEY,
            listing_id TEXT NOT NULL REFERENCES marketplace_listings(id) ON DELETE CASCADE,
            original_name TEXT NOT NULL,
            stored_name TEXT NOT NULL,
            mime_type TEXT NOT NULL,
            file_size INTEGER NOT NULL DEFAULT 0,
            storage_bucket TEXT,
            storage_object_path TEXT,
            created_at TEXT NOT NULL
          );
          ALTER TABLE marketplace_attachments ADD COLUMN IF NOT EXISTS storage_bucket TEXT;
          ALTER TABLE marketplace_attachments ADD COLUMN IF NOT EXISTS storage_object_path TEXT;

          CREATE TABLE IF NOT EXISTS marketplace_applications (
            id TEXT PRIMARY KEY,
            listing_id TEXT NOT NULL REFERENCES marketplace_listings(id) ON DELETE CASCADE,
            applicant_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
            proposal TEXT NOT NULL,
            proposed_changes TEXT NOT NULL DEFAULT '',
            status TEXT NOT NULL DEFAULT 'submitted',
            is_shortlisted INTEGER NOT NULL DEFAULT 0,
            shortlisted_at TEXT,
            client_feedback TEXT NOT NULL DEFAULT '',
            client_last_read_at TEXT,
            applicant_last_read_at TEXT,
            status_history_json TEXT NOT NULL DEFAULT '[]',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            UNIQUE (listing_id, applicant_id)
          );
          ALTER TABLE marketplace_applications ADD COLUMN IF NOT EXISTS is_shortlisted INTEGER NOT NULL DEFAULT 0;
          ALTER TABLE marketplace_applications ADD COLUMN IF NOT EXISTS shortlisted_at TEXT;
          ALTER TABLE marketplace_applications ADD COLUMN IF NOT EXISTS client_feedback TEXT NOT NULL DEFAULT '';
          ALTER TABLE marketplace_applications ADD COLUMN IF NOT EXISTS client_last_read_at TEXT;
          ALTER TABLE marketplace_applications ADD COLUMN IF NOT EXISTS applicant_last_read_at TEXT;
          ALTER TABLE marketplace_applications ADD COLUMN IF NOT EXISTS status_history_json TEXT NOT NULL DEFAULT '[]';
          CREATE INDEX IF NOT EXISTS idx_pg_marketplace_applications_listing
            ON marketplace_applications(listing_id, created_at DESC);

          CREATE TABLE IF NOT EXISTS marketplace_messages (
            id TEXT PRIMARY KEY,
            application_id TEXT NOT NULL REFERENCES marketplace_applications(id) ON DELETE CASCADE,
            sender_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
            body TEXT NOT NULL,
            created_at TEXT NOT NULL
          );
          CREATE INDEX IF NOT EXISTS idx_pg_marketplace_messages_application
            ON marketplace_messages(application_id, created_at ASC);

          CREATE TABLE IF NOT EXISTS client_profiles (
            user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
            full_name TEXT NOT NULL DEFAULT '',
            organization_name TEXT NOT NULL DEFAULT '',
            client_type TEXT NOT NULL DEFAULT 'individual',
            industry TEXT NOT NULL DEFAULT '',
            location TEXT NOT NULL DEFAULT '',
            description TEXT NOT NULL DEFAULT '',
            website TEXT NOT NULL DEFAULT '',
            contact_preferences_json TEXT NOT NULL DEFAULT '{}',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
          );

          CREATE TABLE IF NOT EXISTS client_shortlisted_freelancers (
            id TEXT PRIMARY KEY,
            client_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
            freelancer_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
            listing_id TEXT REFERENCES marketplace_listings(id) ON DELETE SET NULL,
            application_id TEXT REFERENCES marketplace_applications(id) ON DELETE SET NULL,
            note TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL,
            UNIQUE (client_id, freelancer_id)
          );

          CREATE TABLE IF NOT EXISTS client_projects (
            id TEXT PRIMARY KEY,
            client_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
            freelancer_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
            listing_id TEXT REFERENCES marketplace_listings(id) ON DELETE SET NULL,
            application_id TEXT UNIQUE REFERENCES marketplace_applications(id) ON DELETE SET NULL,
            title TEXT NOT NULL,
            summary TEXT NOT NULL DEFAULT '',
            requirements TEXT NOT NULL DEFAULT '',
            status TEXT NOT NULL DEFAULT 'pending_start',
            start_date TEXT,
            expected_deadline TEXT,
            budget TEXT NOT NULL DEFAULT '',
            timeline TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
          );

          CREATE TABLE IF NOT EXISTS client_project_activity (
            id TEXT PRIMARY KEY,
            client_project_id TEXT NOT NULL REFERENCES client_projects(id) ON DELETE CASCADE,
            actor_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
            actor_name TEXT NOT NULL DEFAULT '',
            actor_role TEXT NOT NULL DEFAULT 'client',
            event_type TEXT NOT NULL,
            title TEXT NOT NULL,
            body TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL
          );

          CREATE TABLE IF NOT EXISTS opportunity_invitations (
            id TEXT PRIMARY KEY,
            listing_id TEXT NOT NULL REFERENCES marketplace_listings(id) ON DELETE CASCADE,
            client_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
            freelancer_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
            message TEXT NOT NULL DEFAULT '',
            status TEXT NOT NULL DEFAULT 'sent',
            created_at TEXT NOT NULL,
            UNIQUE (listing_id, freelancer_id)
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
  rows: Array<Record<string, unknown>>,
  conflictKey = "id"
): Promise<void> {
  if (rows.length === 0) return;
  const updateCols = columns.filter((c) => c !== conflictKey);
  const updateSet = updateCols.map((c) => `${c} = EXCLUDED.${c}`).join(", ");
  const updateGuard = columns.includes("updated_at")
    ? ` WHERE EXCLUDED.updated_at > ${table}.updated_at`
    : "";

  for (const row of rows) {
    const placeholders = columns.map((_, idx) => `$${idx + 1}`).join(", ");
    const values = columns.map((c) =>
      row[c] === undefined ? null : row[c]
    );
    await client.query(
      `INSERT INTO ${table} (${columns.join(", ")})
       VALUES (${placeholders})
       ON CONFLICT (${conflictKey}) DO UPDATE SET ${updateSet}${updateGuard}`,
      values
    );
  }
}

export function upsertSqliteRows(
  table: string,
  columns: string[],
  rows: Array<Record<string, unknown>>,
  conflictKey = "id"
): void {
  if (rows.length === 0) return;
  const db = getDb();
  const placeholders = columns.map(() => "?").join(", ");
  const updateCols = columns.filter((c) => c !== conflictKey);
  const conflictClause =
    updateCols.length > 0
      ? `ON CONFLICT(${conflictKey}) DO UPDATE SET ${updateCols
          .map((c) => `${c} = excluded.${c}`)
          .join(", ")}`
      : `ON CONFLICT(${conflictKey}) DO NOTHING`;
  const stmt = db.prepare(
    `INSERT INTO ${table} (${columns.join(", ")}) VALUES (${placeholders}) ${conflictClause}`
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
      "workspace_id",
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
      "included_source_ids_json",
      "source_coverage_json",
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
  {
    table: "processing_jobs",
    columns: [
      "id",
      "project_id",
      "source_id",
      "processing_mode",
      "provider",
      "model_identifier",
      "status",
      "error_message",
      "external_job_id",
      "execution_target",
      "worker_id",
      "lease_token",
      "lease_expires_at",
      "heartbeat_at",
      "attempt_count",
      "max_attempts",
      "progress_percent",
      "progress_stage",
      "checkpoint_json",
      "idempotency_key",
      "created_at",
      "updated_at",
    ],
  },
  {
    table: "analysis_jobs",
    columns: [
      "id",
      "project_id",
      "analysis_id",
      "provider",
      "model_identifier",
      "status",
      "confirm_replace_approved",
      "error_message",
      "diagnostics_json",
      "started_at",
      "completed_at",
      "execution_target",
      "worker_id",
      "lease_token",
      "lease_expires_at",
      "heartbeat_at",
      "attempt_count",
      "max_attempts",
      "progress_percent",
      "progress_stage",
      "checkpoint_json",
      "idempotency_key",
      "created_at",
      "updated_at",
    ],
  },
];

export const PROJECT_CLOUD_SYNC_TABLES = TABLE_SPECS.map((s) => s.table);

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

      const client = await connectWithFallback();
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
        await syncDocumentEcosystemForProjectWithClient(client, projectId, String(project.owner_id));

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

export async function deleteSourceFromCloud(
  projectId: string,
  sourceId: string
): Promise<void> {
  if (!isCloudSyncEnabled()) return;
  try {
    await ensureCloudSchema();
    await getPool().query(
      "DELETE FROM source_documents WHERE id = $1 AND project_id = $2",
      [sourceId, projectId]
    );
  } catch (err) {
    console.warn(
      "[BriefReady:CloudSync] deleteSourceFromCloud failed:",
      err instanceof Error ? err.message : err
    );
  }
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
  const p = getPool();
  await p.query("DELETE FROM workspace_project_access WHERE user_id::text = $1 OR granted_by::text = $1", [userId]);
  await p.query("DELETE FROM workspace_activity WHERE actor_id::text = $1", [userId]);
  await p.query("DELETE FROM workspace_invitations WHERE invited_by::text = $1", [userId]);
  await p.query("DELETE FROM workspace_members WHERE user_id::text = $1", [userId]);
  await p.query("DELETE FROM workspaces WHERE owner_id::text = $1", [userId]);
  await p.query("DELETE FROM projects WHERE owner_id::text = $1", [userId]);
  await p.query("DELETE FROM client_project_activity WHERE actor_id::text = $1", [userId]);
  await p.query("DELETE FROM client_projects WHERE client_id::text = $1", [userId]);
  await p.query("UPDATE client_projects SET freelancer_id = NULL WHERE freelancer_id::text = $1", [userId]);
  await p.query("DELETE FROM opportunity_invitations WHERE client_id::text = $1 OR freelancer_id::text = $1", [userId]);
  await p.query("DELETE FROM client_shortlisted_freelancers WHERE client_id::text = $1 OR freelancer_id::text = $1", [userId]);
  await p.query("DELETE FROM client_profiles WHERE user_id::text = $1", [userId]);
  await p.query("DELETE FROM marketplace_messages WHERE sender_id::text = $1", [userId]);
  await p.query("DELETE FROM marketplace_applications WHERE applicant_id::text = $1", [userId]);
  await p.query("DELETE FROM marketplace_listings WHERE owner_id::text = $1", [userId]);
  await p.query("DELETE FROM marketplace_profiles WHERE user_id::text = $1", [userId]);
}

export async function deleteMarketplaceRowFromCloud(
  table: "marketplace_listings" | "marketplace_attachments",
  id: string
): Promise<void> {
  if (!isCloudSyncEnabled()) return;
  try {
    await ensureCloudSchema();
    await getPool().query(`DELETE FROM ${table} WHERE id = $1`, [id]);
  } catch (err) {
    console.warn("[BriefReady:CloudSync] Delete marketplace row failed:", err instanceof Error ? err.message : err);
  }
}

export async function deleteShortlistFromCloud(
  clientId: string,
  freelancerId: string
): Promise<void> {
  if (!isCloudSyncEnabled()) return;
  try {
    await ensureCloudSchema();
    await getPool().query(
      "DELETE FROM client_shortlisted_freelancers WHERE client_id::text = $1 AND freelancer_id::text = $2",
      [clientId, freelancerId]
    );
  } catch (err) {
    console.warn("[BriefReady:CloudSync] Delete shortlist failed:", err instanceof Error ? err.message : err);
  }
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
      const client = await connectWithFallback();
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

        // 2. Pull all projects + child rows owned by OR shared with this user from Postgres
        const projRes = await client.query<Record<string, unknown>>(
          `SELECT DISTINCT p.*
           FROM projects p
           LEFT JOIN workspaces w
             ON (w.id = p.workspace_id OR (p.workspace_id IS NULL AND w.owner_id::text = p.owner_id::text))
           LEFT JOIN workspace_members wm
             ON wm.workspace_id = w.id AND wm.user_id::text = $1 AND wm.status = 'active'
           LEFT JOIN workspace_project_access wpa
             ON wpa.project_id = p.id AND wpa.user_id::text = $1
           WHERE p.owner_id::text = $1
              OR (
                wm.id IS NOT NULL
                AND (
                  wm.role = 'owner'
                  OR wm.project_scope = 'all'
                  OR (wm.project_scope = 'selected' AND wpa.id IS NOT NULL)
                )
              )`,
          [userId]
        );
        const pgProjects = projRes.rows;
        if (pgProjects.length === 0) {
          // Hydrate document ecosystem for owner preferences/presets even with 0 projects
          await hydrateDocumentEcosystemForUserWithClient(client, userId, []);

          hydratedUsers.set(userId, Date.now());
          return;
        }

        const projectIds = pgProjects.map((p) => String(p.id));
        const activePool = getPool();
        const tableResults = await Promise.all(
          TABLE_SPECS.map((spec) => {
            if (spec.table === "projects") {
              return Promise.resolve({ rows: pgProjects });
            }
            if (spec.table === "rag_chunks") {
              return Promise.resolve({ rows: [] as Array<Record<string, unknown>> });
            }
            return activePool.query<Record<string, unknown>>(
              `SELECT * FROM ${spec.table} WHERE project_id = ANY($1::text[])`,
              [projectIds]
            );
          })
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

        // Hydrate document ecosystem for these projects + owner preferences/presets
        await hydrateDocumentEcosystemForUserWithClient(client, userId, projectIds);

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

export async function hydrateSingleProjectFromCloud(
  projectId: string,
  userId: string
): Promise<void> {
  if (!isCloudSyncEnabled()) return;
  const key = `${userId}:${projectId}`;
  const inflight = inflightProjectHydrations.get(key);
  if (inflight) return inflight;

  const task = (async () => {
    try {
      await ensureCloudSchema();
      const db = getDb();
      const client = await connectWithFallback();
      try {
        const projRes = await client.query<Record<string, unknown>>(
          `SELECT DISTINCT p.*
           FROM projects p
           LEFT JOIN workspaces w
             ON (w.id = p.workspace_id OR (p.workspace_id IS NULL AND w.owner_id::text = p.owner_id::text))
           LEFT JOIN workspace_members wm
             ON wm.workspace_id = w.id AND wm.user_id::text = $1 AND wm.status = 'active'
           LEFT JOIN workspace_project_access wpa
             ON wpa.project_id = p.id AND wpa.user_id::text = $1
           WHERE p.id = $2
             AND (
               p.owner_id::text = $1
               OR (
                 wm.id IS NOT NULL
                 AND (
                   wm.role = 'owner'
                   OR wm.project_scope = 'all'
                   OR (wm.project_scope = 'selected' AND wpa.id IS NOT NULL)
                 )
               )
             )`,
          [userId, projectId]
        );
        const pgProjects = projRes.rows;
        if (pgProjects.length === 0) return;

        const tableData = new Map<string, Array<Record<string, unknown>>>();
        const activePool = getPool();
        await Promise.all(
          TABLE_SPECS.map(async (spec) => {
            if (spec.table === "projects") {
              tableData.set(spec.table, pgProjects);
              return;
            }
            try {
              const res = await activePool.query<Record<string, unknown>>(
                `SELECT * FROM ${spec.table} WHERE project_id = $1`,
                [projectId]
              );
              tableData.set(spec.table, res.rows);
            } catch (tableErr) {
              if (spec.table === "rag_chunks") {
                tableData.set(spec.table, []);
              } else {
                throw tableErr;
              }
            }
          })
        );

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
      } finally {
        client.release();
      }
    } catch (err) {
      console.warn(
        "[BriefReady:CloudSync] hydrateSingleProjectFromCloud failed:",
        err instanceof Error ? err.message : err
      );
    } finally {
      inflightProjectHydrations.delete(key);
    }
  })();

  inflightProjectHydrations.set(key, task);
  return task;
}

const MARKETPLACE_SPECS: Array<{ table: string; columns: string[]; conflictKey?: string }> = [
  {
    table: "marketplace_profiles",
    conflictKey: "user_id",
    columns: ["user_id", "display_name", "headline", "role", "experience", "availability", "location", "bio", "skills_json", "github_url", "linkedin_url", "instagram_url", "portfolio_links_json", "show_briefready_projects", "allow_client_view_profile", "account_role", "updated_at"],
  },
  {
    table: "marketplace_listings",
    columns: ["id", "owner_id", "title", "summary", "description", "skills_json", "project_type", "budget", "timeline", "location", "status", "lifecycle_status", "category", "budget_type", "budget_min", "budget_max", "currency", "deadline", "experience_level", "work_mode", "created_at", "updated_at"],
  },
  {
    table: "marketplace_attachments",
    columns: ["id", "listing_id", "original_name", "stored_name", "mime_type", "file_size", "storage_bucket", "storage_object_path", "created_at"],
  },
  {
    table: "marketplace_applications",
    columns: ["id", "listing_id", "applicant_id", "proposal", "proposed_changes", "status", "is_shortlisted", "shortlisted_at", "client_feedback", "client_last_read_at", "applicant_last_read_at", "status_history_json", "created_at", "updated_at"],
  },
  {
    table: "marketplace_messages",
    columns: ["id", "application_id", "sender_id", "body", "created_at"],
  },
  {
    table: "client_profiles",
    conflictKey: "user_id",
    columns: ["user_id", "full_name", "organization_name", "client_type", "industry", "location", "description", "website", "contact_preferences_json", "created_at", "updated_at"],
  },
  {
    table: "client_shortlisted_freelancers",
    columns: ["id", "client_id", "freelancer_id", "listing_id", "application_id", "note", "created_at"],
  },
  {
    table: "client_projects",
    columns: ["id", "client_id", "freelancer_id", "listing_id", "application_id", "title", "summary", "requirements", "status", "start_date", "expected_deadline", "budget", "timeline", "created_at", "updated_at"],
  },
  {
    table: "client_project_activity",
    columns: ["id", "client_project_id", "actor_id", "actor_name", "actor_role", "event_type", "title", "body", "created_at"],
  },
  {
    table: "opportunity_invitations",
    columns: ["id", "listing_id", "client_id", "freelancer_id", "message", "status", "created_at"],
  },
];

/** Mirror the small beta Marketplace dataset through the app's shared Postgres connection. */
export async function syncMarketplaceToCloud(): Promise<void> {
  if (!isCloudSyncEnabled()) return;
  try {
    await ensureCloudSchema();
    const db = getDb();
    const rowsByTable = new Map<string, Array<Record<string, unknown>>>();
    for (const spec of MARKETPLACE_SPECS) {
      rowsByTable.set(
        spec.table,
        db.prepare(`SELECT * FROM ${spec.table}`).all() as Array<Record<string, unknown>>
      );
    }
    const client = await connectWithFallback();
    try {
      await client.query("BEGIN");
      for (const spec of MARKETPLACE_SPECS) {
        await upsertPgRows(client, spec.table, spec.columns, rowsByTable.get(spec.table) ?? [], spec.conflictKey);
      }
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw err;
    } finally {
      client.release();
    }
  } catch (err) {
    console.warn("[BriefReady:CloudSync] Marketplace sync failed:", err instanceof Error ? err.message : err);
  }
}

/** Pull shared Marketplace rows into the local SQLite cache used by the existing API. */
export async function hydrateMarketplaceFromCloud(force = false): Promise<void> {
  if (!isCloudSyncEnabled()) return;
  if (!force && Date.now() - marketplaceHydratedAt < 5_000) return;
  if (marketplaceHydration) return marketplaceHydration;

  marketplaceHydration = (async () => {
    try {
      await ensureCloudSchema();
      const client = await connectWithFallback();
      const tableResults: Array<{ rows: Array<Record<string, unknown>> }> = [];
      try {
        for (const spec of MARKETPLACE_SPECS) {
          tableResults.push(
            await client.query<Record<string, unknown>>(`SELECT * FROM ${spec.table}`)
          );
        }
      } finally {
        client.release();
      }
      const db = getDb();
      db.exec("BEGIN");
      try {
        for (const [index, spec] of MARKETPLACE_SPECS.entries()) {
          upsertSqliteRows(
            spec.table,
            spec.columns,
            tableResults[index].rows,
            spec.conflictKey ?? "id"
          );
        }
        db.exec("COMMIT");
      } catch (err) {
        db.exec("ROLLBACK");
        throw err;
      }
      marketplaceHydratedAt = Date.now();
    } catch (err) {
      console.warn("[BriefReady:CloudSync] Marketplace hydration failed:", err instanceof Error ? err.message : err);
      throw err;
    } finally {
      marketplaceHydration = null;
    }
  })();
  return marketplaceHydration;
}

const WORKSPACE_SPECS: Array<{ table: string; columns: string[]; whereCol: string }> = [
  {
    table: "workspaces",
    whereCol: "id",
    columns: ["id", "owner_id", "name", "max_members", "created_at", "updated_at"],
  },
  {
    table: "workspace_members",
    whereCol: "workspace_id",
    columns: [
      "id",
      "workspace_id",
      "user_id",
      "email",
      "display_name",
      "avatar_url",
      "role",
      "status",
      "project_scope",
      "invited_by",
      "joined_at",
      "created_at",
      "updated_at",
    ],
  },
  {
    table: "workspace_invitations",
    whereCol: "workspace_id",
    columns: [
      "id",
      "workspace_id",
      "invited_by",
      "inviter_name",
      "email",
      "role",
      "project_scope",
      "project_assignments_json",
      "message",
      "token_hash",
      "status",
      "delivery_status",
      "delivery_error",
      "email_message_id",
      "expires_at",
      "sent_at",
      "accepted_at",
      "accepted_by",
      "revoked_at",
      "revoked_by",
      "created_at",
      "updated_at",
    ],
  },
  {
    table: "workspace_project_access",
    whereCol: "workspace_id",
    columns: [
      "id",
      "workspace_id",
      "project_id",
      "member_id",
      "user_id",
      "permission",
      "granted_by",
      "created_at",
      "updated_at",
    ],
  },
  {
    table: "workspace_activity",
    whereCol: "workspace_id",
    columns: [
      "id",
      "workspace_id",
      "actor_id",
      "actor_name",
      "actor_email",
      "action",
      "target_user_id",
      "target_email",
      "project_id",
      "metadata_json",
      "created_at",
    ],
  },
];

export async function syncWorkspaceToCloud(workspaceId: string): Promise<void> {
  if (!isCloudSyncEnabled()) return;
  try {
    await ensureCloudSchema();
    const db = getDb();
    const ws = db
      .prepare("SELECT * FROM workspaces WHERE id = ?")
      .get(workspaceId) as Record<string, unknown> | undefined;
    if (!ws) return;

    const client = await connectWithFallback();
    try {
      await client.query("BEGIN");
      for (const spec of WORKSPACE_SPECS) {
        const rows = db
          .prepare(`SELECT * FROM ${spec.table} WHERE ${spec.whereCol} = ?`)
          .all(workspaceId) as Array<Record<string, unknown>>;

        if (spec.table === "workspace_project_access") {
          const ids = rows.map((r) => String(r.id));
          if (ids.length === 0) {
            await client.query(
              "DELETE FROM workspace_project_access WHERE workspace_id = $1",
              [workspaceId]
            );
          } else {
            await client.query(
              "DELETE FROM workspace_project_access WHERE workspace_id = $1 AND NOT (id = ANY($2::text[]))",
              [workspaceId, ids]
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
      "[BriefReady:CloudSync] syncWorkspaceToCloud failed:",
      err instanceof Error ? err.message : err
    );
  }
}

export async function hydrateWorkspacesForUser(
  userId: string,
  force = false
): Promise<void> {
  if (!isCloudSyncEnabled()) return;
  const lastSync = hydratedWorkspaces.get(userId);
  if (!force && lastSync && Date.now() - lastSync < HYDRATE_TTL_MS) {
    return;
  }

  const inflight = inflightWorkspaceHydrations.get(userId);
  if (inflight) return inflight;

  const task = (async () => {
    try {
      await ensureCloudSchema();
      const client = await connectWithFallback();
      try {
        const wsRes = await client.query<{ id: string }>(
          `SELECT DISTINCT w.id
           FROM workspaces w
           LEFT JOIN workspace_members wm ON wm.workspace_id = w.id
           WHERE w.owner_id::text = $1
              OR (wm.user_id::text = $1 AND wm.status = 'active')`,
          [userId]
        );
        const wsIds = wsRes.rows.map((r) => r.id);
        if (wsIds.length === 0) {
          hydratedWorkspaces.set(userId, Date.now());
          return;
        }

        const activePool = getPool();
        const results = await Promise.all(
          WORKSPACE_SPECS.map((spec) =>
            activePool.query<Record<string, unknown>>(
              `SELECT * FROM ${spec.table} WHERE ${spec.whereCol} = ANY($1::text[])`,
              [wsIds]
            )
          )
        );

        const db = getDb();
        db.exec("BEGIN");
        try {
          for (const [idx, spec] of WORKSPACE_SPECS.entries()) {
            const rows = results[idx].rows;
            if (spec.table === "workspaces") {
              for (const row of rows) {
                const cloudId = String(row.id || "");
                const ownerId = String(row.owner_id || "");
                if (!cloudId || !ownerId) continue;
                const conflicting = db
                  .prepare("SELECT id FROM workspaces WHERE owner_id = ? AND id != ?")
                  .all(ownerId, cloudId) as Array<{ id: string }>;
                for (const stale of conflicting) {
                  db.prepare("UPDATE projects SET workspace_id = ? WHERE workspace_id = ?").run(cloudId, stale.id);
                  db.prepare("DELETE FROM workspace_members WHERE workspace_id = ?").run(stale.id);
                  db.prepare("DELETE FROM workspace_invitations WHERE workspace_id = ?").run(stale.id);
                  db.prepare("DELETE FROM workspace_project_access WHERE workspace_id = ?").run(stale.id);
                  db.prepare("DELETE FROM workspaces WHERE id = ?").run(stale.id);
                }
              }
            }
            upsertSqliteRows(spec.table, spec.columns, rows);
          }
          db.exec("COMMIT");
        } catch (err) {
          db.exec("ROLLBACK");
          throw err;
        }
        hydratedWorkspaces.set(userId, Date.now());
      } finally {
        client.release();
      }
    } catch (err) {
      console.warn(
        "[BriefReady:CloudSync] hydrateWorkspacesForUser failed:",
        err instanceof Error ? err.message : err
      );
    } finally {
      inflightWorkspaceHydrations.delete(userId);
    }
  })();

  inflightWorkspaceHydrations.set(userId, task);
  return task;
}

export async function hydrateInvitationByTokenHashFromCloud(
  tokenHash: string
): Promise<void> {
  if (!isCloudSyncEnabled()) return;
  try {
    await ensureCloudSchema();
    const client = await connectWithFallback();
    try {
      const invRes = await client.query<Record<string, unknown>>(
        "SELECT * FROM workspace_invitations WHERE token_hash = $1 LIMIT 1",
        [tokenHash]
      );
      const inv = invRes.rows[0];
      if (!inv) return;
      const wsRes = await client.query<Record<string, unknown>>(
        "SELECT * FROM workspaces WHERE id = $1 LIMIT 1",
        [inv.workspace_id]
      );
      const db = getDb();
      db.exec("BEGIN");
      try {
        upsertSqliteRows("workspaces", WORKSPACE_SPECS[0].columns, wsRes.rows);
        upsertSqliteRows("workspace_invitations", WORKSPACE_SPECS[2].columns, [inv]);
        db.exec("COMMIT");
      } catch (err) {
        db.exec("ROLLBACK");
        throw err;
      }
    } finally {
      client.release();
    }
  } catch (err) {
    console.warn(
      "[BriefReady:CloudSync] hydrateInvitationByTokenHashFromCloud failed:",
      err instanceof Error ? err.message : err
    );
  }
}

const LOCAL_WORKER_COLUMNS = [
  "id",
  "name",
  "token_hash",
  "token_prefix",
  "status",
  "capabilities_json",
  "active_job_id",
  "active_job_type",
  "last_heartbeat_at",
  "last_seen_at",
  "revoked_at",
  "created_at",
  "updated_at",
];

export async function pingCloudPostgres(): Promise<{
  enabled: boolean;
  connected: boolean;
  error?: string;
}> {
  if (!isCloudSyncEnabled()) {
    return { enabled: false, connected: false };
  }
  try {
    const client = await connectWithFallback();
    try {
      await client.query("SELECT 1");
      return { enabled: true, connected: true };
    } finally {
      client.release();
    }
  } catch (err) {
    return {
      enabled: true,
      connected: false,
      error: err instanceof Error ? err.message : "Postgres ping failed",
    };
  }
}

export async function syncLocalWorkerToCloud(workerId: string): Promise<void> {
  if (!isCloudSyncEnabled()) return;
  try {
    await ensureCloudSchema();
    const db = getDb();
    const row = db
      .prepare("SELECT * FROM local_workers WHERE id = ?")
      .get(workerId) as Record<string, unknown> | undefined;
    if (!row) return;
    const client = await connectWithFallback();
    try {
      await upsertPgRows(client, "local_workers", LOCAL_WORKER_COLUMNS, [row]);
    } finally {
      client.release();
    }
  } catch (err) {
    console.warn(
      "[BriefReady:CloudSync] syncLocalWorkerToCloud failed:",
      err instanceof Error ? err.message : err
    );
  }
}

export async function hydrateLocalWorkersFromCloud(): Promise<void> {
  if (!isCloudSyncEnabled()) return;
  try {
    await ensureCloudSchema();
    const client = await connectWithFallback();
    try {
      const res = await client.query<Record<string, unknown>>(
        "SELECT * FROM local_workers"
      );
      if (res.rows.length > 0) {
        upsertSqliteRows("local_workers", LOCAL_WORKER_COLUMNS, res.rows);
      }
    } finally {
      client.release();
    }
  } catch (err) {
    console.warn(
      "[BriefReady:CloudSync] hydrateLocalWorkersFromCloud failed:",
      err instanceof Error ? err.message : err
    );
  }
}

export async function hydratePendingWorkerJobsFromCloud(): Promise<void> {
  if (!isCloudSyncEnabled()) return;
  try {
    await ensureCloudSchema();
    const client = await connectWithFallback();
    try {
      const procRows = await client.query<{ project_id: string }>(
        `SELECT DISTINCT project_id FROM processing_jobs
         WHERE execution_target = 'local_worker'
           AND status IN ('Queued', 'Extracting', 'Normalizing', 'Indexing')`
      );
      const analRows = await client.query<{ project_id: string }>(
        `SELECT DISTINCT project_id FROM analysis_jobs
         WHERE execution_target = 'local_worker'
           AND status IN ('queued', 'initializing', 'retrieving_evidence', 'analyzing', 'generating_clarifications', 'validating')`
      );
      const projectIds = Array.from(
        new Set([
          ...procRows.rows.map((r) => r.project_id),
          ...analRows.rows.map((r) => r.project_id),
        ])
      );
      if (projectIds.length === 0) return;

      const activePool = getPool();
      const results = await Promise.all(
        TABLE_SPECS.map((spec) => {
          if (spec.table === "rag_chunks") {
            return Promise.resolve({ rows: [] as Array<Record<string, unknown>> });
          }
          const col = spec.table === "projects" ? "id" : "project_id";
          return activePool.query<Record<string, unknown>>(
            `SELECT * FROM ${spec.table} WHERE ${col} = ANY($1::text[])`,
            [projectIds]
          );
        })
      );

      const db = getDb();
      db.exec("BEGIN");
      try {
        for (const [idx, spec] of TABLE_SPECS.entries()) {
          upsertSqliteRows(spec.table, spec.columns, results[idx].rows);
        }
        db.exec("COMMIT");
      } catch (err) {
        db.exec("ROLLBACK");
        throw err;
      }
    } finally {
      client.release();
    }
  } catch (err) {
    console.warn(
      "[BriefReady:CloudSync] hydratePendingWorkerJobsFromCloud failed:",
      err instanceof Error ? err.message : err
    );
  }
}

const DOC_ECOSYSTEM_COLS = {
  file_assets: ["id", "owner_id", "project_id", "storage_key", "content_type", "original_filename", "byte_size", "sha256", "created_at"],
  documents: ["id", "project_id", "owner_id", "title", "document_type", "editor_type", "template_version_id", "origin_document_id", "origin_version_id", "original_file_asset_id", "current_version_id", "status", "created_by", "created_at", "updated_at"],
  document_drafts: ["document_id", "base_version_id", "revision_counter", "native_json", "draft_pdf_asset_id", "theme_configuration_json", "page_configuration_json", "evidence_mappings_json", "updated_by", "updated_at"],
  document_versions: ["id", "document_id", "version_number", "parent_version_id", "restored_from_version_id", "change_type", "change_summary", "revision_instruction", "native_json", "pdf_asset_id", "template_version_id", "theme_snapshot_json", "page_configuration_snapshot_json", "evidence_snapshot_json", "referenced_asset_ids_json", "schema_version", "content_hash", "created_by", "created_at", "version_name", "version_description", "source_draft_revision", "document_title_snapshot", "page_count_snapshot"],
  document_generation_jobs: ["id", "idempotency_key", "project_id", "owner_id", "document_id", "operation", "selected_template_version_id", "base_version_id", "base_draft_revision", "provider", "model", "status", "current_stage", "candidate_result_json", "diff_summary_json", "sanitized_error", "created_at", "completed_at"],
  document_exports: ["id", "document_id", "document_version_id", "owner_id", "format", "export_settings_json", "settings_hash", "file_asset_id", "renderer_version", "created_by", "created_at"],
  visual_design_presets: ["id", "owner_id", "design_id", "name", "customization_json", "created_at", "updated_at"],
  custom_visual_templates: ["id", "owner_id", "name", "description", "schema_version", "base_design_id", "base_design_version", "template_json", "created_at", "updated_at"],
  user_editor_preferences: ["user_id", "favourites_json", "recent_assets_json", "font_preferences_json", "editor_preferences_json", "updated_at"],
};

async function syncDocumentEcosystemForProjectWithClient(
  client: pg.PoolClient,
  projectId: string,
  ownerId: string
): Promise<void> {
  const db = getDb();
  const fileAssets = db.prepare("SELECT * FROM file_assets WHERE project_id = ?").all(projectId) as Array<Record<string, unknown>>;
  const docs = db.prepare("SELECT * FROM documents WHERE project_id = ?").all(projectId) as Array<Record<string, unknown>>;
  const docIds = docs.map((d) => String(d.id));

  await upsertPgRows(client, "file_assets", DOC_ECOSYSTEM_COLS.file_assets, fileAssets);
  const tpls = db.prepare("SELECT * FROM templates").all() as Array<Record<string, unknown>>;
  const tplVers = db.prepare("SELECT * FROM template_versions").all() as Array<Record<string, unknown>>;
  await upsertPgRows(client, "templates", ["id", "owner_id", "name", "description", "category", "kind", "representation", "current_version_id", "archived", "import_warnings_json", "created_at", "updated_at"], tpls);
  await upsertPgRows(client, "template_versions", ["id", "template_id", "version_number", "semantic_sections_json", "native_template_json", "field_definitions_json", "theme_configuration_json", "page_configuration_json", "original_file_asset_id", "fixed_pdf_field_mappings_json", "schema_version", "created_by", "created_at"], tplVers);
  await upsertPgRows(client, "documents", DOC_ECOSYSTEM_COLS.documents, docs);

  if (docIds.length > 0) {
    const ph = docIds.map(() => "?").join(",");
    const drafts = db.prepare(`SELECT * FROM document_drafts WHERE document_id IN (${ph})`).all(...docIds) as Array<Record<string, unknown>>;
    const versions = db.prepare(`SELECT * FROM document_versions WHERE document_id IN (${ph})`).all(...docIds) as Array<Record<string, unknown>>;
    const jobs = db.prepare("SELECT * FROM document_generation_jobs WHERE project_id = ?").all(projectId) as Array<Record<string, unknown>>;
    const exportsRows = db.prepare(`SELECT * FROM document_exports WHERE document_id IN (${ph})`).all(...docIds) as Array<Record<string, unknown>>;

    await upsertPgRows(client, "document_drafts", DOC_ECOSYSTEM_COLS.document_drafts, drafts, "document_id");
    await upsertPgRows(client, "document_versions", DOC_ECOSYSTEM_COLS.document_versions, versions);
    await upsertPgRows(client, "document_generation_jobs", DOC_ECOSYSTEM_COLS.document_generation_jobs, jobs);
    await upsertPgRows(client, "document_exports", DOC_ECOSYSTEM_COLS.document_exports, exportsRows);
  }

  const presets = db.prepare("SELECT * FROM visual_design_presets WHERE owner_id = ?").all(ownerId) as Array<Record<string, unknown>>;
  const customTpls = db.prepare("SELECT * FROM custom_visual_templates WHERE owner_id = ?").all(ownerId) as Array<Record<string, unknown>>;
  const prefs = db.prepare("SELECT * FROM user_editor_preferences WHERE user_id = ?").all(ownerId) as Array<Record<string, unknown>>;
  await upsertPgRows(client, "visual_design_presets", DOC_ECOSYSTEM_COLS.visual_design_presets, presets);
  await upsertPgRows(client, "custom_visual_templates", DOC_ECOSYSTEM_COLS.custom_visual_templates, customTpls);
  await upsertPgRows(client, "user_editor_preferences", DOC_ECOSYSTEM_COLS.user_editor_preferences, prefs, "user_id");
}

async function hydrateDocumentEcosystemForUserWithClient(
  client: pg.PoolClient,
  userId: string,
  projectIds: string[]
): Promise<void> {
  const activePool = getPool();
  const [assetsRes, docsRes, presetsRes, customRes, prefsRes] = await Promise.all([
    activePool.query<Record<string, unknown>>(
      "SELECT * FROM public.file_assets WHERE owner_id = $1 OR project_id = ANY($2::text[])",
      [userId, projectIds]
    ),
    activePool.query<Record<string, unknown>>(
      "SELECT * FROM public.documents WHERE owner_id = $1 OR project_id = ANY($2::text[])",
      [userId, projectIds]
    ),
    activePool.query<Record<string, unknown>>(
      "SELECT * FROM public.visual_design_presets WHERE owner_id = $1",
      [userId]
    ),
    activePool.query<Record<string, unknown>>(
      "SELECT * FROM public.custom_visual_templates WHERE owner_id = $1",
      [userId]
    ),
    activePool.query<Record<string, unknown>>(
      "SELECT * FROM public.user_editor_preferences WHERE user_id = $1",
      [userId]
    ),
  ]);

  const docIds = docsRes.rows.map((d) => String(d.id));
  const [draftsRes, versionsRes, jobsRes, exportsRes] = docIds.length
    ? await Promise.all([
        activePool.query<Record<string, unknown>>("SELECT * FROM public.document_drafts WHERE document_id = ANY($1::text[])", [docIds]),
        activePool.query<Record<string, unknown>>("SELECT * FROM public.document_versions WHERE document_id = ANY($1::text[])", [docIds]),
        activePool.query<Record<string, unknown>>("SELECT * FROM public.document_generation_jobs WHERE project_id = ANY($1::text[])", [projectIds]),
        activePool.query<Record<string, unknown>>("SELECT * FROM public.document_exports WHERE document_id = ANY($1::text[])", [docIds]),
      ])
    : [{ rows: [] }, { rows: [] }, { rows: [] }, { rows: [] }];

  const db = getDb();
  db.exec("BEGIN");
  try {
    upsertSqliteRows("file_assets", DOC_ECOSYSTEM_COLS.file_assets, assetsRes.rows);
    upsertSqliteRows("documents", DOC_ECOSYSTEM_COLS.documents, docsRes.rows);
    upsertSqliteRows("document_drafts", DOC_ECOSYSTEM_COLS.document_drafts, draftsRes.rows, "document_id");
    upsertSqliteRows("document_versions", DOC_ECOSYSTEM_COLS.document_versions, versionsRes.rows);
    upsertSqliteRows("document_generation_jobs", DOC_ECOSYSTEM_COLS.document_generation_jobs, jobsRes.rows);
    upsertSqliteRows("document_exports", DOC_ECOSYSTEM_COLS.document_exports, exportsRes.rows);
    upsertSqliteRows("visual_design_presets", DOC_ECOSYSTEM_COLS.visual_design_presets, presetsRes.rows);
    upsertSqliteRows("custom_visual_templates", DOC_ECOSYSTEM_COLS.custom_visual_templates, customRes.rows);
    upsertSqliteRows("user_editor_preferences", DOC_ECOSYSTEM_COLS.user_editor_preferences, prefsRes.rows, "user_id");
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

export async function syncDocumentEcosystemToCloud(projectId: string | null, ownerId: string): Promise<void> {
  if (!isCloudSyncEnabled()) return;
  try {
    await ensureCloudSchema();
    const client = await connectWithFallback();
    try {
      await client.query("BEGIN");
      if (projectId) {
        await syncDocumentEcosystemForProjectWithClient(client, projectId, ownerId);
      } else {
        const db = getDb();
        const presets = db.prepare("SELECT * FROM visual_design_presets WHERE owner_id = ?").all(ownerId) as Array<Record<string, unknown>>;
        const customTpls = db.prepare("SELECT * FROM custom_visual_templates WHERE owner_id = ?").all(ownerId) as Array<Record<string, unknown>>;
        const prefs = db.prepare("SELECT * FROM user_editor_preferences WHERE user_id = ?").all(ownerId) as Array<Record<string, unknown>>;
        await upsertPgRows(client, "visual_design_presets", DOC_ECOSYSTEM_COLS.visual_design_presets, presets);
        await upsertPgRows(client, "custom_visual_templates", DOC_ECOSYSTEM_COLS.custom_visual_templates, customTpls);
        await upsertPgRows(client, "user_editor_preferences", DOC_ECOSYSTEM_COLS.user_editor_preferences, prefs, "user_id");
      }
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw err;
    } finally {
      client.release();
    }
  } catch (err) {
    console.warn("[BriefReady:CloudSync] syncDocumentEcosystemToCloud failed:", err instanceof Error ? err.message : err);
  }
}

export async function deleteDocumentFromCloud(documentId: string, deletedAssetIds: string[] = []): Promise<void> {
  if (!isCloudSyncEnabled()) return;
  try {
    await ensureCloudSchema();
    const client = await connectWithFallback();
    try {
      await client.query("DELETE FROM public.documents WHERE id = $1", [documentId]);
      if (deletedAssetIds.length > 0) {
        await client.query("DELETE FROM public.file_assets WHERE id = ANY($1::text[])", [deletedAssetIds]);
      }
    } finally {
      client.release();
    }
  } catch (err) {
    console.warn("[BriefReady:CloudSync] deleteDocumentFromCloud failed:", err instanceof Error ? err.message : err);
  }
}
