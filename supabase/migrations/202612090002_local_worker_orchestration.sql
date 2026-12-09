-- BriefReady Supabase Migration:
-- Central Local AI Worker table (backend service_role only) + job lease/progress columns.

CREATE TABLE IF NOT EXISTS public.local_workers (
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
  ON public.local_workers(status, last_heartbeat_at DESC);

REVOKE ALL ON TABLE public.local_workers FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.local_workers TO service_role;
ALTER TABLE public.local_workers ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.processing_jobs ADD COLUMN IF NOT EXISTS execution_target TEXT NOT NULL DEFAULT 'cloud';
ALTER TABLE public.processing_jobs ADD COLUMN IF NOT EXISTS worker_id TEXT;
ALTER TABLE public.processing_jobs ADD COLUMN IF NOT EXISTS lease_token TEXT;
ALTER TABLE public.processing_jobs ADD COLUMN IF NOT EXISTS lease_expires_at TEXT;
ALTER TABLE public.processing_jobs ADD COLUMN IF NOT EXISTS heartbeat_at TEXT;
ALTER TABLE public.processing_jobs ADD COLUMN IF NOT EXISTS attempt_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.processing_jobs ADD COLUMN IF NOT EXISTS max_attempts INTEGER NOT NULL DEFAULT 3;
ALTER TABLE public.processing_jobs ADD COLUMN IF NOT EXISTS progress_percent INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.processing_jobs ADD COLUMN IF NOT EXISTS progress_stage TEXT;
ALTER TABLE public.processing_jobs ADD COLUMN IF NOT EXISTS checkpoint_json TEXT;
ALTER TABLE public.processing_jobs ADD COLUMN IF NOT EXISTS idempotency_key TEXT;

CREATE INDEX IF NOT EXISTS idx_pg_processing_jobs_worker_queue
  ON public.processing_jobs(execution_target, status, created_at ASC);

ALTER TABLE public.analysis_jobs ADD COLUMN IF NOT EXISTS execution_target TEXT NOT NULL DEFAULT 'cloud';
ALTER TABLE public.analysis_jobs ADD COLUMN IF NOT EXISTS worker_id TEXT;
ALTER TABLE public.analysis_jobs ADD COLUMN IF NOT EXISTS lease_token TEXT;
ALTER TABLE public.analysis_jobs ADD COLUMN IF NOT EXISTS lease_expires_at TEXT;
ALTER TABLE public.analysis_jobs ADD COLUMN IF NOT EXISTS heartbeat_at TEXT;
ALTER TABLE public.analysis_jobs ADD COLUMN IF NOT EXISTS attempt_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.analysis_jobs ADD COLUMN IF NOT EXISTS max_attempts INTEGER NOT NULL DEFAULT 3;
ALTER TABLE public.analysis_jobs ADD COLUMN IF NOT EXISTS progress_percent INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.analysis_jobs ADD COLUMN IF NOT EXISTS progress_stage TEXT;
ALTER TABLE public.analysis_jobs ADD COLUMN IF NOT EXISTS checkpoint_json TEXT;
ALTER TABLE public.analysis_jobs ADD COLUMN IF NOT EXISTS idempotency_key TEXT;

CREATE INDEX IF NOT EXISTS idx_pg_analysis_jobs_worker_queue
  ON public.analysis_jobs(execution_target, status, created_at ASC);
