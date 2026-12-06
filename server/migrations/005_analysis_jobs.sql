-- Background analysis job tracking for long-running local/cloud AI reasoning

CREATE TABLE IF NOT EXISTS analysis_jobs (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  analysis_id TEXT,
  provider TEXT NOT NULL,
  model_identifier TEXT NOT NULL,
  status TEXT NOT NULL CHECK (
    status IN (
      'queued',
      'initializing',
      'retrieving_evidence',
      'analyzing',
      'generating_clarifications',
      'validating',
      'completed',
      'failed',
      'cancelled'
    )
  ),
  confirm_replace_approved INTEGER NOT NULL DEFAULT 0,
  error_message TEXT,
  diagnostics_json TEXT,
  started_at TEXT,
  completed_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_analysis_jobs_project
  ON analysis_jobs(project_id, created_at DESC);
