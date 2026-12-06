-- Phase 4: Requirement Revision History, Reviewed/Rejected Flags, and Clarification Fields

ALTER TABLE requirements ADD COLUMN reviewed INTEGER NOT NULL DEFAULT 0;
ALTER TABLE requirements ADD COLUMN rejected INTEGER NOT NULL DEFAULT 0;
ALTER TABLE requirements ADD COLUMN original_llm_json TEXT;

CREATE TABLE IF NOT EXISTS requirement_revisions (
  id TEXT PRIMARY KEY,
  requirement_id TEXT NOT NULL,
  project_id TEXT NOT NULL,
  changed_fields_json TEXT NOT NULL,
  previous_values_json TEXT NOT NULL,
  new_values_json TEXT NOT NULL,
  changed_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (requirement_id) REFERENCES requirements(id) ON DELETE CASCADE,
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_req_revisions_req ON requirement_revisions(requirement_id);

ALTER TABLE clarifications ADD COLUMN user_edited_question TEXT;
ALTER TABLE clarifications ADD COLUMN reason_for_asking TEXT;
