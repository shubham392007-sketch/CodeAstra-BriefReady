-- BriefReady Performance Indexes Migration
-- Additive, idempotent B-tree indexes for hot user, project, analysis, source, document, and clarification queries.

CREATE INDEX IF NOT EXISTS idx_pg_analyses_project_version
  ON public.analyses (project_id, version_number DESC);

CREATE INDEX IF NOT EXISTS idx_pg_analyses_created_at
  ON public.analyses (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_pg_requirements_analysis_reqcode
  ON public.requirements (analysis_id, req_code ASC);

CREATE INDEX IF NOT EXISTS idx_pg_requirements_project
  ON public.requirements (project_id);

CREATE INDEX IF NOT EXISTS idx_pg_clarifications_analysis_reqcode
  ON public.clarifications (analysis_id, req_code ASC);

CREATE INDEX IF NOT EXISTS idx_pg_clarifications_requirement
  ON public.clarifications (requirement_id);

CREATE INDEX IF NOT EXISTS idx_pg_clarifications_project
  ON public.clarifications (project_id);

CREATE INDEX IF NOT EXISTS idx_pg_brief_drafts_analysis
  ON public.brief_drafts (analysis_id);

CREATE INDEX IF NOT EXISTS idx_pg_brief_drafts_project
  ON public.brief_drafts (project_id);

CREATE INDEX IF NOT EXISTS idx_pg_req_revisions_req_created
  ON public.requirement_revisions (requirement_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_pg_sources_project_uploaded
  ON public.source_documents (project_id, uploaded_at DESC);

CREATE INDEX IF NOT EXISTS idx_pg_processing_jobs_source
  ON public.processing_jobs (source_id);

CREATE INDEX IF NOT EXISTS idx_pg_analysis_jobs_project_created
  ON public.analysis_jobs (project_id, created_at DESC);
