-- Phase A2: Complete Document Ecosystem (Templates, Documents, Drafts, Versions, FileAssets, Jobs, Exports)

CREATE TABLE IF NOT EXISTS file_assets (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  project_id TEXT REFERENCES projects(id) ON DELETE CASCADE,
  storage_key TEXT NOT NULL,
  content_type TEXT NOT NULL,
  original_filename TEXT NOT NULL,
  byte_size INTEGER NOT NULL,
  sha256 TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_file_assets_owner_project
  ON file_assets(owner_id, project_id, created_at DESC);

CREATE TABLE IF NOT EXISTS templates (
  id TEXT PRIMARY KEY,
  owner_id TEXT,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('standard', 'custom')),
  representation TEXT NOT NULL CHECK (representation IN ('native', 'fixed_pdf')),
  current_version_id TEXT,
  archived INTEGER NOT NULL DEFAULT 0,
  import_warnings_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_templates_kind_category
  ON templates(kind, category, archived);

CREATE TABLE IF NOT EXISTS template_versions (
  id TEXT PRIMARY KEY,
  template_id TEXT NOT NULL REFERENCES templates(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL,
  semantic_sections_json TEXT NOT NULL,
  native_template_json TEXT,
  field_definitions_json TEXT NOT NULL,
  theme_configuration_json TEXT NOT NULL,
  page_configuration_json TEXT NOT NULL,
  original_file_asset_id TEXT REFERENCES file_assets(id) ON DELETE SET NULL,
  fixed_pdf_field_mappings_json TEXT NOT NULL DEFAULT '[]',
  schema_version TEXT NOT NULL DEFAULT '1.0',
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE(template_id, version_number)
);

CREATE INDEX IF NOT EXISTS idx_template_versions_tpl
  ON template_versions(template_id, version_number DESC);

CREATE TABLE IF NOT EXISTS documents (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  owner_id TEXT NOT NULL,
  title TEXT NOT NULL,
  document_type TEXT NOT NULL,
  editor_type TEXT NOT NULL CHECK (editor_type IN ('native', 'pdf')),
  template_version_id TEXT REFERENCES template_versions(id) ON DELETE SET NULL,
  origin_document_id TEXT,
  origin_version_id TEXT,
  original_file_asset_id TEXT REFERENCES file_assets(id) ON DELETE SET NULL,
  current_version_id TEXT,
  status TEXT NOT NULL DEFAULT 'draft',
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_documents_project
  ON documents(project_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS document_drafts (
  document_id TEXT PRIMARY KEY REFERENCES documents(id) ON DELETE CASCADE,
  base_version_id TEXT,
  revision_counter INTEGER NOT NULL DEFAULT 1,
  native_json TEXT,
  draft_pdf_asset_id TEXT REFERENCES file_assets(id) ON DELETE SET NULL,
  theme_configuration_json TEXT NOT NULL,
  page_configuration_json TEXT NOT NULL,
  evidence_mappings_json TEXT NOT NULL DEFAULT '[]',
  updated_by TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS document_versions (
  id TEXT PRIMARY KEY,
  document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL,
  parent_version_id TEXT,
  restored_from_version_id TEXT,
  change_type TEXT NOT NULL CHECK (
    change_type IN (
      'initial_generation',
      'manual_save',
      'ai_revision',
      'template_change',
      'pdf_import',
      'pdf_edit',
      'restore'
    )
  ),
  change_summary TEXT NOT NULL,
  revision_instruction TEXT,
  native_json TEXT,
  pdf_asset_id TEXT REFERENCES file_assets(id) ON DELETE SET NULL,
  template_version_id TEXT,
  theme_snapshot_json TEXT NOT NULL,
  page_configuration_snapshot_json TEXT NOT NULL,
  evidence_snapshot_json TEXT NOT NULL DEFAULT '[]',
  referenced_asset_ids_json TEXT NOT NULL DEFAULT '[]',
  schema_version TEXT NOT NULL DEFAULT '1.0',
  content_hash TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE(document_id, version_number)
);

CREATE INDEX IF NOT EXISTS idx_document_versions_doc
  ON document_versions(document_id, version_number DESC);

CREATE TABLE IF NOT EXISTS document_generation_jobs (
  id TEXT PRIMARY KEY,
  idempotency_key TEXT,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  owner_id TEXT NOT NULL,
  document_id TEXT REFERENCES documents(id) ON DELETE CASCADE,
  operation TEXT NOT NULL CHECK (operation IN ('generate', 'revise', 'reconstruct')),
  selected_template_version_id TEXT,
  base_version_id TEXT,
  base_draft_revision INTEGER,
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  status TEXT NOT NULL CHECK (
    status IN (
      'queued',
      'running',
      'validating',
      'completed',
      'failed',
      'cancelled',
      'accepted',
      'rejected'
    )
  ),
  current_stage TEXT NOT NULL,
  candidate_result_json TEXT,
  diff_summary_json TEXT,
  sanitized_error TEXT,
  created_at TEXT NOT NULL,
  completed_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_doc_gen_jobs_project
  ON document_generation_jobs(project_id, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_doc_gen_jobs_idempotency
  ON document_generation_jobs(owner_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE TABLE IF NOT EXISTS document_exports (
  id TEXT PRIMARY KEY,
  document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  document_version_id TEXT NOT NULL REFERENCES document_versions(id) ON DELETE CASCADE,
  owner_id TEXT NOT NULL,
  format TEXT NOT NULL CHECK (
    format IN ('pdf', 'docx', 'md', 'txt', 'png', 'jpeg', 'csv', 'xlsx')
  ),
  export_settings_json TEXT NOT NULL,
  settings_hash TEXT NOT NULL,
  file_asset_id TEXT NOT NULL REFERENCES file_assets(id) ON DELETE CASCADE,
  renderer_version TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_document_exports_doc
  ON document_exports(document_id, created_at DESC);
