-- Clarification Centre full workflow lifecycle, response tracking & immutable audit history

ALTER TABLE clarifications ADD COLUMN workflow_status TEXT NOT NULL DEFAULT 'open';
ALTER TABLE clarifications ADD COLUMN freelancer_review_status TEXT NOT NULL DEFAULT 'not_reviewed';
ALTER TABLE clarifications ADD COLUMN sent_question_snapshot TEXT;
ALTER TABLE clarifications ADD COLUMN response_recorded_at TEXT;
ALTER TABLE clarifications ADD COLUMN response_recorded_by TEXT;
ALTER TABLE clarifications ADD COLUMN resolved_at TEXT;
ALTER TABLE clarifications ADD COLUMN resolved_by TEXT;
ALTER TABLE clarifications ADD COLUMN updated_by TEXT;
ALTER TABLE clarifications ADD COLUMN proposed_update_json TEXT;

UPDATE clarifications
SET workflow_status = CASE WHEN status = 'resolved' THEN 'resolved' ELSE 'open' END,
    freelancer_review_status = CASE WHEN status = 'resolved' THEN 'addressed' ELSE 'not_reviewed' END;

CREATE TABLE IF NOT EXISTS clarification_revisions (
  id TEXT PRIMARY KEY,
  clarification_id TEXT NOT NULL,
  project_id TEXT NOT NULL,
  action TEXT NOT NULL,
  changed_fields_json TEXT NOT NULL,
  previous_values_json TEXT NOT NULL,
  new_values_json TEXT NOT NULL,
  changed_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (clarification_id) REFERENCES clarifications(id) ON DELETE CASCADE,
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_clar_revisions_clar
  ON clarification_revisions(clarification_id, created_at DESC);
