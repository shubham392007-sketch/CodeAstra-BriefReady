-- BriefReady Phase 1 SQLite Migration:
-- Decouple projects & source_documents from legacy SQLite users table,
-- and drop legacy SQLite users and sessions tables.
-- Preserves all existing project, config, source, analysis, brief, and export rows.

PRAGMA foreign_keys = OFF;

BEGIN TRANSACTION;

-- 1. Rebuild projects without FOREIGN KEY (owner_id) REFERENCES users(id)
CREATE TABLE projects__new (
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

INSERT INTO projects__new (
  id, owner_id, name, client_name, category, description, status_label, created_at, updated_at
)
SELECT
  id, owner_id, name, client_name, category, description, status_label, created_at, updated_at
FROM projects;

DROP TABLE projects;
ALTER TABLE projects__new RENAME TO projects;
CREATE INDEX IF NOT EXISTS idx_projects_owner ON projects(owner_id);

-- 2. Rebuild source_documents without FOREIGN KEY (owner_id) REFERENCES users(id)
--    Keep FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
CREATE TABLE source_documents__new (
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
  warnings_json TEXT,
  storage_bucket TEXT,
  storage_object_path TEXT,
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

INSERT INTO source_documents__new (
  id, project_id, owner_id, source_label, original_filename, sender_name,
  source_type, mime_type, storage_path, raw_text, file_size,
  processing_status, extraction_status, error_status, processing_mode_used,
  uploaded_at, updated_at, warnings_json, storage_bucket, storage_object_path
)
SELECT
  id, project_id, owner_id, source_label, original_filename, sender_name,
  source_type, mime_type, storage_path, raw_text, file_size,
  processing_status, extraction_status, error_status, processing_mode_used,
  uploaded_at, updated_at, warnings_json, storage_bucket, storage_object_path
FROM source_documents;

DROP TABLE source_documents;
ALTER TABLE source_documents__new RENAME TO source_documents;
CREATE INDEX IF NOT EXISTS idx_sources_project ON source_documents(project_id);
CREATE INDEX IF NOT EXISTS idx_sources_owner ON source_documents(owner_id);

-- 3. Drop legacy SQLite auth tables
DROP TABLE IF EXISTS sessions;
DROP TABLE IF EXISTS users;

COMMIT;

PRAGMA foreign_keys = ON;
