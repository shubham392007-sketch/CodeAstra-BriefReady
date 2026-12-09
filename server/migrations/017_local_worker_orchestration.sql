-- Central Local AI Worker registration, job leases, heartbeats, retries, and progress tracking

CREATE TABLE IF NOT EXISTS local_workers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  token_prefix TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'offline' CHECK (
    status IN ('online', 'busy', 'offline', 'revoked')
  ),
  capabilities_json TEXT NOT NULL DEFAULT '{}',
  active_job_id TEXT,
  active_job_type TEXT,
  last_heartbeat_at TEXT,
  last_seen_at TEXT,
  revoked_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_local_workers_status
  ON local_workers(status, last_heartbeat_at DESC);

ALTER TABLE processing_jobs ADD COLUMN execution_target TEXT NOT NULL DEFAULT 'cloud';
ALTER TABLE processing_jobs ADD COLUMN worker_id TEXT;
ALTER TABLE processing_jobs ADD COLUMN lease_token TEXT;
ALTER TABLE processing_jobs ADD COLUMN lease_expires_at TEXT;
ALTER TABLE processing_jobs ADD COLUMN heartbeat_at TEXT;
ALTER TABLE processing_jobs ADD COLUMN attempt_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE processing_jobs ADD COLUMN max_attempts INTEGER NOT NULL DEFAULT 3;
ALTER TABLE processing_jobs ADD COLUMN progress_percent INTEGER NOT NULL DEFAULT 0;
ALTER TABLE processing_jobs ADD COLUMN progress_stage TEXT;
ALTER TABLE processing_jobs ADD COLUMN checkpoint_json TEXT;
ALTER TABLE processing_jobs ADD COLUMN idempotency_key TEXT;

CREATE INDEX IF NOT EXISTS idx_processing_jobs_worker_queue
  ON processing_jobs(execution_target, status, created_at ASC);

ALTER TABLE analysis_jobs ADD COLUMN execution_target TEXT NOT NULL DEFAULT 'cloud';
ALTER TABLE analysis_jobs ADD COLUMN worker_id TEXT;
ALTER TABLE analysis_jobs ADD COLUMN lease_token TEXT;
ALTER TABLE analysis_jobs ADD COLUMN lease_expires_at TEXT;
ALTER TABLE analysis_jobs ADD COLUMN heartbeat_at TEXT;
ALTER TABLE analysis_jobs ADD COLUMN attempt_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE analysis_jobs ADD COLUMN max_attempts INTEGER NOT NULL DEFAULT 3;
ALTER TABLE analysis_jobs ADD COLUMN progress_percent INTEGER NOT NULL DEFAULT 0;
ALTER TABLE analysis_jobs ADD COLUMN progress_stage TEXT;
ALTER TABLE analysis_jobs ADD COLUMN checkpoint_json TEXT;
ALTER TABLE analysis_jobs ADD COLUMN idempotency_key TEXT;

CREATE INDEX IF NOT EXISTS idx_analysis_jobs_worker_queue
  ON analysis_jobs(execution_target, status, created_at ASC);
