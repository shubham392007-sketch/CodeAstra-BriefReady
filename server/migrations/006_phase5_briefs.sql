-- Phase 5: Evidence-backed Briefs, Checklist Items, Version History, and Real Exports

ALTER TABLE brief_drafts ADD COLUMN current_version_number INTEGER NOT NULL DEFAULT 1;
ALTER TABLE brief_drafts ADD COLUMN last_autosaved_at TEXT;

CREATE TABLE IF NOT EXISTS brief_versions (
  id TEXT PRIMARY KEY,
  brief_id TEXT NOT NULL REFERENCES brief_drafts(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL,
  executive_summary TEXT NOT NULL,
  sections_json TEXT NOT NULL,
  checklist_json TEXT NOT NULL,
  created_by TEXT NOT NULL,
  change_summary TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_brief_versions_project
  ON brief_versions(project_id, version_number DESC);

CREATE TABLE IF NOT EXISTS brief_checklist_items (
  id TEXT PRIMARY KEY,
  brief_id TEXT NOT NULL REFERENCES brief_drafts(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  description TEXT NOT NULL,
  category TEXT NOT NULL,
  priority TEXT NOT NULL CHECK (priority IN ('high', 'medium', 'low')),
  related_requirement_id TEXT,
  related_req_code TEXT,
  evidence_refs_json TEXT NOT NULL,
  completed INTEGER NOT NULL DEFAULT 0,
  is_custom INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_brief_checklist_project
  ON brief_checklist_items(project_id, created_at ASC);

CREATE TABLE IF NOT EXISTS brief_exports (
  id TEXT PRIMARY KEY,
  brief_id TEXT NOT NULL REFERENCES brief_drafts(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL,
  format TEXT NOT NULL CHECK (format IN ('pdf', 'docx', 'md', 'txt')),
  filename TEXT NOT NULL,
  file_path TEXT NOT NULL,
  byte_size INTEGER NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_brief_exports_project
  ON brief_exports(project_id, created_at DESC);
