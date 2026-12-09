-- Level 6: Custom Visual Templates (reusable, project-independent configurations)
CREATE TABLE IF NOT EXISTS custom_visual_templates (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  schema_version TEXT NOT NULL,
  base_design_id TEXT NOT NULL,
  base_design_version TEXT NOT NULL,
  template_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_custom_visual_templates_owner
  ON custom_visual_templates(owner_id, updated_at DESC);
