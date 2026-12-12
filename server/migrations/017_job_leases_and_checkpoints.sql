ALTER TABLE processing_jobs ADD COLUMN owner_id TEXT;
ALTER TABLE processing_jobs ADD COLUMN attempt_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE processing_jobs ADD COLUMN max_attempts INTEGER NOT NULL DEFAULT 3;
ALTER TABLE processing_jobs ADD COLUMN progress_pct INTEGER NOT NULL DEFAULT 0;
ALTER TABLE processing_jobs ADD COLUMN current_stage TEXT;
ALTER TABLE processing_jobs ADD COLUMN claimed_by TEXT;
ALTER TABLE processing_jobs ADD COLUMN claim_token TEXT;
ALTER TABLE processing_jobs ADD COLUMN lease_expires_at TEXT;
ALTER TABLE processing_jobs ADD COLUMN last_heartbeat_at TEXT;
ALTER TABLE processing_jobs ADD COLUMN started_at TEXT;
ALTER TABLE processing_jobs ADD COLUMN completed_at TEXT;
ALTER TABLE processing_jobs ADD COLUMN checkpoint_json TEXT;

CREATE INDEX IF NOT EXISTS idx_processing_jobs_status_lease
  ON processing_jobs(status, lease_expires_at);

ALTER TABLE analysis_jobs ADD COLUMN owner_id TEXT;
ALTER TABLE analysis_jobs ADD COLUMN attempt_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE analysis_jobs ADD COLUMN max_attempts INTEGER NOT NULL DEFAULT 3;
ALTER TABLE analysis_jobs ADD COLUMN progress_pct INTEGER NOT NULL DEFAULT 0;
ALTER TABLE analysis_jobs ADD COLUMN current_stage TEXT;
ALTER TABLE analysis_jobs ADD COLUMN claimed_by TEXT;
ALTER TABLE analysis_jobs ADD COLUMN claim_token TEXT;
ALTER TABLE analysis_jobs ADD COLUMN lease_expires_at TEXT;
ALTER TABLE analysis_jobs ADD COLUMN last_heartbeat_at TEXT;
ALTER TABLE analysis_jobs ADD COLUMN checkpoint_json TEXT;

CREATE INDEX IF NOT EXISTS idx_analysis_jobs_status_lease
  ON analysis_jobs(status, lease_expires_at);
