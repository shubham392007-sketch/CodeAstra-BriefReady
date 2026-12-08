-- BriefReady Stage 2 Migration:
-- Persist processing_jobs and analysis_jobs in Supabase PostgreSQL with project-scoped RLS.
-- Do NOT execute automatically in Stage 2; review and apply via Supabase CLI / migration runner.

CREATE TABLE IF NOT EXISTS public.processing_jobs (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  source_id TEXT REFERENCES public.source_documents(id) ON DELETE SET NULL,
  processing_mode TEXT NOT NULL,
  provider TEXT NOT NULL,
  model_identifier TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Queued',
  error_message TEXT,
  external_job_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_pg_processing_jobs_project
  ON public.processing_jobs(project_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.analysis_jobs (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  analysis_id TEXT,
  provider TEXT NOT NULL,
  model_identifier TEXT NOT NULL,
  status TEXT NOT NULL,
  confirm_replace_approved INTEGER NOT NULL DEFAULT 0,
  error_message TEXT,
  diagnostics_json TEXT,
  started_at TEXT,
  completed_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_pg_analysis_jobs_project
  ON public.analysis_jobs(project_id, created_at DESC);

REVOKE ALL ON TABLE public.processing_jobs FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.analysis_jobs FROM PUBLIC, anon;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.processing_jobs TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.analysis_jobs TO authenticated;
GRANT ALL ON TABLE public.processing_jobs TO service_role;
GRANT ALL ON TABLE public.analysis_jobs TO service_role;

ALTER TABLE public.processing_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.analysis_jobs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "processing_jobs_collab_select" ON public.processing_jobs;
CREATE POLICY "processing_jobs_collab_select"
  ON public.processing_jobs FOR SELECT
  TO authenticated
  USING (public.can_read_project(project_id));

DROP POLICY IF EXISTS "processing_jobs_collab_insert" ON public.processing_jobs;
CREATE POLICY "processing_jobs_collab_insert"
  ON public.processing_jobs FOR INSERT
  TO authenticated
  WITH CHECK (public.can_edit_project(project_id));

DROP POLICY IF EXISTS "processing_jobs_collab_update" ON public.processing_jobs;
CREATE POLICY "processing_jobs_collab_update"
  ON public.processing_jobs FOR UPDATE
  TO authenticated
  USING (public.can_edit_project(project_id))
  WITH CHECK (public.can_edit_project(project_id));

DROP POLICY IF EXISTS "processing_jobs_collab_delete" ON public.processing_jobs;
CREATE POLICY "processing_jobs_collab_delete"
  ON public.processing_jobs FOR DELETE
  TO authenticated
  USING (public.can_edit_project(project_id));

DROP POLICY IF EXISTS "analysis_jobs_collab_select" ON public.analysis_jobs;
CREATE POLICY "analysis_jobs_collab_select"
  ON public.analysis_jobs FOR SELECT
  TO authenticated
  USING (public.can_read_project(project_id));

DROP POLICY IF EXISTS "analysis_jobs_collab_insert" ON public.analysis_jobs;
CREATE POLICY "analysis_jobs_collab_insert"
  ON public.analysis_jobs FOR INSERT
  TO authenticated
  WITH CHECK (public.can_edit_project(project_id));

DROP POLICY IF EXISTS "analysis_jobs_collab_update" ON public.analysis_jobs;
CREATE POLICY "analysis_jobs_collab_update"
  ON public.analysis_jobs FOR UPDATE
  TO authenticated
  USING (public.can_edit_project(project_id))
  WITH CHECK (public.can_edit_project(project_id));

DROP POLICY IF EXISTS "analysis_jobs_collab_delete" ON public.analysis_jobs;
CREATE POLICY "analysis_jobs_collab_delete"
  ON public.analysis_jobs FOR DELETE
  TO authenticated
  USING (public.can_edit_project(project_id));
