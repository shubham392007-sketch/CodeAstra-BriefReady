-- BriefReady Phase 1 Real Project Input & Processing Configuration Schema

CREATE TABLE IF NOT EXISTS schema_migrations (
  id TEXT PRIMARY KEY,
  applied_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  is_guest INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  name TEXT NOT NULL,
  client_name TEXT,
  category TEXT,
  description TEXT,
  status_label TEXT NOT NULL DEFAULT 'Needs Input',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_projects_owner ON projects(owner_id);

CREATE TABLE IF NOT EXISTS project_processing_config (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL UNIQUE,
  processing_mode TEXT NOT NULL CHECK (processing_mode IN ('online', 'offline')),
  provider TEXT NOT NULL CHECK (provider IN ('sarvam', 'ollama')),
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
  updated_at TEXT NOT NULL,
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_config_project ON project_processing_config(project_id);

CREATE TABLE IF NOT EXISTS source_documents (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  source_label TEXT NOT NULL,
  original_filename TEXT,
  sender_name TEXT,
  source_type TEXT NOT NULL CHECK (source_type IN ('message', 'pdf', 'docx', 'txt', 'image')),
  mime_type TEXT NOT NULL,
  storage_path TEXT,
  raw_text TEXT,
  file_size INTEGER NOT NULL DEFAULT 0,
  processing_status TEXT NOT NULL DEFAULT 'Pending',
  extraction_status TEXT NOT NULL DEFAULT 'Not Started',
  error_status TEXT,
  processing_mode_used TEXT NOT NULL CHECK (processing_mode_used IN ('online', 'offline')),
  uploaded_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_sources_project ON source_documents(project_id);
CREATE INDEX IF NOT EXISTS idx_sources_owner ON source_documents(owner_id);

CREATE TABLE IF NOT EXISTS source_extractions (
  id TEXT PRIMARY KEY,
  source_id TEXT NOT NULL,
  project_id TEXT NOT NULL,
  extracted_text TEXT,
  extraction_method TEXT,
  status TEXT NOT NULL DEFAULT 'Pending',
  error_message TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (source_id) REFERENCES source_documents(id) ON DELETE CASCADE,
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_extractions_source ON source_extractions(source_id);

CREATE TABLE IF NOT EXISTS processing_jobs (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  source_id TEXT,
  processing_mode TEXT NOT NULL CHECK (processing_mode IN ('online', 'offline')),
  provider TEXT NOT NULL CHECK (provider IN ('sarvam', 'ollama')),
  model_identifier TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Queued',
  error_message TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  FOREIGN KEY (source_id) REFERENCES source_documents(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_jobs_project ON processing_jobs(project_id);
