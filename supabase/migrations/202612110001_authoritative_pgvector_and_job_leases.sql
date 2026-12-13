-- BriefReady Production Architecture Migration:
-- 1. Enable pgvector extension and create project-scoped evidence_chunk_embeddings (768-dim for nomic-embed-text).
-- 2. Extend processing_jobs and analysis_jobs with atomic claim leases, retry counters, heartbeats, progress, and checkpoints.
-- 3. Add any additive compatibility columns on existing tables (all idempotent, zero destructive operations).
-- Forward-only migration: review and apply explicitly after user approval.

-- 1. Enable pgvector
CREATE EXTENSION IF NOT EXISTS vector;

-- 2. Durable pgvector table for semantic chunk embeddings (scoped to project_id & source_id)
CREATE TABLE IF NOT EXISTS public.evidence_chunk_embeddings (
  id TEXT NOT NULL,
  chunk_id TEXT PRIMARY KEY REFERENCES public.evidence_chunks(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  source_id TEXT NOT NULL REFERENCES public.source_documents(id) ON DELETE CASCADE,
  chunk_index INTEGER NOT NULL DEFAULT 0,
  page_number INTEGER,
  chunk_text TEXT NOT NULL DEFAULT '',
  embedding_model TEXT NOT NULL,
  embedding_dim INTEGER NOT NULL DEFAULT 768,
  embedding vector(768) NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

ALTER TABLE public.evidence_chunk_embeddings ADD COLUMN IF NOT EXISTS id TEXT;
ALTER TABLE public.evidence_chunk_embeddings ADD COLUMN IF NOT EXISTS chunk_index INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.evidence_chunk_embeddings ADD COLUMN IF NOT EXISTS page_number INTEGER;
ALTER TABLE public.evidence_chunk_embeddings ADD COLUMN IF NOT EXISTS chunk_text TEXT NOT NULL DEFAULT '';
ALTER TABLE public.evidence_chunk_embeddings ADD COLUMN IF NOT EXISTS created_at TEXT;

CREATE INDEX IF NOT EXISTS idx_pg_ev_chunk_emb_project_source
  ON public.evidence_chunk_embeddings(project_id, source_id);

CREATE INDEX IF NOT EXISTS idx_pg_ev_chunk_emb_cosine
  ON public.evidence_chunk_embeddings
  USING hnsw (embedding vector_cosine_ops);

REVOKE ALL ON TABLE public.evidence_chunk_embeddings FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.evidence_chunk_embeddings TO authenticated;
GRANT ALL ON TABLE public.evidence_chunk_embeddings TO service_role;

ALTER TABLE public.evidence_chunk_embeddings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "evidence_chunk_embeddings_collab_select" ON public.evidence_chunk_embeddings;
CREATE POLICY "evidence_chunk_embeddings_collab_select"
  ON public.evidence_chunk_embeddings FOR SELECT
  TO authenticated
  USING (public.can_read_project(project_id));

DROP POLICY IF EXISTS "evidence_chunk_embeddings_collab_insert" ON public.evidence_chunk_embeddings;
CREATE POLICY "evidence_chunk_embeddings_collab_insert"
  ON public.evidence_chunk_embeddings FOR INSERT
  TO authenticated
  WITH CHECK (public.can_edit_project(project_id));

DROP POLICY IF EXISTS "evidence_chunk_embeddings_collab_update" ON public.evidence_chunk_embeddings;
CREATE POLICY "evidence_chunk_embeddings_collab_update"
  ON public.evidence_chunk_embeddings FOR UPDATE
  TO authenticated
  USING (public.can_edit_project(project_id))
  WITH CHECK (public.can_edit_project(project_id));

DROP POLICY IF EXISTS "evidence_chunk_embeddings_collab_delete" ON public.evidence_chunk_embeddings;
CREATE POLICY "evidence_chunk_embeddings_collab_delete"
  ON public.evidence_chunk_embeddings FOR DELETE
  TO authenticated
  USING (public.can_edit_project(project_id));

-- 3. Durable job lease, progress, retry, ownership, and checkpoint columns
ALTER TABLE public.processing_jobs ADD COLUMN IF NOT EXISTS owner_id UUID REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.processing_jobs ADD COLUMN IF NOT EXISTS attempt_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.processing_jobs ADD COLUMN IF NOT EXISTS max_attempts INTEGER NOT NULL DEFAULT 3;
ALTER TABLE public.processing_jobs ADD COLUMN IF NOT EXISTS progress_pct INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.processing_jobs ADD COLUMN IF NOT EXISTS current_stage TEXT;
ALTER TABLE public.processing_jobs ADD COLUMN IF NOT EXISTS claimed_by TEXT;
ALTER TABLE public.processing_jobs ADD COLUMN IF NOT EXISTS claim_token TEXT;
ALTER TABLE public.processing_jobs ADD COLUMN IF NOT EXISTS lease_expires_at TEXT;
ALTER TABLE public.processing_jobs ADD COLUMN IF NOT EXISTS last_heartbeat_at TEXT;
ALTER TABLE public.processing_jobs ADD COLUMN IF NOT EXISTS started_at TEXT;
ALTER TABLE public.processing_jobs ADD COLUMN IF NOT EXISTS completed_at TEXT;
ALTER TABLE public.processing_jobs ADD COLUMN IF NOT EXISTS checkpoint_json TEXT;

CREATE INDEX IF NOT EXISTS idx_pg_processing_jobs_status_lease
  ON public.processing_jobs(status, lease_expires_at);

ALTER TABLE public.analysis_jobs ADD COLUMN IF NOT EXISTS owner_id UUID REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.analysis_jobs ADD COLUMN IF NOT EXISTS attempt_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.analysis_jobs ADD COLUMN IF NOT EXISTS max_attempts INTEGER NOT NULL DEFAULT 3;
ALTER TABLE public.analysis_jobs ADD COLUMN IF NOT EXISTS progress_pct INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.analysis_jobs ADD COLUMN IF NOT EXISTS current_stage TEXT;
ALTER TABLE public.analysis_jobs ADD COLUMN IF NOT EXISTS claimed_by TEXT;
ALTER TABLE public.analysis_jobs ADD COLUMN IF NOT EXISTS claim_token TEXT;
ALTER TABLE public.analysis_jobs ADD COLUMN IF NOT EXISTS lease_expires_at TEXT;
ALTER TABLE public.analysis_jobs ADD COLUMN IF NOT EXISTS last_heartbeat_at TEXT;
ALTER TABLE public.analysis_jobs ADD COLUMN IF NOT EXISTS checkpoint_json TEXT;

CREATE INDEX IF NOT EXISTS idx_pg_analysis_jobs_status_lease
  ON public.analysis_jobs(status, lease_expires_at);

-- 4. Additive compatibility columns on existing domain tables (safe for prior schemas)
ALTER TABLE public.analyses ADD COLUMN IF NOT EXISTS included_source_ids_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE public.analyses ADD COLUMN IF NOT EXISTS source_coverage_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE public.marketplace_attachments ADD COLUMN IF NOT EXISTS storage_bucket TEXT;
ALTER TABLE public.marketplace_attachments ADD COLUMN IF NOT EXISTS storage_object_path TEXT;
